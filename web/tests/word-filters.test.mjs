import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchingWords, toggleWordFilter } from "../src/pagination.ts";
import { wordList, guide } from "../src/views.ts";
import { setLanguage } from "../src/i18n.ts";

const sample = JSON.parse(readFileSync(new URL("./word-filters.json", import.meta.url), "utf8"));

test("Android and web share search and filter cases", () => {
  for (const [filters, query, expected] of sample.cases) {
    const matches = matchingWords(sample.words, query, filters, sample.rules.hardThreshold);
    assert.equal(matches.map((word) => word.id).join(""), expected, filters + " " + query);
  }
  assert.equal(matchingWords(sample.words, "", ["hard"], 2.4).length, 1);
  assert.equal(matchingWords(sample.words, "", ["hard"]).length, 0);
});

test("switching to unseen clears incompatible study filters and preserves image filters", () => {
  const unseen = toggleWordFilter(["noImage", "studied", "hard"], "unseen");
  assert.deepEqual(unseen, ["noImage", "unseen"]);
  assert.deepEqual(toggleWordFilter(unseen, "hard"), ["noImage", "hard"]);
  assert.deepEqual(toggleWordFilter(unseen, "studied"), ["noImage", "studied"]);
  assert.deepEqual(toggleWordFilter(unseen, "unseen"), ["noImage"]);
});

test("filter before pagination, preserve locks and localize both filters and guide", () => {
  const words = Array.from({ length: 88 }, (_, i) => ({
    ...sample.words[i % 4], id: String(i), correct: 0, incorrect: 0,
  }));
  setLanguage("en");
  const page = wordList(words, "", true, 2, ["hard", "noImage"], 2.3);
  assert.equal((page.match(/class="word-cell"/g) ?? []).length, 2);
  assert.match(page, /data-filter="hard" aria-pressed="true"/);
  assert.match(page, /Clear filters/);
  assert.match(page, /No example sentence/);
  assert.match(page, /data-id="85"[^>]*disabled/);
  assert.match(guide(), /combine search and filters/);
  setLanguage("tr");
  assert.match(wordList(words,"",false,1,["unseen"],2.3), /Çalışılmayanlar/);
  assert.match(guide(), /Filtreler tekrar planını etkilemez/);
});
