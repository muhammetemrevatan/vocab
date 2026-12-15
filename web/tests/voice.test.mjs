import test from "node:test";
import assert from "node:assert/strict";
import { SpeechDetector } from "../src/record-answer.ts";
import { transcriptForInput } from "../src/voice.ts";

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

test("dictation keeps Turkish letters and contractions, and preserves sentence punctuation", () => {
  assert.equal(transcriptForInput(" Yatak odası. ", false), "Yatak odası");
  assert.equal(transcriptForInput("Don’t!", false), "Don't");
  assert.equal(transcriptForInput("Did you escape?", true), "Did you escape?");
  assert.equal(transcriptForInput("...", false), "");
});
