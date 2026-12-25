import test from "node:test";
import assert from "node:assert/strict";
import { phrasePractice, statisticsSource } from "../src/phrase-views.ts";
import { setLanguage } from "../src/i18n.ts";

const word = {
  id: "phrase-1",
  en: "What's up?",
  tr: "Naber",
  asked: 1,
  correct: 1,
  incorrect: 0,
};
const data = {
  words: [word],
  study: { day: "2026-10-15", newLimit: 1, introduced: 1 },
};
const base = {
  data,
  ready: true,
  question: { word, direction: "en2tr" },
  result: null,
  direction: "mixed",
  given: "",
  hint: false,
  busy: false,
};

test("English phrase practice translates labels and preserves the actual phrase", () => {
  setLanguage("en");
  const markup = phrasePractice(base);
  assert.match(markup, /Your daily phrase practice/);
  assert.match(markup, /Total phrases/);
  assert.match(markup, /What&#39;s up\?/);
  assert.doesNotMatch(markup, /Kalıp alıştırması|Yeni kalıplar/);
});

test("Turkish to English phrases keep answer audio hidden until an answer is checked", () => {
  setLanguage("en");
  const view = { ...base, question: { word, direction: "tr2en" } };
  const markup = phrasePractice(view);
  assert.match(markup, /class="word-display phrase-prompt">Naber</);
  assert.doesNotMatch(markup, /data-action="phrase-speak"/);
  assert.match(
    phrasePractice({ ...view, result: { correct: false, expected: word.en } }),
    /data-action="phrase-speak"/,
  );
});

test("phrase hints reveal only the selected phrase and explain assisted answers", () => {
  setLanguage("tr");
  const markup = phrasePractice({ ...base, hint: true });
  assert.match(markup, /phrase-hint/);
  assert.match(markup, />Naber</);
  assert.match(markup, /destekli olarak kaydedilir/);
  assert.doesNotMatch(markup, /3 günlük kalıp puanı|NaN%/);
  assert.doesNotMatch(markup, /edit-current|wordForm/);
});

test("statistics selector labels and selected source follow interface language", () => {
  setLanguage("en");
  assert.match(statisticsSource("phrases"), /value="phrases" selected>Phrases/);
  setLanguage("tr");
  assert.match(statisticsSource("words"), /value="words" selected>Kelimeler/);
});

test("an interrupted initial phrase request offers retry instead of false completion", () => {
  setLanguage("en");
  const markup = phrasePractice({ ...base, question: null, ready: false });
  assert.match(markup, /data-action="phrase-retry"/);
  assert.doesNotMatch(markup, /Today's phrase practice is complete/);
});
