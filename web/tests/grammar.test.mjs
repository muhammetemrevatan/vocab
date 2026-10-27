import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { GrammarPractice, grammarPractice } from "../src/grammar.ts";
import { tabs, guide } from "../src/views.ts";
import { setLanguage } from "../src/i18n.ts";
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  setLanguage("en");
});
const ids = [
  "present_simple",
  "present_continuous",
  "present_perfect",
  "present_perfect_continuous",
  "past_simple",
  "past_continuous",
  "past_perfect",
  "past_perfect_continuous",
  "future_simple",
  "future_continuous",
  "future_perfect",
  "future_perfect_continuous",
];
const session = (overrides = {}) => ({
  id: "round1",
  total: 5,
  position: 1,
  answered: 0,
  correct: 0,
  incorrect: 0,
  completed: false,
  question: { id: "1", tr: "Şu anda evde çalışıyorum." },
  ...overrides,
});
const state = () => ({
  tenses: ids.map((id) => ({
    id,
    name:
      id
        .split("_")
        .map((s) => s[0].toUpperCase() + s.slice(1))
        .join(" ") + " Tense",
    formula: "Subject + am/is/are + verb-ing",
    ruleEn: "An action in progress.",
    ruleTr: "Şu anda süren eylem.",
  })),
  eligibleWords: 8,
  maxCount: 20,
  session: null,
});
const controller = () =>
  new GrammarPractice(
    () => {},
    (error) => {
      throw error;
    },
  );
const feedback = {
  correct: false,
  given: "I work at home now.",
  expected: "I am working at home now.",
  tense: "Present Continuous Tense",
  formula: "Subject + am/is/are + verb-ing",
  rule: "Use for actions in progress now.",
  explanation: "Use am + working for an action in progress.",
};

test("grammar tab and setup offer twelve English tense names without a daily lock", () => {
  setLanguage("en");
  assert.match(
    tabs("grammar", true),
    /data-tab="grammar"[^>]*aria-current="page"/,
  );
  assert.doesNotMatch(tabs("grammar", true), /data-tab="grammar"[^>]*disabled/);
  const view = controller();
  view.data = state();
  const markup = grammarPractice(view);
  assert.equal((markup.match(/name="grammarTense"/g) ?? []).length, 12);
  assert.match(markup, /Present Continuous Tense/);
  assert.match(markup, /max="20"/);
  assert.match(markup, /value="5"/);
  assert.match(markup, /Start as many rounds as you like/);
  assert.match(guide(), /Grammar practice is independent/);
  setLanguage("tr");
  assert.match(grammarPractice(view), /Tur başına cümle sayısı/);
});

test("questions expose only the Turkish prompt; incorrect results teach the rule and escape AI content", () => {
  const view = controller();
  view.data = { ...state(), session: session() };
  view.setup = false;
  const prompt = grammarPractice(view);
  assert.match(prompt, /Şu anda evde çalışıyorum/);
  assert.doesNotMatch(
    prompt,
    /Present Continuous Tense|Subject \+|I am working/,
  );
  view.data.session.result = {
    ...feedback,
    explanation: "<script>unsafe</script>",
  };
  const marked = grammarPractice(view);
  assert.match(marked, /I am working at home now/);
  assert.match(marked, /Present Continuous Tense/);
  assert.match(marked, /am\/is\/are/);
  assert.doesNotMatch(marked, /<script>/);
  assert.match(marked, /&lt;script&gt;/);
  view.data.session.result = { ...feedback, correct: true };
  assert.doesNotMatch(grammarPractice(view), /Present Continuous Tense/);
});

test("empty vocabulary and invalid round settings do not issue AI requests", async () => {
  const view = controller();
  view.data = { ...state(), eligibleWords: 0 };
  assert.match(grammarPractice(view), /Study at least one word first/);
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json(session());
  };
  view.selected = [];
  await view.start();
  assert.match(view.error, /Choose at least one tense/);
  view.selected = ["present_simple"];
  view.count = 21;
  await view.start();
  assert.equal(calls, 0);
});

test("round creation preserves its request ID on a lost response, then uses a new ID for a new round", async () => {
  const view = controller();
  view.data = state();
  view.selected = ["past_simple", "future_simple"];
  view.count = 10;
  const inputs = [];
  globalThis.fetch = async (path, options) => {
    inputs.push(JSON.parse(options.body));
    if (inputs.length === 1) throw new TypeError("lost response");
    return Response.json(session());
  };
  await view.start();
  assert.equal(view.setup, true);
  assert.equal(view.data.session, null);
  await view.start();
  assert.equal(view.setup, false);
  assert.deepEqual(inputs[0], inputs[1]);
  assert.equal(inputs[1].count, 10);
  assert.deepEqual(inputs[1].tenses, ["past_simple", "future_simple"]);
  await view.action("grammar-setup");
  await view.start();
  assert.notEqual(inputs[2].requestId, inputs[1].requestId);
});

test("failed AI assessment keeps the answer through reload and retries without double counting", async () => {
  const view = controller();
  view.data = { ...state(), session: session() };
  view.setup = false;
  view.given = "I am working at home now.";
  const inputs = [];
  let fail = true;
  globalThis.fetch = async (path, options) => {
    if (String(path).endsWith("/state"))
      return Response.json({ ...state(), session: session() });
    inputs.push(JSON.parse(options.body));
    return fail
      ? Response.json({ error: "AI unavailable" }, { status: 503 })
      : Response.json(
          session({
            answered: 1,
            correct: 1,
            result: { ...feedback, correct: true },
          }),
        );
  };
  await view.submit();
  assert.match(view.error, /AI unavailable/);
  assert.equal(view.data.session.answered, 0);
  const given = view.given;
  await view.enter(true);
  assert.equal(view.given, given);
  fail = false;
  await view.submit();
  assert.equal(inputs[0].requestId, inputs[1].requestId);
  assert.equal(view.data.session.correct, 1);
  await view.submit();
  assert.equal(inputs.length, 2);
});

test("next waits for assessment, resumes server progress and ignores responses after reset", async () => {
  const view = controller();
  view.data = { ...state(), session: session() };
  view.setup = false;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json(
      session({ completed: true, question: null, answered: 5 }),
    );
  };
  await view.next();
  assert.equal(calls, 0);
  view.data.session.result = feedback;
  await view.next();
  assert.equal(view.data.session.completed, true);
  assert.match(grammarPractice(view), /Grammar round complete/);
  let release;
  globalThis.fetch = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const pending = view.enter(true);
  view.reset();
  release(Response.json({ ...state(), session: session() }));
  await pending;
  assert.equal(view.data, null);
  assert.equal(view.busy, false);
});
