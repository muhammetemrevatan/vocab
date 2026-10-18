import test from "node:test";
import assert from "node:assert/strict";
import { paginate, matchingWords, pageNavigation } from "../src/pagination.ts";
import { wordList, statsTable, statsOverview } from "../src/views.ts";
import { setLanguage } from "../src/i18n.ts";

setLanguage("tr");
const words = Array.from({ length: 45 }, (_, index) => ({
  id: `word-${index + 1}`,
  en: `term-${String(index + 1).padStart(3, "0")}`,
  tr: index % 2 ? "aranan" : "diğer",
  asked: 3,
  correct: 2,
  incorrect: 1,
  hintUsed: 0,
  difficulty: 2,
  learned: false,
}));
const days = Array.from({ length: 45 }, (_, index) => ({
  date: new Date(Date.UTC(2026, 9, 18 - index)).toISOString().slice(0, 10),
  correct: 2,
  incorrect: 1,
  newWords: [],
  oldReviews: 3,
  oldIds: [],
  hints: 0,
}));
const rows = (markup) =>
  (markup.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1].match(/<tr>/g) ?? []).length;

test("pagination preserves every record once across 20-record pages", () => {
  const pages = [1, 2, 3].map((page) => paginate(words, page));
  assert.deepEqual(
    pages.map((page) => page.items.length),
    [20, 20, 5],
  );
  assert.deepEqual(
    pages.flatMap((page) => page.items.map((word) => word.id)),
    words.map((word) => word.id),
  );
  assert.equal(paginate(words.slice(0, 20), 1).pages, 1);
  assert.equal(paginate(words.slice(0, 21), 1).pages, 2);
});

test("empty data and a deleted last page produce a valid page", () => {
  assert.deepEqual(paginate([], 3).items, []);
  assert.equal(paginate([], 3).page, 1);
  assert.equal(paginate(words.slice(0, 40), 3).page, 2);
  assert.equal(paginate(words, -1).page, 1);
  assert.equal(paginate(words, NaN).page, 1);
});

test("word pages slice search results instead of searching only the current page", () => {
  const markup = wordList(words, "", false, 2);
  assert.equal(rows(markup), 20);
  assert.match(markup, /term-021/);
  assert.match(markup, /term-040/);
  assert.doesNotMatch(markup, /term-001|term-041/);
  assert.equal(matchingWords(words, "aranan").length, 22);
  assert.equal(rows(wordList(words, "aranan", false, 2)), 2);
  assert.equal(rows(wordList(words.slice(0, 40), "", false, 3)), 20);
});

test("word and phrase daily statistics are paginated without changing summary totals", () => {
  for (const kind of ["words", "phrases"]) {
    const markup = statsTable(days, null, kind, 2);
    assert.equal(rows(markup), 20);
    assert.match(markup, /data-date="2026-09-28"/);
    assert.doesNotMatch(markup, /data-date="2026-10-18"/);
    assert.equal(rows(statsTable(days, null, kind, 3)), 5);
    const summary = statsOverview(
      {
        words,
        dailyStats: days,
        study: { rate: 0.8, introduced: 1, newLimit: 3 },
      },
      kind,
    );
    assert.match(summary, /Toplam cevap<\/span><strong>135/);
  }
});

test("pagination controls expose current, previous and next pages in both languages", () => {
  const first = pageNavigation(45, 1, "words");
  assert.match(first, /data-page="0" disabled/);
  assert.match(first, /aria-current="page">1</);
  assert.match(pageNavigation(45, 3, "stats"), /data-page="4" disabled/);
  setLanguage("en");
  const english = pageNavigation(45, 2, "words");
  assert.match(english, /Word pages/);
  assert.match(english, /Showing 21–40 \/ 45/);
  assert.match(english, /Previous|Next/);
  setLanguage("tr");
});
