import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { SentencePractice, sentencePractice } from "../src/sentences.ts";
import { statisticsSource } from "../src/phrase-views.ts";
import {
  statsOverview,
  statsTable,
  tabs,
  wordForm,
  guide,
} from "../src/views.ts";
import { setLanguage } from "../src/i18n.ts";
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  setLanguage("en");
});
const fixture = () => ({
  wordEditingLocked: false,
  words: [
    {
      id: "sentence1",
      en: "I am at home.",
      tr: "Evdeyim.",
      asked: 0,
      correct: 0,
      incorrect: 0,
      learned: false,
      difficulty: 1,
    },
  ],
  dailyStats: [],
  study: { day: "2026-10-22", newLimit: 5, introduced: 0, rate: 0, total: 0 },
  progress: { sequence: 0 },
  tomorrow: { day: "2026-10-23", newLimit: 0, rate: 0, reviewCount: 0 },
});
const controller = () =>
  new SentencePractice(
    () => {},
    (error) => {
      throw error;
    },
  );
test("sentence tab is optional, bilingual and accessible during unfinished word practice", () => {
  const markup = tabs("sentences", true);
  assert.match(markup, /data-tab="sentences"[^>]*aria-current="page"/);
  assert.doesNotMatch(markup, /data-tab="sentences"[^>]*disabled/);
  assert.match(markup, /Sentence practice/);
  setLanguage("tr");
  assert.match(tabs("sentences", true), /Cümle alıştırması/);
  assert.match(wordForm(null), /name="sentenceTr"/);
  assert.match(guide(null), /Cümle alıştırması bağımsızdır/);
});
test("prompt hides English until a result or revealed hint", () => {
  const view = controller();
  view.data = fixture();
  view.ready = true;
  view.question = {
    word: { id: "sentence1", en: "", tr: "Evdeyim." },
    direction: "tr2en",
  };
  const question = sentencePractice(view);
  assert.match(question, /Evdeyim/);
  assert.doesNotMatch(question, /I am at home/);
  view.result = { pending: true };
  assert.match(sentencePractice(view), /has not been marked incorrect/);
  view.hint = "I am at home.";
  assert.match(sentencePractice(view), /I am at home/);
  view.result = { correct: true, expected: "I am at home." };
  assert.match(sentencePractice(view), /Reference translation/);
});
test("translation preparation pages contain no more than twenty source options and escape content", () => {
  const view = controller();
  view.data = fixture();
  view.managing = true;
  view.candidates = Array.from({ length: 45 }, (_, index) => ({
    wordId: `s${index}`,
    word: `term${index}`,
    en: "<script>bad</script>",
    tr: "",
    approved: false,
  }));
  view.choose("s0");
  assert.equal(
    (sentencePractice(view).match(/<option value="s/g) ?? []).length,
    20,
  );
  assert.doesNotMatch(sentencePractice(view), /<script>bad/);
  assert.match(sentencePractice(view), /&lt;script&gt;/);
  view.page = 3;
  view.choose("s40");
  assert.equal(
    (sentencePractice(view).match(/<option value="s/g) ?? []).length,
    5,
  );
});
test("sentence statistics are independent and keep twenty daily records per page", () => {
  const data = fixture();
  data.dailyStats = Array.from({ length: 45 }, (_, i) => ({
    date: `2026-09-${String(i + 1).padStart(2, "0")}`,
    correct: 1,
    incorrect: 0,
    newWords: [],
    oldReviews: 1,
    oldIds: [],
    hints: 0,
  }));
  assert.match(statisticsSource("sentences"), /value="sentences" selected/);
  const summary = statsOverview(data, "sentences");
  assert.match(summary, /new sentence limit/);
  assert.doesNotMatch(summary, /English → Turkish/);
  const table = statsTable(data.dailyStats, null, "sentences", 2);
  assert.equal(
    (table.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1].match(/<tr>/g) ?? [])
      .length,
    20,
  );
});
test("answer and next update in memory without downloading full state; pending or failed AI creates no client result", async () => {
  const view = controller();
  view.data = fixture();
  const calls = [];
  globalThis.fetch = async (path, options) => {
    calls.push(String(path));
    if (String(path).endsWith("/next"))
      return Response.json({
        question: {
          word: { id: "sentence1", en: "", tr: "Evdeyim." },
          direction: "tr2en",
        },
        study: { ...fixture().study, introduced: 1 },
        hint: "",
      });
    const input = JSON.parse(options.body);
    if (!input.evaluate) return Response.json({ pending: true });
    return Response.json({ error: "AI unavailable" }, { status: 503 });
  };
  await view.next();
  view.given = "I am home.";
  await view.submit();
  assert.equal(view.result.pending, true);
  assert.equal(view.data.dailyStats.length, 0);
  await view.submit(true);
  assert.equal(view.result.pending, true);
  assert.match(view.error, /AI unavailable/);
  assert.equal(view.data.words[0].asked, 0);
  assert.deepEqual(calls, [
    "/api/wordbox/sentences/next",
    "/api/wordbox/sentences/answer",
    "/api/wordbox/sentences/answer",
  ]);
});

test("new sentences automatically play English and the listen button can replay before answering", async () => {
  const originalWindow = globalThis.window;
  const originalSpeech = globalThis.speechSynthesis;
  const originalUtterance = globalThis.SpeechSynthesisUtterance;
  const spoken = [];
  globalThis.window = Object.assign(new EventTarget(), { speechSynthesis: true });
  globalThis.speechSynthesis = {
    cancel() {},
    getVoices() {
      return [{ lang: "en-US" }];
    },
    speak(value) {
      spoken.push([value.text, value.lang]);
    },
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  try {
    const view = controller();
    view.data = fixture();
    let count = 0;
    globalThis.fetch = async () =>
      Response.json(
        count++ < 2
          ? {
              question: {
                word: { id: "sentence1", en: "", tr: "Evdeyim." },
                direction: "tr2en",
              },
              study: fixture().study,
              hint: "",
              audio: "I am at home.",
            }
          : { question: null, study: fixture().study, hint: "", audio: "" },
      );
    await view.next();
    assert.deepEqual(spoken, [["I am at home.", "en-US"]]);
    assert.match(sentencePractice(view), /data-action="sentence-speak"/);
    assert.equal(view.hint, "");
    assert.doesNotMatch(sentencePractice(view), />I am at home[.!]</);
    await view.action("sentence-speak");
    assert.equal(spoken.length, 2);
    view.choose("sentence1");
    sentencePractice(view);
    assert.equal(spoken.length, 2);
    await view.next();
    assert.equal(spoken.length, 3);
    await view.next();
    assert.equal(spoken.length, 3);
    assert.equal(view.audio, "");
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    if (originalSpeech === undefined) delete globalThis.speechSynthesis;
    else globalThis.speechSynthesis = originalSpeech;
    if (originalUtterance === undefined)
      delete globalThis.SpeechSynthesisUtterance;
    else globalThis.SpeechSynthesisUtterance = originalUtterance;
  }
});

test("saved correct sentence answers read the reference once; pending, incorrect and failed checks stay silent", async () => {
  const originalWindow = globalThis.window;
  const originalSpeech = globalThis.speechSynthesis;
  const originalUtterance = globalThis.SpeechSynthesisUtterance;
  const spoken = [];
  globalThis.window = Object.assign(new EventTarget(), { speechSynthesis: true });
  globalThis.speechSynthesis = {
    cancel() {},
    getVoices() {
      return [{ lang: "en-US" }];
    },
    speak(value) {
      spoken.push(value.text);
    },
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  try {
    for (const response of [
      { body: { pending: true }, speech: false },
      { body: { correct: false, expected: "I am at home." }, speech: false },
      { body: { error: "AI unavailable" }, status: 503, speech: false },
      { body: { correct: true, expected: "I am at home." }, speech: true },
      {
        body: {
          correct: true,
          expected: "I am at home.",
          feedback: "Accepted alternative.",
        },
        speech: true,
        ai: true,
      },
    ]) {
      const view = controller();
      view.data = fixture();
      view.question = {
        word: { id: "sentence1", en: "", tr: "Evdeyim." },
        direction: "tr2en",
      };
      view.given = "I am home.";
      globalThis.fetch = async () =>
        Response.json(response.body, { status: response.status ?? 200 });
      const before = spoken.length;
      await view.submit(response.ai ?? false);
      assert.equal(spoken.length - before, response.speech ? 1 : 0);
      if (response.speech) assert.equal(spoken.at(-1), "I am at home.");
      sentencePractice(view);
      assert.equal(spoken.length - before, response.speech ? 1 : 0);
    }
    const stale = controller();
    stale.question = { word: { id: "sentence1" }, direction: "tr2en" };
    stale.given = "I am home.";
    let release;
    globalThis.fetch = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    const pending = stale.submit();
    stale.reset();
    const before = spoken.length;
    release(Response.json({ correct: true, expected: "I am at home." }));
    await pending;
    assert.equal(spoken.length, before);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    if (originalSpeech === undefined) delete globalThis.speechSynthesis;
    else globalThis.speechSynthesis = originalSpeech;
    if (originalUtterance === undefined)
      delete globalThis.SpeechSynthesisUtterance;
    else globalThis.SpeechSynthesisUtterance = originalUtterance;
  }
});
