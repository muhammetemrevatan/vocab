import test from "node:test";
import assert from "node:assert/strict";
import { SpeechDetector, recordAnswer } from "../src/record-answer.ts";
import { transcriptForInput } from "../src/voice.ts";
import { matchesSpokenWord } from "../src/spelling.ts";

test("only complete, matching spoken answers are eligible for auto-advance", () => {
  const word = { en: "bridge", tr: "köprü / bağlantı" };
  for (const given of ["köprü", "KOPRU", "bağlantı", "Köprü, baglanti"])
    assert.equal(matchesSpokenWord(word, "en2tr", given), true);
  for (const given of ["köprücük", "köpruğ", "köprü, yanlış", "", "  ", "bridge"])
    assert.equal(matchesSpokenWord(word, "en2tr", given), false);
  assert.equal(matchesSpokenWord(word, "tr2en", "BRIDGE"), true);
  assert.equal(matchesSpokenWord(word, "tr2en", "brigde"), false);
  const context = {word:"bridge",examples:[{meanings:["geçiş"]}]};
  assert.equal(matchesSpokenWord(word, "en2tr", "gecis", context), true);
  assert.equal(matchesSpokenWord(word, "en2tr", "gecis", {...context,word:"door"}), false);
  assert.equal(matchesSpokenWord({en:"study", tr:"çalışma odası"}, "en2tr", "calisma odasi"), true);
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
    connect() {}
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

test("dictation keeps Turkish letters and contractions, and preserves sentence punctuation", () => {
  assert.equal(transcriptForInput(" Yatak odası. ", false), "Yatak odası");
  assert.equal(transcriptForInput("Don’t!", false), "Don't");
  assert.equal(transcriptForInput("Did you escape?", true), "Did you escape?");
  assert.equal(transcriptForInput("...", false), "");
});
