import test from "node:test";
import assert from "node:assert/strict";
import { microphoneTone } from "../src/mic-cue.ts";
import { recordAnswer } from "../src/record-answer.ts";

function crossings(samples) {
  return samples.reduce((n, v, i) => n + (v > 0 && samples[i-1] <= 0 ? 1 : 0), 0);
}

test("ready rises, stopped falls and both fade at the edges", () => {
  for (const rate of [16000, 44100, 48000]) {
    for (const start of [true, false]) {
      const pcm = microphoneTone(start, rate);
      assert.equal(pcm.length, Math.round(rate * 0.13));
      assert.equal(pcm[0], 0);
      assert.ok(Math.abs(pcm.at(-1)) < 0.001);
      assert.ok(Math.max(...pcm) < 0.11);
      const first = crossings(pcm.slice(0, rate * 0.05));
      const last = crossings(pcm.slice(-rate * 0.05));
      assert.equal(last > first, start);
    }
  }
});

function setup(t, scenario) {
  const events = [];
  const stub = (key, value) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  };
  const track = { stop() { events.push("stopped"); } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  stub("window", { setTimeout, clearTimeout });
  stub("navigator", { mediaDevices: { getUserMedia: async () => {
    if (scenario === "denied") throw new Error("denied");
    return stream;
  } } });
  const context = {
    state: "running", sampleRate: 16000,
    resume: async () => {},
    audioWorklet: { addModule: async () => {} },
    createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
    createBuffer: (_, size) => {
      const data = new Float32Array(size);
      return { getChannelData: () => data };
    },
    createBufferSource: () => ({
      connect() {}, disconnect() {}, stop() {},
      start() {
        if (scenario === "muted") throw Error("playback unavailable");
        const data = this.buffer.getChannelData(0);
        events.push(crossings(data.slice(0,800)) < crossings(data.slice(-800)) ? "up" : "down");
        queueMicrotask(() => this.onended());
      },
    }),
    async close() { events.push("closed"); },
  };
  stub("AudioContext", class { constructor() { return context; } });
  stub("OfflineAudioContext", class {
    createBuffer = context.createBuffer;
    createBufferSource() { return { connect() {}, start() {} }; }
    async startRendering() { events.push("encode"); return context.createBuffer(1, 3200); }
  });
  stub("AudioWorkletNode", class {
    port = { close() {}, postMessage() {} };
    disconnect() {}
    connect() {
      queueMicrotask(() => {
        if (scenario === "lost") return track.onended();
        const push = (level) => this.port.onmessage({ data: new Float32Array(320).fill(level) });
        events.push("input");
        if (scenario === "silence") {
          for (let i = 0; i < 9; i++) push(0.06);
          for (let i = 0; i < 42; i++) push(0);
          // A quiet gap following the chime must not end the recording.
          queueMicrotask(() => {
            for (let i = 0; i < 5; i++) push(0.1);
            for (let i = 0; i < 40; i++) push(0);
          });
        } else push(0);
      });
    }
  });
  return { events, context };
}

for (const method of ["manual", "abort", "lost", "denied", "muted", "silence"]) {
  test("mic cues follow recording lifecycle: " + method, { timeout: 2000 }, async (t) => {
    const { events, context } = setup(t, method);
    const controller = new AbortController();
    const session = method === "manual" ? undefined : context;
    const recording = recordAnswer(controller.signal, finish => {
      events.push("ready");
      if (method === "abort") controller.abort();
      else if (method !== "silence") finish();
    }, session);
    if (method === "silence") {
      assert.ok((await recording).size > 0);
      assert.deepEqual(events, ["input","up","ready","stopped","down","encode"]);
    } else {
      await assert.rejects(recording);
      if (method === "lost") assert.deepEqual(events, ["stopped"]);
      else if (method === "denied") assert.deepEqual(events, []);
      else if (method === "muted") assert.deepEqual(events, ["input","ready","stopped"]);
      else assert.deepEqual(events, ["input","up","ready","stopped","down"]);
    }
    controller.abort();
    assert.ok(events.filter(e => e === "down").length <= 1);
  });
}
