import { practiceIntro } from "./practice-intro.ts";
import * as api from "./api.ts";
import type {
  AppState,
  Question,
  SentenceCandidate,
  SentenceResult,
  AnswerResult,
} from "./types";
import { applyAnswerUpdate } from "./answer-state.ts";
import { html, translate, getLanguage, registerTranslations } from "./i18n.ts";
import { escape, percent, speak } from "./ui.ts";
import { paginate } from "./pagination.ts";

registerTranslations({
  "Cümle alıştırması": "Sentence practice",
  Cümleler: "Sentences",
  "Cümle çalışman": "Your sentence practice",
  "İstediğin zaman Türkçeden İngilizceye çalış. Kelime ve kalıp planların etkilenmez.":
    "Practise Turkish to English whenever you want. Word and phrase plans are unaffected.",
  "Cümleler yükleniyor…": "Loading sentences…",
  "Hazır cümle": "Ready sentences",
  "Yeni cümle": "New sentences",
  "Cümle hazırlığı": "Prepare sentences",
  "Cümle çalışmasına başla": "Start sentence practice",
  "Günlük cümle planın tamamlandı.": "Your daily sentence plan is complete.",
  "Bugün için tekrarların ve en fazla 5 yeni cümle tamamlandı. Yarın devam edebilirsin.":
    "Today's reviews and allowance of up to 5 new sentences are complete. Continue tomorrow.",
  "Henüz hazır cümlen yok. Aşağıdan bir çeviri hazırlayıp onayla.":
    "No sentences are ready yet. Prepare and approve a translation below.",
  "Çalıştığın ve İngilizce örnek cümlesi bulunan kelimeler burada görünür.":
    "Words you have studied that have an English example sentence appear here.",
  "Kaynak kelime": "Source word",
  "Türkçe cümle": "Turkish sentence",
  "İngilizce cümle": "English sentence",
  "Çeviriyi onayla ve kaydet": "Approve and save translation",
  "AI ile Türkçeye çevir": "Translate to Turkish with AI",
  "Onaylı çeviri": "Approved translation",
  "Çeviriyi kontrol edip onayla. Metin değişirse cümlenin tekrar geçmişi yeniden başlar.":
    "Review and approve the translation. Changing the text restarts this sentence's review progress.",
  "Çeviri hazırlandı. Kontrol edip kaydet.":
    "Translation prepared. Review and save it.",
  "Cümle kaydedildi.": "Sentence saved.",
  "Bu cevap kayıtlı örnekle eşleşmedi; henüz yanlış sayılmadı.":
    "This answer did not match a saved example; it has not been marked incorrect.",
  "AI ile değerlendir": "Evaluate with AI",
  "Yanlış olarak kaydet": "Record as incorrect",
  "İngilizce çevirini yaz…": "Write your English translation…",
  "Cevabı göster": "Show answer",
  "Cevap gösterildi; doğru cevap destekli sayılacak.":
    "Answer revealed; a correct answer will count as supported.",
  "Sonraki cümle": "Next sentence",
  "Kayıtlı örnek": "Reference translation",
  "Cümlelerini hazırla": "Prepare your sentences",
  "Alıştırmaya dön": "Return to practice",
  "AI değerlendirmesi hata verirse cevap kaydedilmez; yeniden deneyebilir veya cevabını değiştirebilirsin.":
    "If AI evaluation fails, no answer is recorded; retry or edit your answer.",
  "Önce en az bir kelime çalış ve İngilizce örnek cümle ekle.":
    "First study at least one word and add an English example sentence.",
  "Cümle alıştırması bağımsızdır. Günde 5 yeni cümle ve zamanı gelen tekrarlar vardır. Türkçe cümleyi İngilizceye çevirirsin. Yalnızca daha önce çalıştığın kelimelerin onaylı çevirileri seçilir. Tekrar aralıkları 1, 2, 3, 7, 14 ve 30 gündür; yanlışlar aynı oturumda yeniden gelir. İngilizce cevabı açmak destekli deneme sayılır. Kayıtlı örnek ve onaylı alternatifler hızlı kontrol edilir. Eşleşmeyen cevap henüz yanlış sayılmaz; AI ile değerlendirebilir veya yanlış olarak kaydedebilirsin. AI hatası kayıt oluşturmaz. Yeni cümle geldiğinde ve doğru cevabın kaydedildiğinde kayıtlı İngilizce örnek otomatik okunur. Dinle düğmesiyle tekrar oynatabilirsin. Cümle metni değişirse o cümlenin ilerlemesi sıfırlanır; kelime ve kalıp geçmişi etkilenmez.":
    "Sentence practice is independent and optional. Each day has 5 new sentences and due reviews. Translate Turkish sentences into English. Only approved translations of previously studied words are selected. Review intervals are 1, 2, 3, 7, 14 and 30 days; incorrect answers return in the same session. Revealing the English answer counts as support. Saved examples and accepted alternatives are checked immediately. Unmatched answers are not yet incorrect; use AI evaluation or record them as incorrect. AI errors create no answer record. The saved English example is read automatically when a new sentence arrives and after a correct answer is saved. Use Listen to sentence to replay it. Editing a sentence restarts its progress without changing word or phrase history.",
  "15. Cümle alıştırması": "15. Sentence practice",
});

