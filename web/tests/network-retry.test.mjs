import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { sentenceAnswer, answer, phraseAnswer } from "../src/api.ts";
import { setLanguage } from "../src/i18n.ts";
import { SentencePractice } from "../src/sentences.ts";
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  setLanguage("en");
});
const input = {
  wordId: "sentence-1",
  requestId: "network-retry-request-001",
  given: "I am home.",
  evaluate: false,
  finish: false,
  language: "en",
};
test("connection loss retries once with identical payload and request id", async () => {
  const bodies = [];
  let retries = 0;
  globalThis.fetch = async (path, options) => {
    bodies.push(options.body);
    assert.ok(options.signal instanceof AbortSignal);
    if (bodies.length === 1)
      throw new TypeError("NetworkError when attempting to fetch resource.");
    return Response.json({ pending: true });
  };
  assert.equal((await sentenceAnswer(input, () => retries++)).pending, true);
  assert.equal(retries, 1);
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0], bodies[1]);
  assert.equal(JSON.parse(bodies[1]).requestId, input.requestId);
});
test("a lost response body can be retrieved using the same id without creating a new result", async () => {
  const bodies = [];
  globalThis.fetch = async (path, options) => {
    bodies.push(options.body);
    if (bodies.length === 1)
      return {
        ok: true,
        status: 200,
        json: async () => {
          throw new TypeError("stream interrupted");
        },
      };
    return Response.json({ correct: true, expected: "I am home." });
  };
  assert.equal((await sentenceAnswer(input)).correct, true);
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0], bodies[1]);
});
test("two connection failures stop and leave the typed answer and id available for manual retry", async () => {
  const view = new SentencePractice(
    () => {},
    () => {},
  );
  view.question = {
    word: { id: "sentence-1", en: "", tr: "Evdeyim." },
    direction: "tr2en",
  };
  view.given = "I am home.";
  const bodies = [];
  globalThis.fetch = async (path, options) => {
    bodies.push(options.body);
    throw new DOMException("timeout", "TimeoutError");
  };
  await view.submit();
  assert.equal(bodies.length, 2);
  assert.equal(view.given, "I am home.");
  assert.equal(view.busy, false);
  assert.match(view.error, /not be saved twice/);
  assert.equal(view.notice, "");
  globalThis.fetch = async (path, options) => {
    bodies.push(options.body);
    return Response.json({ pending: true });
  };
  await view.submit();
  assert.equal(bodies.length, 3);
  assert.equal(bodies[0], bodies[2]);
  assert.equal(view.result.pending, true);
});
test("AI evaluation and server validation errors are never automatically retried", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new TypeError("offline");
  };
  await assert.rejects(
    sentenceAnswer({ ...input, evaluate: true }),
    /Could not connect/,
  );
  assert.equal(calls, 1);
  calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ error: "Invalid answer" }, { status: 400 });
  };
  await assert.rejects(sentenceAnswer(input), /Invalid answer/);
  assert.equal(calls, 1);
});
test("word and phrase answers also reuse their id after transport failure", async () => {
  for (const submit of [answer, phraseAnswer]) {
    const bodies = [];
    globalThis.fetch = async (path, options) => {
      bodies.push(options.body);
      if (bodies.length === 1) throw new TypeError("offline");
      return Response.json({ correct: true });
    };
    await submit({
      ...input,
      direction: "en2tr",
      hint: false,
      context: false,
      contextIndex: 0,
    });
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0], bodies[1]);
  }
});
