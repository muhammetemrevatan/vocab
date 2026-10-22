import type { AnswerResult, AppState, Question, StatisticsKind } from "./types";
import { html, translate, registerTranslations, locale } from "./i18n.ts";
import { escape, percent } from "./ui.ts";

registerTranslations({
  "KALIP ALIŞTIRMASI": "PHRASE PRACTICE",
  "Günlük kalıp çalışman": "Your daily phrase practice",
  "Kelimelerden bağımsız günlük planın, iki yönün ve istatistiklerin.":
    "Your own daily plan, translation directions and statistics, separate from words.",
  "Kalıplar hazırlanıyor…": "Preparing your phrases…",
  "Günlük kalıp çalışması tamamlandı.": "Today's phrase practice is complete.",
  "Kalıp tekrarların ve yeni kalıp limitin bugün için tamamlandı. Yarın kaldığın yerden devam edebilirsin.":
    "Your phrase reviews and new-phrase allowance are complete for today. Continue tomorrow.",
  "Kelime alıştırmasına dön": "Back to word practice",
  "Toplam kalıp": "Total phrases",
  "Yeni kalıplar": "New phrases",
  "3 günlük kalıp puanı": "3-day phrase score",
  "Kalıp yönü": "Phrase direction",
  "Sonraki kalıp": "Next phrase",
  "Türkçe anlamını yaz…": "Type the Turkish meaning…",
  "İngilizce kalıbı yaz…": "Type the English phrase…",
  "Kalıbı dinle": "Listen to the phrase",
  "İpucu gösterildi. Doğru cevabın bu yöndeki ilk kalıcılık denemesinde yarım puan sayılır.":
    "Hint shown. A correct first retention attempt in this direction earns half a point.",
  "Kalıp cevapların kelime puanını, kelime istatistiklerini veya kelime tekrar planını değiştirmez.":
    "Phrase answers do not change your word score, word statistics or word review schedule.",
  "İstatistik türü": "Statistics for",
  Kelimeler: "Words",
  Kalıplar: "Phrases",
  "Kalıp istatistikleri hazırlanıyor…": "Preparing phrase statistics…",
});

export type PhraseViewState = {
  data: AppState | null;
  question: Question | null;
  result: AnswerResult | null;
  direction: string;
  given: string;
  hint: boolean;
  busy: boolean;
  ready?: boolean;
};

export function phrasePractice(view: PhraseViewState): string {
  const intro = html`<header class="page-intro"><div><p class="eyebrow">KALIP ALIŞTIRMASI</p><h1 class="page-heading">Günlük kalıp çalışman</h1><p class="page-subtitle">Kelimelerden bağımsız günlük planın, iki yönün ve istatistiklerin.</p></div></header>`;
  if (!view.data || (!view.question && !view.ready))
    return (
      intro +
      html`<section class="content-card" role="status"><p>Kalıplar hazırlanıyor…</p>${!view.busy ? html`<button type="button" class="neutral-button" data-action="phrase-retry">Yeniden dene</button>` : ""}</section>`
    );
  const { words, study } = view.data;
  const summary = html`<section class="stat-summary phrase-summary"><article class="summary-tile"><span>Toplam kalıp</span><strong>${words.length.toLocaleString(locale())}</strong></article><article class="summary-tile"><span>Başarı</span><strong>${percent(
    words.reduce((sum, word) => sum + word.correct, 0),
    words.reduce((sum, word) => sum + word.asked, 0),
  )}</strong></article><article class="summary-tile"><span>Yeni kalıplar</span><strong>${study.introduced} / ${study.newLimit}</strong></article><article class="summary-tile"><span>3 günlük kalıp puanı</span><strong>${Math.round(study.rate * 100)}%</strong></article></section>`;
  const toolbar = html`<div class="work-toolbar"><span class="direction-toggle">EN ⇄ TR</span><select id="phraseDirection" class="filter-button" aria-label="Kalıp yönü" ${view.busy ? "disabled" : ""}><option value="mixed" ${view.direction === "mixed" ? "selected" : ""}>Karışık</option><option value="en2tr" ${view.direction === "en2tr" ? "selected" : ""}>İngilizce → Türkçe</option><option value="tr2en" ${view.direction === "tr2en" ? "selected" : ""}>Türkçe → İngilizce</option></select></div>`;
  if (!view.question)
    return (
      intro +
      summary +
      toolbar +
      html`<section class="completion-card"><h2>Günlük kalıp çalışması tamamlandı.</h2><p>Kalıp tekrarların ve yeni kalıp limitin bugün için tamamlandı. Yarın kaldığın yerden devam edebilirsin.</p><button type="button" class="neutral-button" data-tab="practice">Kelime alıştırmasına dön</button></section>`
    );
  const { question, result } = view;
  const english = question.direction === "en2tr";
  const prompt = english ? question.word.en : question.word.tr;
  const feedback = result
    ? html`<div class="feedback ${result.correct ? "good" : "bad"}">${result.correct ? translate("✓ Doğru!") : translate("✕ Yanlış. Doğrusu:") + " " + escape(result.expected)}</div>`
    : "";
  const hint =
    view.hint && !result
      ? html`<aside class="sentence phrase-hint"><p>${escape(english ? question.word.tr : question.word.en)}</p><small>İpucu gösterildi. Doğru cevabın bu yöndeki ilk kalıcılık denemesinde yarım puan sayılır.</small></aside>`
      : "";
  return (
    intro +
    summary +
    toolbar +
    html`<section class="practice-card phrase-card" aria-busy="${view.busy}"><p class="practice-direction">${translate(english ? "İngilizce → Türkçe" : "Türkçe → İngilizce")}</p><div class="word-display phrase-prompt">${escape(prompt)}</div>${english || result ? html`<button type="button" class="neutral-button" data-action="phrase-speak">🔊 Kalıbı dinle</button>` : ""}<form id="phraseAnswerForm"><label class="answer-label" for="phraseAnswer">${translate(english ? "Türkçe karşılığı" : "İngilizce karşılığı")}</label><input id="phraseAnswer" class="answer-input" autocomplete="off" value="${escape(view.given)}" placeholder="${translate(english ? "Türkçe anlamını yaz…" : "İngilizce kalıbı yaz…")}" ${view.busy || result ? "readonly" : ""}><div class="answer-actions"><button type="submit" class="primary-button" ${view.busy ? "disabled" : ""}>${translate(view.busy ? "Kontrol ediliyor…" : result ? "Sonraki kalıp" : "Kontrol et")}</button>${!result ? html`<button type="button" class="neutral-button" data-action="phrase-hint" ${view.busy ? "disabled" : ""}>${translate(view.hint ? "İpucu açık" : "İpucu göster")}</button>` : ""}</div></form>${feedback}${hint}</section><p class="practice-note">Kalıp cevapların kelime puanını, kelime istatistiklerini veya kelime tekrar planını değiştirmez.</p>`
  );
}

export function statisticsSource(kind: StatisticsKind): string {
  return html`<div class="stats-toolbar"><label for="statisticsSource">İstatistik türü</label><select id="statisticsSource" class="filter-button"><option value="words" ${kind === "words" ? "selected" : ""}>Kelimeler</option><option value="phrases" ${kind === "phrases" ? "selected" : ""}>Kalıplar</option><option value="sentences" ${kind === "sentences" ? "selected" : ""}>Cümleler</option></select></div>`;
}