export class SentencePractice {
  data: AppState | null = null;
  candidates: SentenceCandidate[] = [];
  question: Question | null = null;
  result: SentenceResult | null = null;
  given = "";
  hint = "";
  audio = "";
  busy = false;
  ready = false;
  managing = false;
  selected = "";
  draft = "";
  page = 1;
  error = "";
  notice = "";
  private request: { key: string; id: string } | null = null;
  private generation = 0;
  private render: () => void;
  private onError: (error: unknown) => void;
  private onSourceSaved: (id: string, en: string, tr: string) => void;
  constructor(
    render: () => void,
    onError: (error: unknown) => void,
    onSourceSaved: (id: string, en: string, tr: string) => void = () => {},
  ) {
    this.render = render;
    this.onError = onError;
    this.onSourceSaved = onSourceSaved;
  }
  reset() {
    this.generation++;
    this.data = null;
    this.candidates = [];
    this.question = null;
    this.result = null;
    this.given = "";
    this.hint = "";
    this.audio = "";
    this.busy = false;
    this.ready = false;
    this.managing = false;
    this.selected = "";
    this.draft = "";
    this.page = 1;
    this.error = "";
    this.notice = "";
    this.request = null;
  }
  private async run(task: () => Promise<void>) {
    if (this.busy) return;
    const generation = this.generation;
    this.busy = true;
    this.error = "";
    this.notice = "";
    this.render();
    try {
      await task();
    } catch (error) {
      if (generation === this.generation) {
        this.notice = "";
        this.error =
          error instanceof Error
            ? translate(error.message)
            : translate("Bir hata oluştu. Tekrar deneyebilirsin.");
        if (error instanceof api.AuthExpiredError) this.onError(error);
      }
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.render();
      }
    }
  }
  async load() {
    const generation = this.generation;
    const result = await api.sentenceState();
    if (generation !== this.generation) return;
    this.data = result.data;
    this.candidates = result.candidates;
    if (!this.candidates.some((c) => c.wordId === this.selected))
      this.choose(
        this.candidates.find((c) => !c.approved)?.wordId ??
          this.candidates[0]?.wordId ??
          "",
      );
  }
  async enter() {
    if (!this.data) await this.run(() => this.load());
  }
  choose(id: string) {
    const index = this.candidates.findIndex((c) => c.wordId === id);
    if (index >= 0) this.page = Math.floor(index / 20) + 1;
    this.selected = id;
    this.draft = this.candidates.find((c) => c.wordId === id)?.tr ?? "";
  }
  async next() {
    await this.run(async () => {
      const generation = this.generation;
      const result = await api.sentenceNext();
      if (generation !== this.generation) return;
      this.question = result.question;
      this.hint = result.hint;
      this.audio = result.question
        ? (result.audio ??
          this.data?.words.find((word) => word.id === result.question!.word.id)
            ?.en ??
          "")
        : "";
      if (this.audio) speak(this.audio);
      this.result = null;
      this.given = "";
      this.request = null;
      this.ready = true;
      this.managing = false;
      if (this.data) this.data.study = result.study;
    });
  }
  async submit(evaluate = false, finish = false) {
    if (this.busy || !this.question || !this.given.trim()) return;
    if (this.result && !this.result.pending) {
      await this.next();
      return;
    }
    const key = this.question.word.id + "|" + this.given.trim();
    if (this.request?.key !== key)
      this.request = { key, id: crypto.randomUUID() };
    const input = {
      wordId: this.question.word.id,
      turn: this.question.turn,
      requestId: this.request.id,
      given: this.given.trim(),
      evaluate,
      finish,
      language: getLanguage(),
    };
    await this.run(async () => {
      const generation = this.generation;
      const result = await api.sentenceAnswer(input, () => {
        if (generation !== this.generation) return;
        this.notice = translate(
          "Bağlantı kesildi. Cevabın güvenli biçimde yeniden gönderiliyor…",
        );
        this.render();
      });
      if (generation !== this.generation) return;
      this.notice = "";
      this.result = result;
      if (
        !result.pending &&
        this.data &&
        result.word &&
        result.daily &&
        result.update
      )
        applyAnswerUpdate(this.data, result as AnswerResult);
      if (!result.pending && result.correct && result.expected)
        speak(result.expected);
    });
  }
  async action(name: string) {
    if (this.busy) return;
    if (name === "sentence-start" || name === "sentence-next") {
      await this.next();
      return;
    }
    if (name === "sentence-retry") {
      await this.run(() => this.load());
      return;
    }
    if (name === "sentence-manage") {
      this.managing = !this.managing;
      this.render();
      return;
    }
    if (name === "sentence-evaluate") {
      await this.submit(true);
      return;
    }
    if (name === "sentence-incorrect") {
      await this.submit(false, true);
      return;
    }
    if (name === "sentence-speak") {
      speak(this.result?.expected ?? (this.audio || this.hint));
      return;
    }
    if (name === "sentence-previous" || name === "sentence-forward") {
      this.page += name === "sentence-previous" ? -1 : 1;
      const page = paginate(this.candidates, this.page);
      this.choose(page.items[0]?.wordId ?? "");
      this.render();
      return;
    }
    if (name === "sentence-hint" && this.question) {
      const { turn, word: { id } } = this.question;
      await this.run(async () => {
        const generation = this.generation;
        const result = await api.sentenceHint(id, turn);
        if (generation === this.generation) this.hint = result.hint;
      });
      return;
    }
    if (name === "sentence-prepare") {
      const id = this.selected;
      await this.run(async () => {
        const generation = this.generation;
        const result = await api.sentencePrepare(id);
        if (generation !== this.generation) return;
        await this.load();
        if (generation !== this.generation) return;
        this.choose(id);
        this.draft = result.tr;
        this.notice = translate("Çeviri hazırlandı. Kontrol edip kaydet.");
      });
      return;
    }
    if (name === "sentence-save") {
      const candidate = this.candidates.find((c) => c.wordId === this.selected);
      if (!candidate || !this.draft.trim()) return;
      const tr = this.draft;
      await this.run(async () => {
        const generation = this.generation;
        await api.sentenceSave(candidate.wordId, candidate.en, tr);
        if (generation !== this.generation) return;
        this.onSourceSaved(candidate.wordId, candidate.en, tr.trim());
        await this.load();
        if (generation !== this.generation) return;
        this.choose(candidate.wordId);
        this.notice = translate("Cümle kaydedildi.");
      });
    }
  }
  bind(root: HTMLElement) {
    if (!this.busy && !this.managing)
      root.querySelector<HTMLTextAreaElement>("#sentenceAnswer")?.focus();
    root
      .querySelector<HTMLFormElement>("#sentenceAnswerForm")
      ?.addEventListener("submit", (e) => {
        e.preventDefault();
        void this.submit();
      });
    root
      .querySelector<HTMLTextAreaElement>("#sentenceAnswer")
      ?.addEventListener("input", (e) => {
        this.given = (e.target as HTMLTextAreaElement).value;
      });
    root
      .querySelector<HTMLTextAreaElement>("#sentenceAnswer")
      ?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          void this.submit();
        }
      });
    root
      .querySelector<HTMLSelectElement>("#sentenceSource")
      ?.addEventListener("change", (e) => {
        this.choose((e.target as HTMLSelectElement).value);
        this.render();
      });
    root
      .querySelector<HTMLTextAreaElement>("#sentenceTranslation")
      ?.addEventListener("input", (e) => {
        this.draft = (e.target as HTMLTextAreaElement).value;
      });
  }
}
const button = (action: string, label: string, disabled = false) =>
  html`<button type="button" class="neutral-button" data-action="${action}" ${disabled ? "disabled" : ""}>${translate(label)}</button>`;
