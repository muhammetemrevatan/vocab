import test from "node:test";
import assert from "node:assert/strict";
import { SpeechDetector, recordAnswer } from "../src/record-answer.ts";
import { checkWord, transcribe } from "../src/api.ts";

test("automatic daily answers ask the server to commit matches only", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ needsConfirmation: true }));
  for (const text of ["KOPRU", "köprücük", "BRIDGE", "brigde", "calisma odasi"]) {
    const reply = await checkWord({ given: text }, "daily", "automatic");
    assert.equal(reply.needsConfirmation, true);
    const [, init] = mock.mock.calls.at(-1).arguments;
    assert.deepEqual(JSON.parse(init.body), { given: text, onlyIfCorrect: true });
  }
});

test("short speech stops after 800 ms of silence, ignoring initial silence", () => {
  const detector = new SpeechDetector();
  const quiet = new Float32Array(320);
  const speech = new Float32Array(320).fill(0.1);
  for (let i = 0; i < 50; i++) assert.equal(detector.push(quiet), false);
  assert.equal(detector.hasSpeech, false);
  for (let i = 0; i < 5; i++) detector.push(speech);
  for (let i = 0; i < 39; i++) assert.equal(detector.push(quiet), false);
  detector.push(speech);
  for (let i = 0; i < 39; i++) assert.equal(detector.push(quiet), false);
  assert.equal(detector.push(quiet), true);
});

test("a speaking session reuses its capture module but releases each recording", async (t) => {
  let loads = 0, stops = 0, disconnects = 0, processors = 0;
  const stub = (object, key, value) => {
    const original = Object.getOwnPropertyDescriptor(object, key);
    Object.defineProperty(object, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(object, key, original) : delete object[key]);
  };
  stub(globalThis, "window", { setTimeout, clearTimeout });
  stub(globalThis, "navigator", { mediaDevices: { getUserMedia: async () => ({
    getTracks: () => [{ stop: () => stops++ }],
    getAudioTracks: () => [{}],
  }) } });
  stub(globalThis, "AudioWorkletNode", class {
    port = { close() {}, postMessage(message) { if (message === "stop") processors++; } };
    connect() { queueMicrotask(() => this.port.onmessage({ data: new Float32Array(320) })); }
    disconnect() {}
  });
  const context = {
    resume: async () => {},
    audioWorklet: { addModule: async () => { loads++; } },
    createMediaStreamSource: () => ({ connect() {}, disconnect() { disconnects++; } }),
  };
  const first = new AbortController();
  await assert.rejects(recordAnswer(first.signal, () => first.abort(), context), { name: "AbortError" });
  const second = new AbortController();
  await assert.rejects(recordAnswer(second.signal, finish => finish(), context), /anlayamadım|hear an answer/);
  assert.deepEqual([loads, stops, disconnects, processors], [1, 2, 2, 2]);
});

test("word and sentence dictation request different server normalization", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ text: "ok" }));
  for (const mode of ["word", "sentence"]) {
    await transcribe(new Blob(["sample"]), "en", new AbortController().signal, mode);
    assert.equal(mock.mock.calls.at(-1).arguments[0], "/api/wordbox/transcribe?language=en&mode=" + mode);
  }
});
