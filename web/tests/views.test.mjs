import { setLanguage } from "../src/i18n.ts";
setLanguage("tr");
import test from "node:test";
import assert from "node:assert/strict";
import * as views from "../src/views.ts";

const word = {
  id: "word-1",
  en: "miss",
  tr: "özlemek / kaçırmak",
  sentence: "I miss my family.",
  asked: 4,
  correct: 2,
  incorrect: 2,
  hintUsed: 1,
  difficulty: 2.5,
  wrongStreak: 1,
  learned: false,
  nextReviewDate: "2026-10-14",
  directionReview: {
    en2tr: {
      asked: 2,
      correct: 1,
      incorrect: 1,
      recallAsked: 1,
      recallCorrect: 0,
      recallSupported: 0,
      nextReviewDate: "2026-10-14",
    },
    tr2en: {
      asked: 2,
      correct: 1,
      incorrect: 1,
      recallAsked: 1,
      recallCorrect: 1,
      recallSupported: 0,
      nextReviewDate: "2026-10-15",
    },
  },
};

const data = {
  words: [word],
  dailyStats: [
    {
      date: "2026-10-13",
      correct: 2,
      incorrect: 1,
      hints: 1,
      hintedCorrect: 0,
      contextAnswers: 0,
      contextCorrect: 0,
      oldReviews: 2,
      oldIds: [word.id],
      newWords: [{ id: word.id, en: word.en, tr: word.tr, learned: false }],
    },
  ],
  study: {
    day: "2026-10-13",
    newLimit: 1,
    total: 2,
    rate: 0.75,
    introduced: 1,
  },
  progress: { sequence: 8 },
  tomorrow: { day: "2026-10-14", reviewCount: 1, newLimit: 1, rate: 0.75 },
};

function practiceView(overrides = {}) {
  return {
    data,
    tab: "practice",
    direction: "mixed",
    question: { word, direction: "en2tr", contextEligible: true },
    result: null,
    hint: false,
    context: null,
    contextIndex: 0,
    contextError: "",
    extra: false,
    extraCount: 0,
    search: "",
    editing: null,
    selectedDay: null,
    given: "",
    busy: false,
    ...overrides,
  };
}

test("navigation preserves sign out and the persistent theme control", () => {
  const header = views.header(data, true);
  assert.match(header, /data-action="logout"/);
  assert.match(header, /data-action="toggle-theme"/);
  assert.match(header, /3 günlük öğrenme/);
  assert.match(header, /data-tab="guide"/);
  assert.doesNotMatch(views.tabs("practice"), /data-tab="guide"/);
});

test("practice retains answer, hint, context, direction, and extra-work controls", () => {
  const markup = views.practice(practiceView());
  for (const control of [
    "answerForm",
    "answer",
    "hint",
    "context",
    "direction",
    "speak-word",
  ]) {
    assert.ok(markup.includes(control), `missing ${control}`);
  }
  const extra = views.practice(practiceView({ extra: true }));
  assert.match(extra, /serbest çalışma|Ek çalışma/i);
  assert.match(extra, /data-action="stop-extra"/);
  assert.match(extra, /etkilemez/);
});

test("a wrong answer offers hint editing when no media is saved", () => {
  const markup = views.practice(
    practiceView({
      question: {
        word: { ...word, sentence: "", image: "" },
        direction: "en2tr",
        contextEligible: false,
      },
      result: { correct: false, expected: word.tr },
    }),
  );
  assert.match(markup, /Bu kelime için henüz resim veya cümle eklenmedi/);
  assert.match(markup, /data-action="edit-current"[^>]*>Resim veya cümle ekle/);
});

