import * as api from "./api.ts";
import type { GrammarState } from "./types.ts";
import { html, translate, getLanguage, registerTranslations } from "./i18n.ts";
import { escape, percent } from "./ui.ts";

registerTranslations({
  "Gramer alıştırması": "Grammar practice",
  "İngilizce cümle": "English sentence",
  "İngilizce çevirini yaz…": "Write your English translation…",
  "Sonraki cümle": "Next sentence",
  "Alıştırmayı yeniden yükle": "Reload practice",
  "Kendi gramer turun": "Your grammar practice",
  "Çalıştığın kelimelerle Türkçeden İngilizceye cümle kur. Günlük sınır yok.":
    "Build English sentences from Turkish using studied words. No daily limit.",
  "Çalışmak istediğin zamanları seç": "Choose the tenses you want to practise",
  "Zaman adları İngilizce gösterilir. Soruda hangi zaman olduğu açıklanmaz.":
    "Tense names are shown in English. Individual questions do not reveal the tense.",
  "Tümünü seç": "Select all",
  "Seçimi temizle": "Clear selection",
  "Tur başına cümle sayısı": "Sentences per round",
  "Bir turda 1–20 cümle seçebilirsin. İstediğin kadar yeni tur başlatabilirsin.":
    "Choose 1–20 sentences per round. Start as many rounds as you like.",
  "Soru sayısı seçtiğin zamanlardan azsa rastgele bir alt küme sorulur; yeterli soru varsa her seçili zaman kullanılır.":
    "If there are fewer questions than selected tenses, a random subset is used; with enough questions, every selected tense is included.",
  "AI ile tur oluştur": "Create round with AI",
  "Cümleler hazırlanıyor…": "Preparing sentences…",
  "Son turuna dön": "Return to your last round",
  "Önce en az bir kelime çalış. Gramer cümleleri çalıştığın kelimelerden hazırlanır.":
    "Study at least one word first. Grammar sentences are based on your studied vocabulary.",
  "Gramer bilgileri yükleniyor…": "Loading grammar practice…",
  "Yeni tur ayarla": "Set up a new round",
  "Gramer turu tamamlandı.": "Grammar round complete.",
  "Kelime, kalıp ve cümle puanların ile tekrar planların değişmedi.":
    "Your word, phrase and sentence scores and review plans are unchanged.",
  Tamamlanan: "Answered",
  "Gramer kuralı": "Grammar rule",
  "Senin cevabın": "Your answer",
  "Doğru örnek": "Correct example",
  "AI ile kontrol et": "Check with AI",
  "Turun özetini gör": "View round summary",
  "Seçtiğin zaman adını düşünerek değil, Türkçe cümlenin anlamına göre çevir.":
    "Translate the meaning of the Turkish sentence; the target tense is hidden.",
  "AI hata yapabilir. Geçerli farklı bir çeviri de kabul edilebilir.":
    "AI can make mistakes. A valid alternative translation can also be accepted.",
  "En az bir zaman ve 1–20 arasında cümle sayısı seç.":
    "Choose at least one tense and 1–20 sentences.",
  "Geçerli ve farklı zamanlar seç.": "Choose valid, distinct tenses.",
  "Geçerli bir İngilizce cümle yaz.": "Enter a valid English sentence.",
  "Gramer alıştırması için AI API anahtarı ayarlanmamış.":
    "No AI API key is configured for grammar practice.",
  "AI gramer cümleleri oluşturamadı. Tekrar dene.":
    "AI could not create grammar sentences. Try again.",
  "AI gramer cevabını değerlendiremedi. Cevabın kaydedilmedi; tekrar dene.":
    "AI could not assess your grammar answer. Nothing was recorded; try again.",
  "Gramer sorusu değişti. Alıştırmayı yeniden aç.":
    "The grammar question changed. Reopen practice.",
  "Gramer işlemi tamamlanamadı. Tekrar dene.":
    "The grammar operation could not be completed. Try again.",
  "Alıştırma bulunamadı.": "Practice session not found.",
});

