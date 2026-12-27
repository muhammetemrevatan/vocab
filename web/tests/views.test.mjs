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
    introduced: 1,
  },
  rules: { reviewIntervals: [1,2,3,7,14,30], hardThreshold:2.3 },
  progress: { sequence: 8 },
  tomorrow: { day: "2026-10-14", reviewCount: 1, newLimit: 1 },
};

test("server freeze dates appear in daily practice and word statistics in both languages", () => {
  const frozen = { ...data, learningStreak: 10, frozenStreakDays: ["2026-10-12"] };
  for (const language of ["tr", "en"]) {
    setLanguage(language);
    try {
      const label = language === "tr" ? "Donduruldu" : "Frozen";
      const notice = language === "tr" ? "Dünkü serin donduruldu" : "Your streak was frozen yesterday";
      const view = practiceView({ data: frozen });
      assert.ok(views.practice(view).includes(notice));
      assert.ok(views.practice({ ...view, question: null }).includes(notice));
      assert.ok(!views.practice({ ...view, extra: true }).includes(notice));
      assert.ok(views.statsOverview(frozen).includes(`12.10.2026 · ${label}`));
      const history = views.statsTable(frozen.dailyStats, null, "words", 1, frozen);
      assert.ok(history.includes(`❄ ${label}`));
      assert.doesNotMatch(history, /data-date="2026-10-12"/);
      assert.doesNotMatch(views.statsTable(frozen.dailyStats, null, "phrases", 1, frozen), /streak-frozen-label/);
      assert.equal(views.statisticsRows(frozen.dailyStats, "words", frozen.frozenStreakDays).length, 2);
    } finally { setLanguage("tr"); }
  }
});

test("only eligible daily cards offer editing before and after an answer in both directions", () => {
  try {
    for (const lang of ["en", "tr"]) {
      setLanguage(lang);
      for (const direction of ["en2tr", "tr2en"]) {
        const question = { word, direction, canEditExample: true };
        const render = (changes = {}) => views.practice(practiceView({question, ...changes}));
        assert.match(render(), /data-action="card-example"/);
        assert.match(render(), lang === "en" ? /Edit example sentence/ : /Örnek cümleyi düzenle/);
        assert.match(render({result: {correct:true}}), /data-action="card-example"/);
        assert.doesNotMatch(render({extra:true}), /data-action="card-example"/);
        assert.doesNotMatch(render({question:{...question,canEditExample:false}}), /data-action="card-example"/);
      }
    }
  } finally { setLanguage("tr"); }
});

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
  assert.doesNotMatch(header, /3 günlük öğrenme/);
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