test("Turkish to English practice keeps the answer and its audio hidden", () => {
  const markup = views.practice(
    practiceView({
      question: { word, direction: "tr2en", contextEligible: false },
    }),
  );
  assert.match(markup, /özlemek \/ kaçırmak/);
  assert.doesNotMatch(markup, /<div class="word-display[^>]*>miss</);
  assert.doesNotMatch(markup, /data-action="speak-word"/);
});

test("word form keeps save, AI suggestion, and image upload hooks", () => {
  const markup = views.wordForm(null);
  assert.match(markup, /id="wordForm"/);
  assert.match(markup, /data-action="ai-word"/);
  assert.match(markup, /data-action="image-search"/);
  assert.match(markup, /type="file"/);
  assert.match(markup, /type="submit"/);
  const hintForm = views.wordForm(word, true);
  assert.match(hintForm, /İpucu ekle/);
  assert.match(hintForm, /Kaydettikten sonra soruya döneceksin/);
});

test("word list retains migration, search, review details, and row actions", () => {
  const empty = views.wordList([], "");
  assert.match(empty, /id="desktopBackup"/);
  const markup = views.wordList([word], "miss");
  for (const control of [
    'id="search"',
    "direction-detail",
    "learned",
    "edit",
    "delete",
  ]) {
    assert.ok(markup.includes(control), `missing ${control}`);
  }
  assert.doesNotMatch(markup, /Art arda yanlış/);
});

test("unfinished daily work disables adding and editing words", () => {
  assert.match(
    views.header({ ...data, wordEditingLocked: true }),
    /data-tab="add"[^>]*disabled/,
  );
  assert.match(
    views.wordList([word], "", true),
    /aria-label="Düzenle" disabled/,
  );
  assert.doesNotMatch(
    views.header({ ...data, wordEditingLocked: false }),
    /data-tab="add"[^>]*disabled/,
  );
  const guide = views.guide(data);
  assert.match(guide, /önce mevcut cevap yanlış olarak kaydedilir/);
  assert.match(guide, /iki yönde tamamladıktan sonra/);
});

test("statistics keep real daily values and the selected-day word dialog", () => {
  assert.match(views.statsOverview(data), /75%/);
  const markup = views.statsTable(data.dailyStats, data.dailyStats[0]);
  assert.match(markup, /data-action="day-words"/);
  assert.match(markup, /id="dayDialog"/);
  assert.match(markup, /miss/);
});

test("statistics aggregate both directions from recorded direction histories", () => {
  const markup = views.statsOverview({
    ...data,
    words: [
      word,
      {
        ...word,
        id: "word-2",
        directionReview: {
          en2tr: {
            asked: 3,
            correct: 2,
            incorrect: 1,
            recallAsked: 2,
            recallCorrect: 1,
            recallSupported: 1,
          },
          tr2en: {
            asked: 1,
            correct: 0,
            incorrect: 1,
            recallAsked: 1,
            recallCorrect: 0,
            recallSupported: 0,
          },
        },
      },
      { ...word, id: "legacy-word", directionReview: undefined },
    ],
  });
  assert.match(
    markup,
    /İngilizce → Türkçe<\/th><td>5<\/td><td>3 \/ 2<\/td><td>60%<\/td><td>3<\/td><td>1 \/ 1 \/ 1/,
  );
  assert.match(
    markup,
    /Türkçe → İngilizce<\/th><td>3<\/td><td>1 \/ 2<\/td><td>33%<\/td><td>2<\/td><td>1 \/ 0 \/ 1/,
  );
  assert.match(markup, /75%/);
  assert.match(markup, /yönü bilinmeyen eski masaüstü cevapları/);
});

test("guide keeps the repeat schedule, learning score, and extra-work rules", () => {
  const markup = views.guide(data);
  assert.match(markup, /14 ve 30 güne/);
  assert.match(markup, /%70/);
  assert.match(markup, /75% öğrenme puanı/);
  assert.match(markup, /günlük ilk kalıcılık denemesi/);
  assert.match(markup, /Ek çalışma/);
});

test("spelling review keeps answers editable and hides feedback until explicit evaluation", () => {
  setLanguage("en");
  try {
    const pending = practiceView({
      question: { word: { ...word, en: "anniversary" }, direction: "tr2en" },
      given: "annivarsary",
      spellingWarning: "annivarsary",
    });
    const markup = views.practice(pending);
    assert.match(
      markup,
      /aria-invalid="spelling" aria-describedby="spelling-warning"/,
    );
    assert.match(markup, /It has not been marked correct or incorrect yet/);
    assert.match(markup, /data-action="confirm-spelling"/);
    assert.doesNotMatch(markup, /value="annivarsary"[^>]*readonly/);
    assert.doesNotMatch(markup, /feedback (good|bad)/);
    assert.doesNotMatch(markup, />anniversary</);
    assert.doesNotMatch(
      views.practice({ ...pending, given: "anniversary" }),
      /id="spelling-warning"/,
    );
    setLanguage("tr");
    assert.match(
      views.practice(pending),
      /Henüz doğru veya yanlış kaydedilmedi/,
    );
    assert.match(views.guide(data), /küçük yazım hatası uyarısı/);
  } finally {
    setLanguage("tr");
  }
});