export function sentencePractice(view: SentencePractice): string {
  const intro = practiceIntro("CÜMLE ALIŞTIRMASI", "Cümle çalışman", "İstediğin zaman Türkçeden İngilizceye çalış. Kelime ve kalıp planların etkilenmez.", button("sentence-manage", view.managing ? "Alıştırmaya dön" : "Cümle hazırlığı", view.busy));
  const alerts = html`${view.error ? html`<p class="notice error" role="alert">${escape(view.error)}</p>` : ""}${view.notice ? html`<p class="notice" role="status">${escape(view.notice)}</p>` : ""}`;
  if (!view.data)
    return (
      intro +
      alerts +
      html`<section class="content-card" role="status"><p>Cümleler yükleniyor…</p>${button("sentence-retry", "Yeniden dene", view.busy)}</section>`
    );
  const summary = html`<section class="stat-summary"><article class="summary-tile"><span>Hazır cümle</span><strong>${view.data.words.length}</strong></article><article class="summary-tile"><span>Başarı</span><strong>${percent(
    view.data.words.reduce((s, w) => s + w.correct, 0),
    view.data.words.reduce((s, w) => s + w.asked, 0),
  )}</strong></article><article class="summary-tile"><span>Yeni cümle</span><strong>${view.data.study.introduced} / ${view.data.study.newLimit}</strong></article><article class="summary-tile"><span>Son 3 gün öğrenme</span><strong>${Math.round(view.data.study.rate * 100)}%</strong></article></section>`;
  if (view.managing || !view.data.words.length) {
    const page = paginate(view.candidates, view.page);
    view.page = page.page;
    const chosen = view.candidates.find((c) => c.wordId === view.selected);
    const manager = html`<section class="content-card sentence-manager"><h2>Cümlelerini hazırla</h2><p>Çalıştığın ve İngilizce örnek cümlesi bulunan kelimeler burada görünür.</p>${!view.candidates.length ? html`<p>Önce en az bir kelime çalış ve İngilizce örnek cümle ekle.</p>` : html`<label for="sentenceSource">Kaynak kelime</label><select id="sentenceSource" class="filter-button" ${view.busy ? "disabled" : ""}><option value="">—</option>${page.items.map((c) => html`<option value="${escape(c.wordId)}" ${view.selected === c.wordId ? "selected" : ""}>${escape(c.word)}${c.approved ? " ✓" : ""}</option>`).join("")}</select><div class="page-controls">${button("sentence-previous", "Önceki", view.busy || page.page === 1)}<span>${page.page} / ${page.pages}</span>${button("sentence-forward", "Sonraki", view.busy || page.page === page.pages)}</div>${chosen ? html`<label>İngilizce cümle<textarea readonly>${escape(chosen.en)}</textarea></label><label for="sentenceTranslation">Türkçe cümle</label><textarea id="sentenceTranslation" rows="3" maxlength="2000" ${view.busy ? "readonly" : ""}>${escape(view.draft)}</textarea>${chosen.approved ? html`<p>Onaylı çeviri</p>` : ""}<p>Çeviriyi kontrol edip onayla. Metin değişirse cümlenin tekrar geçmişi yeniden başlar.</p><div class="answer-actions">${button("sentence-prepare", "AI ile Türkçeye çevir", view.busy || chosen.approved)}${button("sentence-save", "Çeviriyi onayla ve kaydet", view.busy)}</div>` : ""}`}</section>`;
    return intro + summary + alerts + manager;
  }
  if (!view.ready)
    return (
      intro +
      summary +
      alerts +
      html`<section class="completion-card">${button("sentence-start", "Cümle çalışmasına başla", view.busy)}</section>`
    );
  if (!view.question)
    return (
      intro +
      summary +
      alerts +
      html`<section class="completion-card"><h2>Günlük cümle planın tamamlandı.</h2><p>Bugün için tekrarların ve en fazla 5 yeni cümle tamamlandı. Yarın devam edebilirsin.</p>${button("sentence-next", "Yeniden dene", view.busy)}</section>`
    );
  const result = view.result;
  const complete = Boolean(result && !result.pending);
  return (
    intro +
    summary +
    alerts +
    html`<section class="practice-card sentence-practice" aria-busy="${view.busy}"><p class="practice-direction">Türkçe → İngilizce</p><div class="sentence-prompt">${escape(view.question.word.tr)}</div><form id="sentenceAnswerForm"><label class="answer-label" for="sentenceAnswer">İngilizce cümle</label><textarea id="sentenceAnswer" class="answer-input" rows="3" maxlength="2000" placeholder="${translate("İngilizce çevirini yaz…")}" ${view.busy || complete ? "readonly" : ""}>${escape(view.given)}</textarea><div class="answer-actions"><button class="primary-button" ${view.busy ? "disabled" : ""}>${translate(view.busy ? "Kontrol ediliyor…" : complete ? "Sonraki cümle" : "Kontrol et")}</button>${button("sentence-speak", "🔊 Cümleyi dinle", view.busy)}${!complete ? button("sentence-hint", "Cevabı göster", view.busy) : ""}</div></form>${result?.pending ? html`<aside class="sentence-pending"><p>Bu cevap kayıtlı örnekle eşleşmedi; henüz yanlış sayılmadı.</p><div class="answer-actions">${button("sentence-evaluate", "AI ile değerlendir", view.busy)}${button("sentence-incorrect", "Yanlış olarak kaydet", view.busy)}</div><small>AI değerlendirmesi hata verirse cevap kaydedilmez; yeniden deneyebilir veya cevabını değiştirebilirsin.</small></aside>` : ""}${complete ? html`<div class="feedback ${result?.correct ? "good" : "bad"}">${translate(result?.correct ? "✓ Doğru!" : "✕ Yanlış. Doğrusu:")}</div><aside class="sentence"><strong>Kayıtlı örnek</strong><p>${escape(result?.expected)}</p>${result?.feedback ? html`<p>${escape(result.feedback)}</p>` : ""}</aside>` : view.hint ? html`<aside class="sentence"><p>${escape(view.hint)}</p><small>Cevap gösterildi; doğru cevap destekli sayılacak.</small></aside>` : ""}</section>`
  );
}