test("speaking controls and feedback also work during extra and hard word practice", () => {
  setLanguage("en");
  try {
    assert.doesNotMatch(views.practice(practiceView()), /id="speakingMode"/);
    for (const mode of [{}, {extra:true}, {extra:true,hard:true}]) {
      const session = practiceView({...mode, data:{...data,speechEnabled:true},speakingMode:"auto"});
      const waiting = views.practice({...session,voiceReview:true});
      assert.match(waiting,/value="auto" selected/);
      assert.match(waiting,/Confirm with Enter/);
      assert.match(waiting,/Nothing saved yet/);
      assert.doesNotMatch(waiting,/answer-incorrect|answer-correct/);
      for (const correct of [true,false]) {
        const result = views.practice({...session,result:{correct,expected:word.tr}});
        assert.ok(result.includes("practice-card answer-"+(correct?"correct":"incorrect")));
        assert.match(result,/Press Enter for the next word/);
      }
    }
    assert.match(views.guide(), /Auto-advance submits matching spoken answers/);
  } finally {
    setLanguage("tr");
  }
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

test("memory hooks only appear after a miss, with no automatic generation or unsafe markup", () => {
  const question = { word: { ...word, mnemonic: "Kendi <notum>" }, direction: "tr2en" };
  const result = { correct: false, expected: word.en, smartGap: 3 };
  assert.doesNotMatch(views.practice(practiceView({ question })), /Kendi|memory-card/);
  assert.doesNotMatch(views.practice(practiceView({ question, result: { ...result, correct: true } })), /Kendi|memory-card/);
  const saved = views.practice(practiceView({ question, result }));
  assert.match(saved, /Kendi &lt;notum&gt;/);
  assert.match(saved, /Yaklaşık 3 cevap/);
  assert.doesNotMatch(saved, /mnemonic-ai/);
  const missing = views.practice(practiceView({ result }));
  assert.match(missing, /mnemonic-ai/);
  assert.match(missing, /mnemonic-edit/);
  const draft = views.practice(practiceView({ result, mnemonicDraft: "</textarea><script>" }));
  assert.match(draft, /mnemonic-save/);
  assert.doesNotMatch(draft, /<script>/);
  const extra = views.practice(practiceView({ question, result, extra: true }));
  assert.match(extra, /Kendi &lt;notum&gt;/);
  assert.doesNotMatch(extra, /mnemonic-edit|mnemonic-ai|smart-gap/);
});

test("server owns remaining, streak and stage intervals", () => {
  const view = practiceView({ data: { ...data, practice: {remaining: 42}, learningStreak: 17 } });
  assert.match(views.practice(view), /remaining-number">42</);
  assert.match(views.practice(view), /streak-count">17 /);
  assert.match(views.reviewProgress({...word, directionReview:undefined, asked:1,reviewStage:2}, [1,9]), /aria-current="step">9</);
});

test("English memory hooks, smart gaps and guide stay localized", () => {
  setLanguage("en");
  try {
    const wrong = views.practice(practiceView({result: {correct:false, expected:word.tr}}));
    assert.match(wrong, /Memory hook/);
    assert.match(wrong, /Create with AI/);
    assert.match(wrong, /Write my own/);
    for (const smartGap of [10,25]) {
      const correct = views.practice(practiceView({result:{correct:true,smartGap}}));
      assert.ok(correct.includes(`try again after ${smartGap} more answers`));
    }
    const help = views.guide(data);
    assert.match(help, /Smart review/);
    assert.match(help, /memory hook/);
    assert.match(help, /1, 2, 3, 7, 14 and up to 30/);
    assert.doesNotMatch(help, /çağrışım|Akıllı tekrar|clears the retry/);
  } finally {
    setLanguage("tr");
  }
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

test("review action stays available while editing is locked and shows each direction independently", () => {
  const list = views.wordList([word], "", true);
  assert.match(list, /data-action="review-stages" data-id="word-1" aria-haspopup="dialog"/);
  assert.match(list, /<dialog id="reviewDialog"/);
  const item = {
    ...word,
    en: "<miss>",
    directionReview: {
      en2tr: { ...word.directionReview.en2tr, reviewStage: 4 },
      tr2en: { ...word.directionReview.tr2en, reviewStage: 2 },
    },
  };
  const markup = views.reviewProgress(item, data.rules.reviewIntervals);
  assert.match(markup, /&lt;miss&gt;/);
  assert.match(markup, /method="dialog"/);
  const [en, tr] = markup.split("</section>");
  assert.match(en, /İngilizce → Türkçe.*7 günlük aşama/);
  assert.match(en, /aria-current="step">7<\/li>/);
  assert.match(en, /14\.10\.2026/);
  assert.equal((en.match(/review-step reached/g) ?? []).length, 4);
  assert.match(tr, /Türkçe → İngilizce.*2 günlük aşama/);
  assert.match(tr, /aria-current="step">2<\/li>/);
  assert.match(tr, /15\.10\.2026/);
  assert.equal((tr.match(/review-step reached/g) ?? []).length, 2);
});

test("review stages follow the saved stage even if the scheduled date is capped", () => {
  setLanguage("en");
  try {
    for (const [index, days] of [1, 2, 3, 7, 14, 30].entries()) {
      const markup = views.reviewProgress({
        ...word,
        directionReview: {
          en2tr: { ...word.directionReview.en2tr, reviewStage: index + 1 },
          tr2en: { ...word.directionReview.tr2en, reviewStage: 0 },
        },
      }, data.rules.reviewIntervals);
      assert.ok(markup.includes(days + "-day stage"));
      assert.ok(markup.includes('aria-current="step">' + days + "</li>"));
      assert.equal((markup.match(/review-step reached/g) ?? []).length, index + 1);
      assert.match(markup, /Next review <b>14\.10\.2026/);
      assert.match(markup, /Learning/);
      assert.doesNotMatch(markup, /Tekrar aşamaları|günlük|Sonraki|Kapat|İlk öğrenme/);
    }
    assert.match(views.guide(data), /At the 7-day stage, 1, 2, 3 and 7 are green/);
  } finally {
    setLanguage("tr");
  }
});

test("review stages handle new, manually marked and legacy words without inventing progress", () => {
  const legacy = { ...word, directionReview: undefined };
  const fresh = views.reviewProgress({ ...legacy, asked: 0, learned: true }, data.rules.reviewIntervals);
  assert.match(fresh, /henüz çalışmadın/);
  assert.doesNotMatch(fresh, /reached/);
  const imported = views.reviewProgress({ ...legacy, reviewStage: 5 }, data.rules.reviewIntervals);
  assert.match(imported, /Genel ilerleme/);
  assert.match(imported, /aria-current="step">14<\/li>/);
  assert.equal((imported.match(/review-track-head/g) ?? []).length, 1);
  assert.doesNotMatch(views.reviewProgress(word, data.rules.reviewIntervals), /reached|aria-current/);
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
  const overview = views.statsOverview(data);
  assert.match(overview, /Toplam cevap<\/span><strong>3<\/strong>/);
  const markup = views.statsTable(data.dailyStats, data.dailyStats[0]);
  assert.match(markup, /2 \/ 1<\/td><td>67%/);
  assert.match(markup, /data-action="day-words"/);
  assert.match(markup, /id="dayDialog"/);
  assert.match(markup, /miss/);
});

test("daily word shortcuts use the current record ID and keep historical results", () => {
  const day = {
    ...data.dailyStats[0],
    newWords: [{ ...data.dailyStats[0].newWords[0], learned: true }],
  };
  const library = {
    words: [{ ...word, en: "miss <out>", tr: "kaçırmak", learned: false }],
    wordEditingLocked: false,
  };
  const markup = views.statsTable([day], day, "words", 1, library);
  assert.match(markup, /data-action="edit" data-id="word-1" aria-label="Düzenle · miss &lt;out&gt;"/);
  assert.match(markup, /data-action="delete" data-id="word-1"/);
  assert.match(markup, /day-check/);
  assert.doesNotMatch(markup, /<out>|özlemek/);
  assert.equal(day.newWords[0].en, "miss");
  const archived = views.statsTable([day], day, "words", 1, {
    ...library,
    words: [{ ...word, id: "same-spelling-new-record" }],
  });
  assert.match(archived, /Listede yok/);
  assert.match(archived, /özlemek/);
  assert.doesNotMatch(archived, /data-action="(edit|delete)"/);
});

test("daily actions respect the editing lock and never target phrases or sentences", () => {
  const day = data.dailyStats[0];
  const library = { ...data, wordEditingLocked: true };
  setLanguage("en");
  try {
    const markup = views.statsTable([day], day, "words", 1, library);
    assert.match(markup, /data-action="edit"[^>]+aria-label="Edit · miss"[^>]+disabled/);
    assert.match(markup, /data-action="delete"[^>]+aria-label="Delete · miss"[^>]+disabled/);
    assert.match(markup, /Complete daily practice in both directions before editing words/);
    assert.match(views.guide(data), /Save or Cancel returns you to that day/);
    for (const kind of ["phrases", "sentences"]) {
      const other = views.statsTable([day], day, kind, 1, library);
      assert.doesNotMatch(other, /data-action="(edit|delete)"|day-lock|day-archived/);
      assert.match(other, /miss/);
    }
  } finally {
    setLanguage("tr");
  }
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
  assert.doesNotMatch(markup, /öğrenme puanı|NaN%/);
  assert.match(markup, /yönü bilinmeyen eski masaüstü cevapları/);
});

test("guide keeps the repeat schedule, new-word quota, and extra-work rules", () => {
  const markup = views.guide(data);
  assert.match(markup, /14 ve 30 güne/);
  const custom = views.guide({...data, rules:{reviewIntervals:[2,9], hardThreshold:3.7}});
  assert.match(custom, /2 ve 9 güne/);
  assert.match(custom, /zorluk skoru 3,7/);
  assert.doesNotMatch(custom, /\{threshold\}|\{reviewDays\}/);
  assert.match(markup, /%70/);
  assert.doesNotMatch(markup, /öğrenme puanı|SON 3 TAKVİM GÜNÜ/);
  assert.match(markup, /zorluk skoru 2,3 veya daha yüksek/);
  assert.match(markup, /toplam son 20 ilk deneme/);
  assert.match(markup, /genel başarıya katılır ama zorluk skorunu değiştirmez/);
  assert.match(markup, /Güne 5 yeni kelime hakkıyla başlarsın/);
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

test("started coverage counts distinct answered records in each vocabulary domain", () => {
  const coverageData = {
    ...data,
    words: [
      word,
      { ...word, id: "incorrect-first", asked: 1, correct: 0, incorrect: 1 },
      { ...word, id: "legacy", asked: 3, directionReview: undefined },
      { ...word, id: "unanswered", asked: 0, directionReview: undefined },
      {
        ...word,
        id: "marked-only",
        asked: 0,
        learned: true,
        nextReviewDate: "2026-11-20",
        directionReview: undefined,
      },
    ],
  };
  for (const kind of ["words", "phrases"]) {
    const markup = views.statsOverview(coverageData, kind);
    assert.match(markup, /<strong>3 \/ 5<\/strong>/);
    assert.match(markup, /style="width:60%"/);
    assert.match(
      markup,
      /Henüz çalışılmayan (kelimeler|kalıplar): <strong>2<\/strong>/,
    );
    assert.match(markup, /Çalışmaya başlanan (kelimeler|kalıplar)/);
    assert.match(markup, /bu sayı öğrenildiği anlamına gelmez/);
  }
  assert.doesNotMatch(
    views.statsOverview(coverageData, "sentences"),
    /study-coverage/,
  );
});

test("empty and fully started catalogs have finite coverage", () => {
  for (const kind of ["words", "phrases"]) {
    const empty = views.statsOverview({ ...data, words: [] }, kind);
    assert.match(empty, /<strong>0 \/ 0<\/strong>/);
    assert.match(empty, /style="width:0%"/);
    assert.doesNotMatch(empty, /NaN|Infinity/);
    const full = views.statsOverview(data, kind);
    assert.match(full, /<strong>1 \/ 1<\/strong>/);
    assert.match(full, /style="width:100%"/);
  }
});

test("coverage labels and guide are translated while the header keeps only two metrics", () => {
  setLanguage("en");
  try {
    for (const [kind, title] of [
      ["words", "Words"],
      ["phrases", "Phrases"],
    ]) {
      const markup = views.statsOverview(data, kind);
      assert.ok(markup.includes(`${title} started`));
      assert.ok(markup.includes(`${title} not yet started:`));
      assert.doesNotMatch(markup, /Çalışmaya|Henüz|öğrenildiği/);
      assert.match(markup, /started does not mean learned/);
    }
    const header = views.header(data);
    assert.equal((header.match(/class="chip"/g) ?? []).length, 2);
    assert.doesNotMatch(header, /3-day learning|3 günlük öğrenme/);
    assert.doesNotMatch(views.statsOverview(data), /3-day learning|NaN%/);
    assert.match(views.guide(data), /difficulty score of 2\.3 or higher/);
    assert.match(views.guide(data), /latest 20 first attempts across both directions/);
    assert.match(views.guide(data), /leave difficulty unchanged/);
    assert.match(views.guide(data), /5 new word slots/);
    assert.match(
      views.guide(data),
      /Word and phrase statistics show started \/ total items/,
    );
  } finally {
    setLanguage("tr");
  }
});

test("new word credit appears on the first unaided result only", () => {
  const result = { correct: true, word: { ...word, asked: 1, knownOnFirstAnswer: true } };
  const note = /bir yeni kelime hakkı daha kazandın/;
  assert.match(views.practice(practiceView({ result })), note);
  assert.doesNotMatch(views.practice(practiceView({ result, extra: true })), note);
  assert.doesNotMatch(views.practice(practiceView({ result: { ...result, word: { ...result.word, asked: 2 } } })), note);
});