export class GrammarPractice {
  data: GrammarState | null = null;
  selected = ["present_simple", "present_continuous"];
  count = 5;
  given = "";
  busy = false;
  setup = true;
  error = "";
  private generation = 0;
  private startRequest: { key: string; id: string } | null = null;
  private answerRequest: { key: string; id: string } | null = null;
  private render: () => void;
  private onError: (error: unknown) => void;
  constructor(render: () => void, onError: (error: unknown) => void) {
    this.render = render;
    this.onError = onError;
  }
  reset() {
    this.generation++;
    this.data = null;
    this.selected = ["present_simple", "present_continuous"];
    this.count = 5;
    this.given = "";
    this.busy = false;
    this.setup = true;
    this.error = "";
    this.startRequest = null;
    this.answerRequest = null;
  }
  private async run(task: (generation: number) => Promise<void>) {
    if (this.busy) return;
    const generation = this.generation;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      await task(generation);
    } catch (error) {
      if (generation !== this.generation) return;
      this.error =
        error instanceof Error
          ? translate(error.message)
          : translate("Bir hata oluştu. Tekrar deneyebilirsin.");
      if (error instanceof api.AuthExpiredError) this.onError(error);
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.render();
      }
    }
  }
  async enter(force = false) {
    if (this.data && !force) return;
    await this.run(async (generation) => {
      const data = await api.grammarState();
      if (generation !== this.generation) return;
      const previous = this.data?.session;
      const sameQuestion =
        previous?.id === data.session?.id &&
        previous?.question?.id === data.session?.question?.id;
      this.data = data;
      this.setup = !data.session;
      if (!sameQuestion || data.session?.result)
        this.given = data.session?.result?.given ?? "";
    });
  }
  async start() {
    if (this.busy || !this.data) return;
    if (
      !this.selected.length ||
      !Number.isInteger(this.count) ||
      this.count < 1 ||
      this.count > this.data.maxCount
    ) {
      this.error = translate(
        "En az bir zaman ve 1–20 arasında cümle sayısı seç.",
      );
      this.render();
      return;
    }
    const key = JSON.stringify([this.selected.slice().sort(), this.count]);
    if (this.startRequest?.key !== key)
      this.startRequest = { key, id: crypto.randomUUID() };
    const input = {
      requestId: this.startRequest.id,
      tenses: this.selected.slice(),
      count: this.count,
    };
    await this.run(async (generation) => {
      const session = await api.grammarStart(input);
      if (generation !== this.generation || !this.data) return;
      this.data.session = session;
      this.given = session.result?.given ?? "";
      this.setup = false;
      this.startRequest = null;
      this.answerRequest = null;
    });
  }
  async submit() {
    const session = this.data?.session;
    if (this.busy || !session?.question || session.result || !this.given.trim())
      return;
    const key = JSON.stringify([
      session.id,
      session.question.id,
      this.given.trim(),
    ]);
    if (this.answerRequest?.key !== key)
      this.answerRequest = { key, id: crypto.randomUUID() };
    const input = {
      sessionId: session.id,
      questionId: session.question.id,
      requestId: this.answerRequest.id,
      given: this.given.trim(),
      language: getLanguage(),
    };
    await this.run(async (generation) => {
      const result = await api.grammarAnswer(input);
      if (generation === this.generation && this.data)
        this.data.session = result;
    });
  }
  async next() {
    const session = this.data?.session;
    if (this.busy || !session?.question || !session.result) return;
    await this.run(async (generation) => {
      const next = await api.grammarNext(session.id, session.question!.id);
      if (generation !== this.generation || !this.data) return;
      this.data.session = next;
      this.given = next.result?.given ?? "";
      this.answerRequest = null;
    });
  }
  async action(name: string) {
    if (this.busy) return;
    if (name === "grammar-retry") return this.enter(true);
    if (name === "grammar-next") return this.next();
    if (name === "grammar-setup") {
      this.setup = true;
      this.error = "";
      this.render();
    }
    if (name === "grammar-resume") {
      this.setup = false;
      this.error = "";
      this.render();
    }
    if (name === "grammar-all") {
      this.selected = this.data?.tenses.map((t) => t.id) ?? [];
      this.render();
    }
    if (name === "grammar-clear") {
      this.selected = [];
      this.render();
    }
  }
  bind(root: HTMLElement) {
    root
      .querySelector<HTMLFormElement>("#grammarSetup")
      ?.addEventListener("submit", (event) => {
        event.preventDefault();
        void this.start();
      });
    root
      .querySelectorAll<HTMLInputElement>("[name=grammarTense]")
      .forEach((input) =>
        input.addEventListener("change", () => {
          this.selected = [
            ...root.querySelectorAll<HTMLInputElement>(
              "[name=grammarTense]:checked",
            ),
          ].map((item) => item.value);
        }),
      );
    root
      .querySelector<HTMLInputElement>("#grammarCount")
      ?.addEventListener("input", (event) => {
        this.count = Number((event.target as HTMLInputElement).value);
      });
    root
      .querySelector<HTMLFormElement>("#grammarAnswerForm")
      ?.addEventListener("submit", (event) => {
        event.preventDefault();
        void this.submit();
      });
    const answer = root.querySelector<HTMLTextAreaElement>("#grammarAnswer");
    answer?.addEventListener("input", () => {
      this.given = answer.value;
    });
    answer?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (this.data?.session?.result) void this.next();
        else void this.submit();
      }
    });
    if (!this.busy && !this.setup && !this.data?.session?.result)
      answer?.focus();
  }
}
const button = (action: string, label: string, busy = false) =>
  html`<button type="button" class="neutral-button" data-action="${action}" ${busy ? "disabled" : ""}>${translate(label)}</button>`;
