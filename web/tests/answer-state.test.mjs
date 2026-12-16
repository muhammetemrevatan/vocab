import test from "node:test";
import assert from "node:assert/strict";
import { applyAnswerUpdate } from "../src/answer-state.ts";

const fixture = () => ({
  words: [
    { id: "a", asked: 0, image: "saved.png" },
    { id: "b", asked: 2 },
  ],
  dailyStats: [{ date: "2026-10-20", correct: 4 }],
  progress: { sequence: 0 },
  study: {},
  tomorrow: {},
  wordEditingLocked: true,
});
const answer = () => ({
  word: { id: "a", asked: 1, correct: 1 },
  daily: { date: "2026-10-21", correct: 1 },
  update: {
    practice: { remaining: 7, canStartExtra: false, canStartHard: false },
    learningStreak: 3,
    progress: { sequence: 1, hintEditWordId: "a" },
    study: { introduced: 1 },
    tomorrow: { newLimit: 5 },
    wordEditingLocked: false,
  },
});
test("compact updates preserve other words, images and historical statistics", () => {
  const state = fixture();
  const other = state.words[1];
  assert.equal(applyAnswerUpdate(state, answer()), true);
  assert.equal(state.words[0].asked, 1);
  assert.equal(state.words[0].image, "saved.png");
  assert.equal(state.words[1], other);
  assert.deepEqual(
    state.dailyStats.map((day) => day.date),
    ["2026-10-21", "2026-10-20"],
  );
  assert.equal(state.dailyStats[1].correct, 4);
  assert.equal(state.progress.hintEditWordId, "a");
  assert.equal(state.wordEditingLocked, false);
  assert.equal(state.study.introduced, 1);
  assert.equal(state.practice.remaining, 7);
  assert.equal(state.learningStreak, 3);
});
test("retrying the same saved answer never increments counters twice", () => {
  const state = fixture();
  const result = answer();
  applyAnswerUpdate(state, result);
  const once = structuredClone(state);
  applyAnswerUpdate(state, result);
  assert.deepEqual(state, once);
  assert.equal(state.dailyStats.length, 2);
});
test("legacy responses and unknown words request a full refresh without partial changes", () => {
  for (const result of [
    { word: { id: "a" } },
    { ...answer(), daily: undefined },
    { ...answer(), word: { id: "missing" } },
  ]) {
    const state = fixture();
    const before = structuredClone(state);
    assert.equal(applyAnswerUpdate(state, result), false);
    assert.deepEqual(state, before);
  }
});
