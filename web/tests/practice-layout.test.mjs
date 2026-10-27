import test from "node:test";
import assert from "node:assert/strict";
import { practice, wordForm } from "../src/views.ts";
import { phrasePractice } from "../src/phrase-views.ts";
import { sentencePractice, SentencePractice } from "../src/sentences.ts";
import { grammarPractice, GrammarPractice } from "../src/grammar.ts";
import { setLanguage } from "../src/i18n.ts";

test("all four practice pages use the same heading structure in both languages", () => {
  for (const language of ["en", "tr"]) {
    setLanguage(language);
    const pages = [
      practice({
        question: null,
        extra: false,
        data: {
          dailyStats: [],
          study: { day: "2026-10-27", newLimit: 5, rate: 0 },
          words: [],
          wordEditingLocked: false,
        },
      }),
      phrasePractice({ data: null, busy: true }),
      sentencePractice(
        new SentencePractice(
          () => {},
          () => {},
        ),
      ),
      grammarPractice(
        new GrammarPractice(
          () => {},
          () => {},
        ),
      ),
    ];
    for (const page of pages) {
      assert.match(
        page,
        /<header class="page-intro practice-intro"><div class="practice-intro-copy"><p class="eyebrow">/,
      );
      assert.equal((page.match(/<h1 /g) ?? []).length, 1);
      assert.match(
        page,
        /<h1 class="page-heading">[^<]+<\/h1><p class="page-subtitle">/,
      );
    }
    assert.match(
      pages[0],
      language === "en" ? /Your daily word practice/ : /Günlük kelime çalışman/,
    );
  }
  setLanguage("en");
});

test("the Turkish sentence field uses the themed full-width form layout", () => {
  setLanguage("en");
  const markup = wordForm(null);
  assert.match(
    markup,
    /<label class="field" for="sentenceTr">Turkish sentence<textarea id="sentenceTr" name="sentenceTr"/,
  );
  assert.match(markup, /rows="3" placeholder="Write the Turkish translation/);
});