export function grammarPractice(view: GrammarPractice) {
  const data = view.data;
  const notice = view.error
    ? html`<div class="notice" role="alert">${escape(view.error)} ${button("grammar-retry", "Alıştırmayı yeniden yükle", view.busy)}</div>`
    : "";
  const header = html`<header class="page-intro"><h1 class="page-heading">Kendi gramer turun</h1><p class="page-subtitle">Çalıştığın kelimelerle Türkçeden İngilizceye cümle kur. Günlük sınır yok.</p></header>`;
  if (!data)
    return html`${header}${notice}<section class="content-card" aria-busy="${view.busy}"><p>Gramer bilgileri yükleniyor…</p>${!view.busy ? button("grammar-retry", "Yeniden dene") : ""}</section>`;
  const session = data.session;
  if (view.setup || !session)
    return html`${header}${notice}<form id="grammarSetup" class="content-card grammar-setup" aria-busy="${view.busy}"><fieldset ${view.busy ? "disabled" : ""}><legend>Çalışmak istediğin zamanları seç</legend><p>Zaman adları İngilizce gösterilir. Soruda hangi zaman olduğu açıklanmaz.</p><div class="answer-actions">${button("grammar-all", "Tümünü seç", view.busy)}${button("grammar-clear", "Seçimi temizle", view.busy)}</div><div class="grammar-tense-grid">${data.tenses.map((tense) => html`<label class="grammar-tense-option"><input type="checkbox" name="grammarTense" value="${escape(tense.id)}" ${view.selected.includes(tense.id) ? "checked" : ""}><span>${escape(tense.name)}</span></label>`).join("")}</div><label class="field" for="grammarCount">Tur başına cümle sayısı<input id="grammarCount" type="number" min="1" max="${data.maxCount}" step="1" required value="${view.count}"></label><p>Bir turda 1–20 cümle seçebilirsin. İstediğin kadar yeni tur başlatabilirsin.</p><p class="field-hint">Soru sayısı seçtiğin zamanlardan azsa rastgele bir alt küme sorulur; yeterli soru varsa her seçili zaman kullanılır.</p>${!data.eligibleWords ? html`<p role="status">Önce en az bir kelime çalış. Gramer cümleleri çalıştığın kelimelerden hazırlanır.</p>` : ""}<div class="answer-actions"><button class="primary-button" ${view.busy || !data.eligibleWords ? "disabled" : ""}>${translate(view.busy ? "Cümleler hazırlanıyor…" : "AI ile tur oluştur")}</button>${session ? button("grammar-resume", "Son turuna dön", view.busy) : ""}</div></fieldset></form>`;
  const summary = html`<div class="grammar-metrics"><span>Tamamlanan<strong>${session.answered} / ${session.total}</strong></span><span>Doğru<strong>${session.correct}</strong></span><span>Yanlış<strong>${session.incorrect}</strong></span><span>Başarı<strong>${percent(session.correct, session.answered)}</strong></span></div>`;
  if (session.completed)
    return html`${header}${notice}<section class="completion-card"><h2 class="page-heading">Gramer turu tamamlandı.</h2>${summary}<p>Kelime, kalıp ve cümle puanların ile tekrar planların değişmedi.</p>${button("grammar-setup", "Yeni tur ayarla")}</section>`;
  const result = session.result;
  return html`${header}${notice}${summary}<section class="practice-card grammar-card" aria-busy="${view.busy}"><p class="practice-direction">Türkçe → İngilizce · ${session.position} / ${session.total}</p><p class="sentence-prompt">${escape(session.question?.tr)}</p><p class="field-hint">Seçtiğin zaman adını düşünerek değil, Türkçe cümlenin anlamına göre çevir.</p><form id="grammarAnswerForm"><label class="answer-label" for="grammarAnswer">İngilizce cümle</label><textarea id="grammarAnswer" class="answer-input" rows="3" required maxlength="2000" placeholder="${translate("İngilizce çevirini yaz…")}" ${view.busy || result ? "readonly" : ""}>${escape(view.given)}</textarea>${!result ? html`<div class="answer-actions"><button class="primary-button" ${view.busy ? "disabled" : ""}>${translate(view.busy ? "Kontrol ediliyor…" : "AI ile kontrol et")}</button></div>` : ""}</form>${result ? html`<div class="feedback ${result.correct ? "good" : "bad"}" role="status">${translate(result.correct ? "✓ Doğru!" : "✕ Yanlış. Doğrusu:")}</div><aside class="grammar-explanation"><h3>Doğru örnek</h3><p>${escape(result.expected)}</p>${!result.correct ? html`<h3>Senin cevabın</h3><p>${escape(result.given)}</p><h3>Gramer kuralı</h3><p><strong>${escape(result.tense)}</strong></p><p class="grammar-formula">${escape(result.formula)}</p><p>${escape(result.rule)}</p>` : ""}<p>${escape(result.explanation)}</p></aside><div class="answer-actions">${button("grammar-next", session.position === session.total ? "Turun özetini gör" : "Sonraki cümle", view.busy)}</div>` : ""}<p class="field-hint">AI hata yapabilir. Geçerli farklı bir çeviri de kabul edilebilir.</p></section><div class="practice-footer">${button("grammar-setup", "Yeni tur ayarla", view.busy)}</div>`;
}
