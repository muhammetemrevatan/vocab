import { AccountPanel, Registration } from "./accounts";
import {
  bindPasswordRecovery,
  bindPasswordSettings,
  passwordRecoveryForm,
  passwordSettings,
} from "./passwords";
import { loadWordImages } from "./image-loader";
import { GrammarPractice, grammarPractice } from "./grammar";
import { SentencePractice, sentencePractice } from "./sentences";
import { applyAnswerUpdate } from "./answer-state";
import { bindVoice, canRecordVoice } from "./voice";
import { closeVoiceContext } from "./mic-cue";
import "./style.css";
import * as api from "./api";
import type { AnswerInput, AppState, Tab, Word, StatisticsKind } from "./types";
import { escape, speak } from "./ui";
import * as views from "./views";
import { matchingWords, paginate, toggleWordFilter } from "./pagination";
import { html, translate, getLanguage, setLanguage } from "./i18n";
import {
  phrasePractice,
  statisticsSource,
  type PhraseViewState,
} from "./phrase-views";
const root = document.querySelector<HTMLDivElement>("#app")!;
const freshPhraseView = (): PhraseViewState => ({
  data: null,
  question: null,
  result: null,
  direction: "mixed",
  given: "",
  hint: false,
  busy: false,
});
const sentences = new SentencePractice(
  () => {
    if (
      view?.tab === "sentences" ||
      (view?.tab === "stats" && statisticsKind === "sentences")
    )
      render();
  },
  handleError,
  (id, en, tr) => {
    const word = view?.data.words.find((w) => w.id === id);
    if (word?.sentence === en) word.sentenceTr = tr;
  },
);
const grammar = new GrammarPractice(() => {
  if (view?.tab === "grammar") render();
}, handleError);
let phrases = freshPhraseView();
let phraseStarted = false;
let statisticsKind: StatisticsKind = "words";
let wordPage = 1;
let statisticsPages = { words: 1, phrases: 1, sentences: 1 };
let phraseRequest: {
  input: Parameters<typeof api.phraseAnswer>[0];
  key: string;
} | null = null;
let practicePool: Word[] = [];
let view: views.ViewState | null = null;
const accounts = new AccountPanel(() => {
  if (view?.tab === "admin" && api.currentUser()?.role !== "admin")
    view.tab = "profile";
  render();
}, handleError);
let registering = false;
let recoveringPassword = false;
let registration = new Registration();
let message = "";
let loading = false;
let extraQueue: Word[] = [];
let answerRequest: {
  input: AnswerInput;
  key: string;
} | null = null;
let formReturn: Tab = "words";
let hintEditWordId: string | null = null;
let renderGeneration = 0;
let darkMode = false;
try {
  darkMode = localStorage.getItem("vocab-theme") === "dark";
  setLanguage(localStorage.getItem("vocab-language") === "tr" ? "tr" : "en");
} catch {}
function initial(data: AppState): views.ViewState {
  return {
    data,
    tab: "practice",
    speakingMode: data.speechEnabled && canRecordVoice() ? "off" : undefined,
    direction: "mixed",
    question: null,
    result: null,
    hint: false,
    context: null,
    contextIndex: 0,
    contextError: "",
    extra: false,
    extraCount: 0,
    search: "",
    wordFilters: [],
    editing: null,
    selectedDay: null,
    given: "",
    busy: false,
  };
}
function errorText(error: unknown) {
  return error instanceof Error
    ? translate(error.message)
    : translate("Bir hata oluştu. Tekrar deneyebilirsin.");
}
function handleError(error: unknown) {
  message = errorText(error);
  if (error instanceof api.AuthExpiredError) {
    accounts.reset();
    view = null;
    phrases = freshPhraseView();
    sentences.reset();
    grammar.reset();
    phraseStarted = false;
    phraseRequest = null;
    statisticsKind = "words";
    wordPage = 1;
    statisticsPages = { words: 1, phrases: 1, sentences: 1 };
    practicePool = [];
    loading = false;
    render();
  } else if (!view && api.currentUser()) {
    render();
  } else {
    const notice = root.querySelector<HTMLElement>("#notice");
    if (notice) {
      notice.textContent = message;
      notice.hidden = false;
    }
  }
}
async function refresh() {
  const data = await api.loadState();
  if (view) view.data = data;
  else view = initial(data);
}
function bindLanguage() {
  root
    .querySelector<HTMLSelectElement>("#language")
    ?.addEventListener("change", (event) => {
      if (view?.busy || phrases.busy || sentences.busy || grammar.busy) return;
      const language =
        (event.target as HTMLSelectElement).value === "tr" ? "tr" : "en";
      const form = root.querySelector<HTMLFormElement>(
        "#wordForm, #loginForm, #passwordRecoveryForm",
      );
      if (form?.getAttribute("aria-busy") === "true") {
        (event.target as HTMLSelectElement).value = getLanguage();
        return;
      }
      const draft = form ? new FormData(form) : null;
      setLanguage(language);
      message = "";
      try {
        localStorage.setItem("vocab-language", language);
      } catch {}
      render();
      const restored = root.querySelector<HTMLFormElement>(
        "#wordForm, #loginForm, #passwordRecoveryForm",
      );
      if (draft && restored)
        for (const [name, value] of draft) {
          const field = restored.elements.namedItem(name) as
            HTMLInputElement | HTMLTextAreaElement | null;
          if (!field) continue;
          if (
            value instanceof File &&
            field instanceof HTMLInputElement &&
            value.size > 0
          ) {
            const files = new DataTransfer();
            files.items.add(value);
            field.files = files.files;
            field.dispatchEvent(new Event("change"));
          } else if (typeof value === "string") field.value = value;
        }
    });
}
async function loadPhraseStatistics() {
  const session = phrases;
  try {
    const data = await api.phraseState();
    if (session !== phrases) return;
    phrases.data = data;
  } catch (error) {
    if (session === phrases) handleError(error);
  }
  if (session === phrases) renderPhraseSurface();
}
function renderPhraseSurface() {
  if (
    view?.tab === "phrases" ||
    (view?.tab === "stats" && statisticsKind === "phrases")
  )
    render();
}
async function enterPhrases() {
  if (!view) return;
  view.tab = "phrases";
  message = "";
  render();
  if (!phraseStarted && !phrases.busy) await nextPhrase();
}
async function nextPhrase() {
  if (!view || phrases.busy) return;
  const session = phrases;
  phrases.busy = true;
  render();
  try {
    if (!phrases.data) {
      const data = await api.phraseState();
      if (session !== phrases) return;
      phrases.data = data;
    }
    const result = await api.phraseNext(phrases.direction);
    if (session !== phrases) return;
    phrases.result = null;
    phrases.given = "";
    phrases.hint = !!result.question?.hinted;
    phrases.ready = true;
    phraseRequest = null;
    phrases.question = result.question;
    phrases.data.study = result.study;
    phraseStarted = true;
    message = "";
    if (view?.tab === "phrases" && phrases.question?.direction === "en2tr")
      speak(phrases.question.word.en);
  } catch (error) {
    if (session === phrases) handleError(error);
  } finally {
    if (session === phrases) {
      phrases.busy = false;
      renderPhraseSurface();
    }
  }
}
async function submitPhrase() {
  if (!phrases.question || phrases.busy) return;
  const session = phrases;
  if (phrases.result) {
    await nextPhrase();
    return;
  }
  const given = phrases.given.trim();
  if (!given) return;
  const key = html`${phrases.question.word.id}|${phrases.question.direction}|${given}|${phrases.hint}`;
  if (!phraseRequest || phraseRequest.key !== key)
    phraseRequest = {
      key,
      input: {
        requestId: crypto.randomUUID(),
        wordId: phrases.question.word.id,
        turn: phrases.question.turn,
        direction: phrases.question.direction,
        given,
        hint: phrases.hint,
      },
    };
  phrases.busy = true;
  render();
  try {
    const result = await api.phraseAnswer(phraseRequest.input);
    if (session !== phrases) return;
    phrases.result = result;
    message = "";
    if (view?.tab === "phrases") speak(phrases.question.word.en);
    if (!phrases.data || !applyAnswerUpdate(phrases.data, result)) {
      const data = await api.phraseState();
      if (session !== phrases) return;
      phrases.data = data;
    }
  } catch (error) {
    if (session === phrases) handleError(error);
  } finally {
    if (session === phrases) {
      phrases.busy = false;
      renderPhraseSurface();
    }
  }
}
let releaseVoice: (() => void) | undefined;
let speakingContext: AudioContext | undefined;
let advanceTimer: number | undefined;

function stopSpeaking() {
  window.clearTimeout(advanceTimer);
  releaseVoice?.();
  releaseVoice = undefined;
  if (speakingContext) closeVoiceContext(speakingContext);
  speakingContext = undefined;
  if (view?.speakingMode) view.speakingMode = "off";
}

function pauseSpeaking() {
  if (!speakingContext) return;
  stopSpeaking();
  render();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseSpeaking();
});
window.addEventListener("pagehide", pauseSpeaking);

function spokenWord(text: string) {
  if (!view?.question || view.tab !== "practice" || view.result || view.busy ||
      loading || view.speakingMode !== "auto" || document.hidden) return;
  if (text !== view.given) return;
  void checkAnswer(false, true);
}

function render(listen = false) {
  if (view?.tab !== "practice" || !view.question || !view.data.speechEnabled)
    stopSpeaking();
  releaseVoice?.();
  releaseVoice = undefined;
  renderGeneration++;
  document.documentElement.lang = getLanguage();
  document.title =
    getLanguage() === "en" ? "Vocab · Word practice" : "Vocab · Kelime Kutusu";
  document.documentElement.dataset.theme = darkMode ? "dark" : "light";
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", darkMode ? "#12141a" : "#f2f3f7");
  if (!api.currentUser()) {
    loginView();
    return;
  }
  if (!view) {
    root.innerHTML = html`<main class="loading-shell"><section class="loading-card" aria-labelledby="loading-title"><div class="loading-brand"><img src="/favicon.svg" alt="" width="48" height="48"><span>Vocab</span></div><div class="loading-copy"><p class="loading-eyebrow">KELİME ÇALIŞMAN</p><h1 id="loading-title">${message ? translate("Bağlantı kurulamadı") : translate("Çalışmana hazırlanıyor")}</h1><p id="notice" role="status" class="${message ? "loading-error" : ""}">${message ? escape(message) : translate("Kelimelerin ve tekrar planın yükleniyor…")}</p></div>${message ? translate('<button type="button" class="primary-button loading-retry">Yeniden dene</button>') : translate('<div class="loading-track" role="progressbar" aria-label="Çalışma bilgileri yükleniyor"><span></span></div>')}</section></main>`;
    root
      .querySelector<HTMLButtonElement>(".loading-retry")
      ?.addEventListener("click", () => {
        message = "";
        void start();
      });
    return;
  }
  if (view.tab === "words") {
    wordPage = paginate(
      matchingWords(view.data.words, view.search, view.wordFilters, view.data.rules?.hardThreshold),
      wordPage,
    ).page;
  }
  const statisticsData =
    statisticsKind === "phrases"
      ? phrases.data
      : statisticsKind === "sentences"
        ? sentences.data
        : view.data;
  if (statisticsData)
    statisticsPages[statisticsKind] = paginate(
      views.statisticsRows(statisticsData.dailyStats, statisticsKind, statisticsData.frozenStreakDays),
      statisticsPages[statisticsKind],
    ).page;
  const content =
    view.tab === "settings"
      ? passwordSettings(api.currentUser()?.username ?? "")
      : view.tab === "profile"
        ? accounts.profile()
        : view.tab === "admin"
          ? accounts.admin()
          : view.tab === "practice"
            ? views.practice(view)
            : view.tab === "phrases"
              ? phrasePractice(phrases)
              : view.tab === "grammar"
                ? grammarPractice(grammar)
                : view.tab === "sentences"
                  ? sentencePractice(sentences)
                  : view.tab === "add"
                    ? views.wordForm(
                        view.editing,
                        hintEditWordId === view.editing?.id,
                      )
                    : view.tab === "words"
                      ? views.wordList(
                          view.data.words,
                          view.search,
                          view.data.wordEditingLocked,
                          wordPage,
                          view.wordFilters,
                          view.data.rules?.hardThreshold,
                        )
                      : view.tab === "stats"
                        ? statisticsSource(statisticsKind) +
                          (!statisticsData
                            ? html`<section class="content-card"><p>Çalışma bilgileri yükleniyor</p><button type="button" class="neutral-button" data-action="statistics-retry">Yeniden dene</button></section>`
                            : html`${views.statsOverview(statisticsData, statisticsKind)}<section class="content-card">${views.statsTable(statisticsData.dailyStats, view.selectedDay, statisticsKind, statisticsPages[statisticsKind], statisticsData)}</section>`)
                        : views.guide(view.data);
  root.innerHTML = html`<main class="app">${views.header(view.data, darkMode, api.currentUser())}${views.tabs(view.tab, view.data.wordEditingLocked)}<section class="page-shell"><div id="notice" class="notice" role="status" ${message ? "" : "hidden"}>${escape(message)}</div>${content}</section></main>`;
  root
    .querySelector<HTMLInputElement>("#desktopBackup")
    ?.addEventListener("change", (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) void importDesktopFile(file);
    });
  bindLanguage();
  // Voice setup moves the input into a wrapper. Do it before any practice
  // view focuses the input, since reparenting a focused field blurs it.
  if (view.data.speechEnabled) {
    const question = view.tab === "phrases" ? phrases.question : view.question;
    releaseVoice = bindVoice(root, question?.direction ?? "tr2en", handleError, {
      context: speakingContext,
      listen: listen && !!speakingContext,
      onTranscript: view.tab === "practice" ? spokenWord : undefined,
    });
  }
  root.querySelector<HTMLSelectElement>("#speakingMode")?.addEventListener("change", (event) => {
    if (!view || view.busy || loading) return;
    const mode = (event.target as HTMLSelectElement).value;
    stopSpeaking();
    if (mode === "confirm" || mode === "auto") {
      try {
        // Unlock audio in the user gesture and reuse it across cards on mobile.
        speakingContext = new AudioContext();
        void speakingContext.resume().catch(() => {});
        view.speakingMode = mode;
      } catch {
        message = translate("Mikrofon açılamadı. Cihazını kontrol et.");
      }
    }
    render(true);
  });
  sentences.bind(root);
  grammar.bind(root);
  accounts.bind(root);
  bindPasswordSettings(root, handleError);
  root.querySelector<HTMLTextAreaElement>("#mnemonicDraft")?.addEventListener("input", (event) => {
    if (view) view.mnemonicDraft = (event.target as HTMLTextAreaElement).value;
  });
  root
    .querySelector<HTMLFormElement>("#phraseAnswerForm")
    ?.addEventListener("submit", (event) => {
      event.preventDefault();
      void submitPhrase();
    });
  root
    .querySelector<HTMLInputElement>("#phraseAnswer")
    ?.addEventListener("input", (event) => {
      phrases.given = (event.target as HTMLInputElement).value;
    });
  root
    .querySelector<HTMLSelectElement>("#phraseDirection")
    ?.addEventListener("change", (event) => {
      phrases.direction = (event.target as HTMLSelectElement).value;
      void nextPhrase();
    });
  root
    .querySelector<HTMLSelectElement>("#statisticsSource")
    ?.addEventListener("change", (event) => {
      statisticsKind = (event.target as HTMLSelectElement)
        .value as StatisticsKind;
      if (view) view.selectedDay = null;
      render();
      if (statisticsKind === "phrases") void loadPhraseStatistics();
      if (statisticsKind === "sentences") void sentences.enter();
    });
  root
    .querySelector<HTMLFormElement>("#answerForm")
    ?.addEventListener("submit", (event) => {
      event.preventDefault();
      void checkAnswer();
    });
  root
    .querySelector<HTMLInputElement>("#answer")
    ?.addEventListener("input", (event) => {
      if (!view) return;
      const input = event.target as HTMLInputElement;
      view.given = input.value;
      if (view.voiceReview) {
        view.voiceReview = false;
        root.querySelector("#voiceReview")?.remove();
        const button = input.form?.querySelector("button.primary-button");
        if (button) button.textContent = translate("Kontrol et");
      }
      view.spellingWarning = undefined;
      root.querySelector("#spelling-warning")?.remove();
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
    });
  const wordForm = root.querySelector<HTMLFormElement>("#wordForm");
  wordForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    void saveWord(event.currentTarget as HTMLFormElement);
  });
  if (wordForm) bindImagePicker(wordForm);
  root
    .querySelector<HTMLInputElement>("#search")
    ?.addEventListener("input", (event) => {
      if (!view) return;
      const input = event.target as HTMLInputElement;
      view.search = input.value;
      wordPage = 1;
      const cursor = input.selectionStart;
      render();
      const next = root.querySelector<HTMLInputElement>("#search");
      next?.focus();
      next?.setSelectionRange(cursor, cursor);
    });
  root
    .querySelector<HTMLSelectElement>("#direction")
    ?.addEventListener("change", (event) => {
      if (!view || view.busy) return;
      view.direction = (event.target as HTMLSelectElement).value;
      void next();
    });
  root.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((button) =>
    button.addEventListener("click", () => {
      if (
        !view ||
        view.busy ||
        sentences.busy ||
        phrases.busy ||
        grammar.busy ||
        accounts.busy
      )
        return;
      if (button.dataset.tab === "add" && view.data.wordEditingLocked) return;
      view.selectedDay = null;
      if (button.dataset.tab === "add") formReturn = "words";
      if (button.dataset.tab === "admin") {
        if (api.currentUser()?.role !== "admin") return;
        view.tab = "admin";
        message = "";
        render();
        void accounts.load();
        return;
      }
      if (button.dataset.tab === "phrases") {
        void enterPhrases();
        return;
      }
      if (button.dataset.tab === "grammar") {
        view.tab = "grammar";
        message = "";
        render();
        void grammar.enter();
        return;
      }
      if (button.dataset.tab === "sentences") {
        view.tab = "sentences";
        message = "";
        render();
        void sentences.enter();
        return;
      }
      view.tab = button.dataset.tab as Tab;
      view.editing = null;
      hintEditWordId = null;
      message = "";
      render();
    }),
  );
  root
    .querySelectorAll<HTMLButtonElement>("[data-action]")
    .forEach((button) =>
      button.addEventListener("click", () => void action(button)),
    );
  const dayDialog = root.querySelector<HTMLDialogElement>("#dayDialog");
  dayDialog?.addEventListener("cancel", () => {
    if (view) view.selectedDay = null;
  });
  dayDialog?.showModal();
  if (listen && speakingContext && window.matchMedia("(pointer: coarse)").matches)
    root.querySelector(".work-toolbar")?.scrollIntoView({ block: "start" });
  if (view.tab === "practice" &&
      (!speakingContext || view.mnemonicDraft !== undefined || !window.matchMedia("(pointer: coarse)").matches))
    root.querySelector<HTMLElement>(view.mnemonicDraft === undefined ? "#answer" : "#mnemonicDraft")?.focus();
  if (view.tab === "phrases" && !phrases.busy)
    root.querySelector<HTMLInputElement>("#phraseAnswer")?.focus();
  void renderImages(renderGeneration);
}
function bindImagePicker(form: HTMLFormElement) {
  const input = form.elements.namedItem("image") as HTMLInputElement | null;
  const drop = form.querySelector<HTMLElement>(".upload-box");
  const notice = form.querySelector<HTMLElement>("#imageNotice");
  const preview = form.querySelector<HTMLImageElement>(".upload-preview");
  if (!input || !drop || !notice || !preview) return;
  let previewUrl = "";
  const clearPreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = "";
    preview.removeAttribute("src");
    drop.classList.remove("has-preview");
  };
  const showFile = (file: File) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      clearPreview();
      notice.textContent = translate("JPG, PNG veya WebP görsel seç.");
      input.value = "";
      return false;
    }
    if (file.size > 5 * 1024 * 1024) {
      clearPreview();
      notice.textContent = translate("Görsel en fazla 5 MB olabilir.");
      input.value = "";
      return false;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(file);
    previewUrl = url;
    preview.onload = () => {
      URL.revokeObjectURL(url);
      if (previewUrl === url) previewUrl = "";
    };
    preview.onerror = () => {
      clearPreview();
      notice.textContent = translate(
        "Görselin önizlemesi açılamadı. Başka bir dosya seç.",
      );
    };
    preview.src = url;
    drop.classList.add("has-preview");
    form.querySelector<HTMLImageElement>(".image-preview")?.remove();
    notice.textContent =
      file.name + translate(" seçildi. Kaydettiğinde yüklenecek.");
    return true;
  };
  const useFile = (file: File) => {
    if (!showFile(file)) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
  };
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) showFile(file);
  });
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
    drop.classList.add("is-over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    drop.classList.remove("is-over");
    const file = event.dataTransfer?.files?.[0];
    if (file) useFile(file);
    else notice.textContent = translate("Görseli kopyala veya indirip yükle.");
  });
  form.addEventListener("paste", (event) => {
    const file = Array.from(event.clipboardData?.files ?? []).find((item) =>
      item.type.startsWith("image/"),
    );
    if (!file) return;
    event.preventDefault();
    useFile(file);
  });
}
async function renderImages(generation: number) {
  if (!view) return;
  await loadWordImages(
    [...root.querySelectorAll<HTMLImageElement>("[data-word-image]")],
    view.data.words,
    api.imageUrl,
    () => generation === renderGeneration && Boolean(view),
    (error, element) => {
      if (error instanceof api.AuthExpiredError) handleError(error);
      else {
        element.hidden = true;
        const label = document.createElement("small");
        label.textContent = translate("Görsel yüklenemedi.");
        element.after(label);
      }
    },
  );
}

function resetQuestion() {
  if (!view) return;
  window.clearTimeout(advanceTimer);
  view.voiceReview = false;
  view.mnemonicDraft = undefined;
  view.mnemonicPending = false;
  view.mnemonicError = "";
  view.result = null;
  view.spellingWarning = undefined;
  view.given = "";
  view.hint = false;
  hintEditWordId = null;
  view.context = null;
  view.contextError = "";
  answerRequest = null;
}
async function next() {
  if (!view || loading || view.busy) return;
  releaseVoice?.();
  releaseVoice = undefined;
  loading = true;
  try {
    resetQuestion();
    if (view.extra) {
      if (!extraQueue.length)
        extraQueue = shuffle(practicePool);
      const queued = extraQueue.shift();
      view.extraRemaining = queued ? extraQueue.length + 1 : 0;
      const word = queued
        ? (view.data.words.find((item) => item.id === queued.id) ?? queued)
        : undefined;
      view.question = word
        ? {
            word,
            direction:
              view.direction === "mixed"
                ? Math.random() < 0.5
                  ? "en2tr"
                  : "tr2en"
                : (view.direction as "en2tr" | "tr2en"),
            contextEligible: false,
          }
        : null;
    } else {
      const result = await api.nextQuestion(view.direction);
      if (result.study.day !== view.data.study.day) await refresh();
      view.data.study = result.study;
      view.data.practice = result.practice;
      view.data.wordEditingLocked = result.wordEditingLocked;
      view.question = result.question;
      if (view.question) {
        view.hint = !!view.question.hinted;
        if (view.question.sequence !== undefined) view.data.progress.sequence = view.question.sequence;
        const saved = view.data.words.find(
          (word) => word.id === view!.question!.word.id,
        );
        if (saved)
          view.question.word = {
            ...saved,
            ...view.question.word,
            image: saved.image,
          };
      }
    }
    message = "";
    if (view.tab === "practice" && view.question?.direction === "en2tr")
      speak(view.question.word.en);
    render(true);
  } catch (error) {
    handleError(error);
  } finally {
    loading = false;
  }
}
function shuffle(words: Word[]) {
  const list = [...words];
  for (let index = list.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [list[index], list[other]] = [list[other]!, list[index]!];
  }
  return list;
}
async function checkAnswer(confirmSpelling = false, automatic = false) {
  if (!view?.question || view.busy || loading) return;
  if (view.result) {
    await next();
    return;
  }
  const given = view.given.trim();
  if (!given) return;
  const confirmed = view.voiceReview || (confirmSpelling && view.spellingWarning === given);
  const key = html`${view.question.word.id}|${view.question.direction}|${given}|${view.hint}|${Boolean(view.context)}`;
  if (!answerRequest || answerRequest.key !== key)
    answerRequest = {
      key,
      input: {
        requestId: crypto.randomUUID(),
        wordId: view.question.word.id,
        turn: view.question.turn,
        direction: view.question.direction,
        given,
        hint: view.hint,
        context: Boolean(view.context),
        contextIndex: view.contextIndex,
      },
    };
  view.busy = true;
  render();
  try {
    const submitted = answerRequest;
    const result = await api.checkWord(
      submitted.input,
      view.extra ? (view.hard ? "hard" : "extra") : "daily",
      automatic ? "automatic" : confirmed ? "confirmed" : "typed",
    );
    if (!view || answerRequest !== submitted || view.given.trim() !== given) return;
    view.spellingWarning = undefined;
    view.voiceReview = false;
    if ("spellingWarning" in result) {
      view.spellingWarning = given;
      return;
    }
    if ("needsConfirmation" in result || (automatic && !result.correct)) {
      view.voiceReview = true;
      return;
    }
    view.result = result;
    if (view.extra) {
      view.extraCount++;
      view.extraRemaining = extraQueue.length;
    } else if (!applyAnswerUpdate(view.data, result)) await refresh();
    speak(view.question!.word.en);
    message = "";
    if (automatic && result.correct && view.speakingMode === "auto") {
      advanceTimer = window.setTimeout(() => {
        if (view?.tab === "practice" && view.result === result &&
            view.speakingMode === "auto" && !document.hidden) void next();
      }, 950);
    }
  } catch (error) {
    handleError(error);
  } finally {
    if (view) {
      view.busy = false;
      render();
    }
  }
}
function finishWordEdit() {
  if (!view) return;
  const id = view.editing?.id;
  hintEditWordId = null;
  view.editing = null;
  view.tab = formReturn;
  if (formReturn === "stats") {
    const selectedDate = view.selectedDay?.date;
    view.selectedDay = view.data.dailyStats.find((day) => day.date === selectedDate) ?? null;
  }
  render();
  if (formReturn === "stats" && id) {
    root.querySelector<HTMLButtonElement>(
      `#dayDialog [data-action="edit"][data-id="${CSS.escape(id)}"]`,
    )?.focus();
  }
}

async function saveWord(form: HTMLFormElement) {
  if (!view || view.busy) return;
  const data = new FormData(form);
  const image = data.get("image");
  const status = form.querySelector<HTMLElement>("#formNotice")!;
  if (
    hintEditWordId === view.editing?.id &&
    !String(data.get("sentence")).trim() &&
    !view.editing?.image &&
    !(image instanceof File && image.size > 0)
  ) {
    status.textContent = translate(
      "İpucu için resim veya İngilizce cümle ekle.",
    );
    return;
  }
  if (image instanceof File && image.size > 5 * 1024 * 1024) {
    status.textContent = translate("Resim en fazla 5 MB olabilir.");
    return;
  }
  const submit = form.querySelector<HTMLButtonElement>(
    translate("button[type=submit], .form-actions .primary"),
  )!;
  view.busy = true;
  submit.disabled = true;
  try {
    const saved = await api.saveWord({
      id: view.editing?.id,
      en: String(data.get("en")).trim(),
      tr: String(data.get("tr")).trim(),
      sentence: String(data.get("sentence")).trim(),
      sentenceTr: String(data.get("sentenceTr") ?? "").trim(),
    });
    view.editing = saved;
    if (image instanceof File && image.size > 0) {
      try {
        await api.uploadImage(saved.id, image);
      } catch (error) {
        status.textContent = html`Kelime kaydedildi ancak resim yüklenemedi: ${errorText(error)}. Kaydet ile resmi tekrar deneyebilirsin.`;
        return;
      }
    }
    sentences.reset();
    grammar.reset();
    await refresh();
    const updated =
      view.data.words.find((word) => word.id === saved.id) ?? saved;
    if (view.question?.word.id === saved.id) view.question.word = updated;
    const revealHint =
      hintEditWordId === saved.id && Boolean(updated.sentence || updated.image);
    if (revealHint) view.hint = true;
    message = translate("Kelime kaydedildi.");
    view.busy = false;
    finishWordEdit();
    if (revealHint && view.question?.direction === "en2tr" && updated.sentence)
      speak(updated.sentence);
  } catch (error) {
    if (error instanceof api.AuthExpiredError) handleError(error);
    else status.textContent = errorText(error);
  } finally {
    if (view) view.busy = false;
    if (submit.isConnected) submit.disabled = false;
  }
}
async function aiSuggestion(button: HTMLButtonElement) {
  const form = root.querySelector<HTMLFormElement>("#wordForm");
  if (!form) return;
  const status = form.querySelector<HTMLElement>("#formNotice")!;
  const word = String(new FormData(form).get("en") ?? "").trim();
  if (!word) {
    status.textContent = translate("Önce İngilizce kelimeyi yaz.");
    return;
  }
  button.disabled = true;
  const original = button.textContent;
  button.textContent = translate("AI hazırlıyor…");
  try {
    const suggestion = await api.generateWord(word, view?.editing?.id);
    if (!form.isConnected) return;
    (form.elements.namedItem("tr") as HTMLInputElement).value =
      suggestion.meanings.join(translate(" / "));
    (form.elements.namedItem("sentence") as HTMLTextAreaElement).value =
      suggestion.sentence;
    (form.elements.namedItem("sentenceTr") as HTMLTextAreaElement).value =
      suggestion.sentenceTr ?? "";
    status.textContent = translate(
      "AI önerisi eklendi. Kaydetmeden önce kontrol edebilirsin.",
    );
  } catch (error) {
    if (error instanceof api.AuthExpiredError) handleError(error);
    else if (status.isConnected) status.textContent = errorText(error);
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}
async function mnemonicAction(name: string) {
  if (!view?.question || !view.result || view.result.correct || view.extra || view.mnemonicPending) return;
  const session = view;
  const question = view.question;
  const result = view.result;
  const word = question.word;
  session.mnemonicError = "";
  if (name === "mnemonic-edit" || name === "mnemonic-cancel") {
    session.mnemonicDraft = name === "mnemonic-edit" ? word.mnemonic ?? "" : undefined;
    render();
    return;
  }
  const text = name === "mnemonic-save" ? session.mnemonicDraft?.trim() : undefined;
  if (name === "mnemonic-save" && !text) {
    session.mnemonicError = translate("Önce bir çağrışım yaz.");
    render();
    return;
  }
  session.mnemonicPending = true;
  render();
  try {
    const response = await api.saveMnemonic(word, text);
    if (view !== session) return;
    const saved = session.data.words.find((item) => item.id === word.id);
    if (saved && saved.en === word.en && saved.tr === word.tr) saved.mnemonic = response.mnemonic;
    if (session.result === result && question.word === word) {
      word.mnemonic = response.mnemonic;
      session.mnemonicDraft = undefined;
    }
  } catch (error) {
    if (view === session && error instanceof api.AuthExpiredError) handleError(error);
    else if (session.result === result) session.mnemonicError = errorText(error);
  } finally {
    if (view === session && session.result === result) {
      session.mnemonicPending = false;
      if (session.tab === "practice") render();
    }
  }
}
function editCardExample() {
  if (!view?.question?.canEditExample || view.extra || view.busy) return;
  const session = view;
  const question = view.question;
  const word = question.word;
  const sequence = view.data.progress.sequence;
  const original = { sentence: word.sentence ?? "", sentenceTr: word.sentenceTr ?? "" };
  window.clearTimeout(advanceTimer);
  releaseVoice?.();
  releaseVoice = undefined;
  window.speechSynthesis?.cancel();
  if (!session.result && (original.sentence || original.sentenceTr)) session.hint = true;

  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "exampleTitle");
  dialog.innerHTML = html`<form class="form-grid">
    <h2 id="exampleTitle">Örnek cümle</h2>
    <label class="field">İngilizce örnek cümle<textarea name="en" rows="3" maxlength="800" required autofocus></textarea></label>
    <label class="field">Türkçe çeviri<textarea name="tr" rows="3" maxlength="2000"></textarea></label>
    <button type="button" class="neutral-button" id="suggestExample">Eksikleri AI ile öner</button>
    <small role="status"></small>
    <div class="form-actions"><button type="button" class="neutral-button" id="closeExample">Vazgeç</button>
    <button type="submit" class="primary-button">Kaydet</button></div>
  </form>`;
  const form = dialog.querySelector("form")!;
  const en = form.querySelector<HTMLTextAreaElement>("[name=en]")!;
  const tr = form.querySelector<HTMLTextAreaElement>("[name=tr]")!;
  const suggest = form.querySelector<HTMLButtonElement>("#suggestExample")!;
  const notice = form.querySelector("small")!;
  en.value = original.sentence;
  tr.value = original.sentenceTr;
  let busy = false;
  function update() {
    suggest.hidden = !!(en.value.trim() && tr.value.trim());
    form.querySelectorAll("button, textarea").forEach((el) => el.toggleAttribute("disabled", busy));
  }
  async function send(propose: boolean) {
    if (busy || view !== session || session.question !== question) return;
    busy = true;
    notice.textContent = translate("Yükleniyor…");
    update();
    try {
      const saved = await api.cardExample(word.id, {
        sequence, original, suggest: propose,
        example: { sentence: en.value.trim(), sentenceTr: tr.value.trim() },
      });
      if (view !== session || session.question !== question) return;
      if (!session.result) {
        await api.rememberHint(question);
        session.hint = true;
      }
      en.value = saved.sentence;
      tr.value = saved.sentenceTr;
      notice.textContent = "";
      if (!propose) {
        Object.assign(word, saved);
        const stored = session.data.words.find((w) => w.id === word.id);
        if (stored) Object.assign(stored, saved);
        sentences.reset();
        grammar.reset();
        dialog.close();
      }
    } catch (error) {
      notice.textContent = errorText(error);
    } finally {
      busy = false;
      update();
    }
  }
  form.addEventListener("input", update);
  form.addEventListener("submit", (event) => { event.preventDefault(); void send(false); });
  suggest.onclick = () => void send(true);
  form.querySelector<HTMLButtonElement>("#closeExample")!.onclick = () => dialog.close();
  dialog.oncancel = (event) => { if (busy) event.preventDefault(); };
  dialog.onclose = () => {
    dialog.remove();
    if (view === session && session.question === question) render();
  };
  update();
  document.body.append(dialog);
  dialog.showModal();
}

async function action(button: HTMLButtonElement) {
  if (!view || view.busy || loading) return;
  const name = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (name === "card-example") {
      const card = view.question;
      if (!card || view.extra || !card.canEditExample) return;
      if (!view.result && (card.word.sentence || card.word.sentenceTr)) await api.rememberHint(card);
      if (view?.question === card) editCardExample();
      return;
    }
    if (name?.startsWith("mnemonic-")) return await mnemonicAction(name);
    if (name?.startsWith("grammar-")) {
      await grammar.action(name);
      return;
    }
    if (name?.startsWith("sentence-")) {
      await sentences.action(name);
      return;
    }
    if (name === "statistics-retry") {
      if (statisticsKind === "sentences") await sentences.enter();
      else if (statisticsKind === "phrases") await loadPhraseStatistics();
      return;
    }
    if (name?.startsWith("account-")) {
      await accounts.action(name, button.dataset.accountId);
      return;
    }
    if (name === "logout") {
      accounts.reset();
      api.logout();
      view = null;
      phrases = freshPhraseView();
      sentences.reset();
      grammar.reset();
      phraseStarted = false;
      phraseRequest = null;
      statisticsKind = "words";
      wordPage = 1;
      statisticsPages = { words: 1, phrases: 1, sentences: 1 };
      practicePool = [];
      message = "";
      speechSynthesis.cancel();
      render();
      return;
    }
    if (name === "toggle-theme") {
      darkMode = !darkMode;
      try {
        localStorage.setItem("vocab-theme", darkMode ? "dark" : "light");
      } catch {}
      render();
      return;
    }
    if (name === "confirm-spelling") return await checkAnswer(true);
    if (name === "next") return await next();
    if (name === "stats") {
      view.tab = "stats";
      render();
      return;
    }
    if (name === "phrase-retry") {
      await nextPhrase();
      return;
    }
    if (
      name === "phrase-hint" &&
      phrases.question &&
      !phrases.result &&
      !phrases.busy
    ) {
      const card = phrases.question;
      await api.rememberHint(card, true);
      if (phrases.question !== card || phrases.result) return;
      phrases.hint = true;
      render();
      return;
    }
    if (
      name === "phrase-speak" &&
      phrases.question &&
      (phrases.question.direction === "en2tr" || phrases.result)
    ) {
      speak(phrases.question.word.en);
      return;
    }
    if (name === "start-extra" || name === "start-hard") {
      if (view.data.wordEditingLocked) {
        message = translate(
          "Ek çalışmadan önce günlük alıştırmayı iki yönde tamamla.",
        );
        render();
        return;
      }
      let studied: Word[];
      view.busy = true;
      render();
      try {
        if (name === "start-hard") {
          studied = (await api.hardWords()).words;
        } else {
          const ids = new Set((await api.extraWords()).ids);
          studied = view.data.words.filter((word) => ids.has(word.id));
        }
      } finally {
        view.busy = false;
      }
      if (!studied.length) {
        message =
          name === "start-hard"
            ? translate(
                "Bu çalışma için uygun zor kelime yok.",
              )
            : translate("Ek çalışma için önce kelime çalışmalısın.");
        render();
        return;
      }
      view.extra = true;
      view.hard = name === "start-hard";
      practicePool = studied;
      view.extraPoolSize = studied.length;
      view.extraCount = 0;
      extraQueue = shuffle(studied);
      await next();
      return;
    }
    if (name === "stop-extra") {
      stopSpeaking();
      view.extra = false;
      view.hard = false;
      practicePool = [];
      view.extraPoolSize = undefined;
      view.extraRemaining = undefined;
      extraQueue = [];
      await refresh();
      await next();
      return;
    }
    if (name === "hint" && view.question) {
      const word = view.question.word;
      if (!word.image && !word.sentence?.trim() && !view.context) {
        if (!view.result) {
          const key = html`${word.id}|${view.question.direction}|missing-hint`;
          if (!answerRequest || answerRequest.key !== key) {
            answerRequest = {
              key,
              input: {
                requestId: crypto.randomUUID(),
                wordId: word.id,
                turn: view.question.turn,
                direction: view.question.direction,
                given: "",
                hint: false,
                context: false,
                contextIndex: 0,
                missingHint: true,
              },
            };
          }
          view.busy = true;
          render();
          try {
            const result = await (view.extra
              ? view.hard
                ? api.hardAnswer(answerRequest.input)
                : api.extraAnswer(answerRequest.input)
              : api.answer(answerRequest.input));
            if (view.extra) {
              view.extraCount++;
              view.extraRemaining = extraQueue.length;
            } else if (!applyAnswerUpdate(view.data, result)) await refresh();
            view.result = result;
          } catch (error) {
            view.busy = false;
            render();
            throw error;
          } finally {
            view.busy = false;
          }
        }
        hintEditWordId = word.id;
        view.editing = word;
        formReturn = "practice";
        view.tab = "add";
        message = view.extra
          ? translate(
              "Bu ek çalışma cevabı yanlış sayıldı. İstatistiklerin değişmedi.",
            )
          : translate(
              "İpucu bulunmadığı için cevap yanlış olarak kaydedildi. Şimdi bu kelimeye ipucu ekleyebilirsin.",
            );
        render();
        return;
      }
      const card = view.question;
      if (!view.extra && !view.result) await api.rememberHint(card);
      if (view?.question !== card) return;
      view.hint = true;
      render();
      if (view.question.direction === "en2tr" && word.sentence)
        speak(word.sentence);
      return;
    }
    if (
      name === "speak-word" &&
      view.question &&
      (view.question.direction === "en2tr" || view.result)
    ) {
      speak(view.question.word.en);
      return;
    }
    if (
      name === "speak-sentence" &&
      view.question &&
      (view.question.direction === "en2tr" || view.result)
    ) {
      speak(
        view.context?.examples[view.contextIndex]?.sentence ||
          view.question.word.sentence ||
          "",
      );
      return;
    }
    if (
      name === "context" &&
      view.question &&
      !view.result &&
      !view.extra &&
      view.question.direction === "en2tr"
    ) {
      button.disabled = true;
      button.textContent = translate("Cümle hazırlanıyor…");
      const questionId = view.question.word.id;
      try {
        const context = await api.generateContext(questionId);
        if (view.question.word.id !== questionId) return;
        const card = view.question;
        await api.rememberHint(card, false, true);
        if (view?.question !== card || view.result) return;
        view.context = context;
        view.contextIndex = Math.floor(Math.random() * context.examples.length);
        view.contextError = "";
        const saved = view.data.words.find((word) => word.id === questionId);
        if (saved) saved.contextPack = context;
        render();
        speak(context.examples[view.contextIndex]!.sentence);
      } catch (error) {
        if (error instanceof api.AuthExpiredError) handleError(error);
        else {
          view.contextError = html`Cümle oluşturma başarısız: ${errorText(error)}`;
          render();
        }
      }
      return;
    }
    if (name === "ai-word") return await aiSuggestion(button);
    if (name === "image-search") {
      const form = root.querySelector<HTMLFormElement>("#wordForm");
      const word = (
        form?.elements.namedItem("en") as HTMLInputElement | null
      )?.value.trim();
      if (!word) {
        const notice = form?.querySelector<HTMLElement>("#formNotice");
        if (notice)
          notice.textContent = translate("Önce İngilizce kelimeyi yaz.");
        return;
      }
      const search = new URL("https://www.google.com/search");
      search.searchParams.set("tbm", "isch");
      search.searchParams.set("q", word);
      window.open(search.toString(), "_blank", "noopener,noreferrer");
      return;
    }
    if (name === "edit-current" && view.question) {
      const hintException =
        view.data.progress.hintEditWordId === view.question.word.id &&
        view.data.progress.hintEditSequence === view.data.progress.sequence;
      if (view.data.wordEditingLocked && !hintException) {
        message = translate(
          "Günlük alıştırma sürerken yalnızca yanlış cevapladığın kelimeye ipucu ekleyebilirsin.",
        );
        render();
        return;
      }
      hintEditWordId = hintException ? view.question.word.id : null;
      view.editing = view.question.word;
      formReturn = "practice";
      view.tab = "add";
      render();
      return;
    }
    if (name === "edit" && id) {
      if (view.data.wordEditingLocked) {
        message = translate(
          "Kelime düzenlemek için önce günlük alıştırmayı iki yönde tamamla.",
        );
        render();
        return;
      }
      const word = view.data.words.find((item) => item.id === id);
      if (!word) return;
      hintEditWordId = null;
      view.editing = word;
      formReturn = view.tab === "stats" ? "stats" : "words";
      view.tab = "add";
      message = "";
      render();
      root.querySelector<HTMLInputElement>('#wordForm [name="en"]')?.focus();
      return;
    }
    if (name === "cancel-edit") {
      finishWordEdit();
      return;
    }
    if (name === "delete" && id) {
      if (view.tab === "stats" && view.data.wordEditingLocked) return;
      const word = view.data.words.find((item) => item.id === id);
      if (!word || !confirm(translate(
        "“{word}” kelimesini listenden silmek istiyor musun? Günlük çalışma geçmişin korunur.",
      ).replace("{word}", () => word.en))) return;
      const list = button.closest("ul");
      const position = list?.scrollTop ?? 0;
      view.busy = true;
      button.disabled = true;
      try {
        await api.removeWord(id);
        await refresh();
        if (view.question?.word.id === id) view.question = null;
      } finally {
        if (view) view.busy = false;
      }
      render();
      const updatedList = root.querySelector("#dayDialog ul");
      if (updatedList) updatedList.scrollTop = position;
      return;
    }
    if (name === "review-stages" && id) {
      const word = view.data.words.find((item) => item.id === id);
      const dialog = root.querySelector<HTMLDialogElement>("#reviewDialog");
      if (word && dialog) {
        dialog.innerHTML = views.reviewProgress(word, view.data.rules?.reviewIntervals ?? []);
        dialog.showModal();
      }
      return;
    }
    if (name === "learned" && id) {
      const word = view.data.words.find((item) => item.id === id);
      if (word) {
        button.disabled = true;
        await api.toggleLearned(id, !word.learned);
        await refresh();
        render();
      }
      return;
    }
    if (name === "word-filter" || name === "clear-filters") {
      view.wordFilters = name === "word-filter"
        ? toggleWordFilter(view.wordFilters, button.dataset.filter ?? "")
        : [];
      wordPage = 1;
      render();
      const selector = name === "word-filter" ? `[data-filter="${button.dataset.filter}"]` : "#search";
      root.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
      return;
    }
    if (name === "clear-search") {
      view.search = "";
      wordPage = 1;
      render();
      root.querySelector<HTMLInputElement>("#search")?.focus();
      return;
    }
    if (name === "page-words" || name === "page-stats") {
      const page = Number(button.dataset.page);
      if (!Number.isInteger(page) || page < 1) return;
      if (name === "page-words") wordPage = page;
      else {
        statisticsPages[statisticsKind] = page;
        view.selectedDay = null;
      }
      render();
      root
        .querySelector(name === "page-words" ? ".list-tools" : "#dailyStats")
        ?.scrollIntoView({ block: "start" });
      return;
    }
    if (name === "day-words") {
      view.selectedDay =
        (statisticsKind === "phrases"
          ? phrases.data!.dailyStats
          : statisticsKind === "sentences"
            ? sentences.data!.dailyStats
            : view.data.dailyStats
        ).find((day) => day.date === button.dataset.date) ?? null;
      render();
      return;
    }
    if (name === "close-day") {
      view.selectedDay = null;
      render();
    }
  } catch (error) {
    button.disabled = false;
    const alert = button.closest("#dayDialog")?.querySelector<HTMLElement>(".day-error");
    if (alert && !(error instanceof api.AuthExpiredError)) {
      alert.textContent = errorText(error);
      alert.hidden = false;
    } else handleError(error);
  }
}
async function importDesktopFile(file: File) {
  if (!view || view.busy || loading) return;
  if (file.size > 32 * 1024 * 1024) {
    message = translate("JSON dosyası en fazla 32 MB olabilir.");
    render();
    return;
  }
  view.busy = true;
  message = translate("Masaüstü verilerin taşınıyor; bu sayfayı açık tut.");
  render();
  try {
    const result = await api.importDesktop(file);
    await refresh();
    view.tab = "stats";
    message = html`${result.alreadyImported ? translate("Bu dosya zaten taşınmıştı.") : translate("Taşıma tamamlandı.")} ${result.words} kelime, ${result.days} günlük kayıt ve ${result.images} görsel hesabında.`;
  } catch (error) {
    message = errorText(error);
  } finally {
    if (view) view.busy = false;
    render();
  }
}
function loginView() {
  if (registering) {
    root.innerHTML = registration.view();
    registration.bind(root, () => {
      registering = false;
      render();
    });
    return;
  }
  const shell = (content: string) => html`<main class="login-shell"><label class="login-language" for="language">Dil<select id="language" class="filter-button"><option value="en" ${getLanguage() === "en" ? "selected" : ""}>English</option><option value="tr" ${getLanguage() === "tr" ? "selected" : ""}>Türkçe</option></select></label><button type="button" class="icon-button login-theme" data-action="toggle-theme" aria-label="Temayı değiştir">${darkMode ? "☼" : "☾"}</button><section class="login">${content}</section></main>`;
  if (recoveringPassword) {
    root.innerHTML = shell(passwordRecoveryForm());
    bindPasswordRecovery(root, () => {
      recoveringPassword = false;
      message = "";
      render();
    });
    bindLoginPreferences();
    return;
  }
  root.innerHTML = shell(html`<div class="brand-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M7 9h10M7 13h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div><h1>Vocab</h1><p>Kelime çalışmana giriş yap</p><form id="loginForm" novalidate><label for="loginIdentity">Kullanıcı adı veya admin e-postası<input id="loginIdentity" name="identity" type="text" maxlength="254" autocapitalize="none" spellcheck="false" required autocomplete="username" aria-describedby="identityError"><span id="identityError" class="field-error" hidden></span></label><label for="loginPassword">Şifre<input id="loginPassword" name="password" type="password" required autocomplete="current-password" aria-describedby="passwordError"><span id="passwordError" class="field-error" hidden></span></label><p id="notice" class="login-alert" role="alert" tabindex="-1" ${message ? "" : "hidden"}>${escape(message)}</p><button class="primary-button">Giriş yap</button></form><button type="button" class="text-button registration-link" id="openRegistration">Kayıt isteği oluştur</button><button type="button" class="text-button registration-link" id="openPasswordRecovery">Şifremi unuttum</button>`);
  root.querySelector("#openPasswordRecovery")?.addEventListener("click", () => {
    if (loading) return;
    recoveringPassword = true;
    render();
  });
  root.querySelector("#openRegistration")?.addEventListener("click", () => {
    if (loading) return;
    registration = new Registration();
    registering = true;
    render();
    void registration.enter(() => {
      if (registering && !api.currentUser()) render();
    });
  });
  bindLoginPreferences();
  const form = root.querySelector<HTMLFormElement>("#loginForm")!;
  const identity = form.elements.namedItem("identity") as HTMLInputElement;
  const password = form.elements.namedItem("password") as HTMLInputElement;
  const notice = form.querySelector<HTMLElement>("#notice")!;
  const setError = (input: HTMLInputElement, text: string) => {
    input.setAttribute("aria-invalid", String(Boolean(text)));
    const hint = form.querySelector<HTMLElement>(`#${input.name}Error`)!;
    hint.textContent = text;
    hint.hidden = !text;
  };
  form.addEventListener("input", (event) => {
    const input = event.target as HTMLInputElement;
    if (input === identity || input === password) {
      setError(input, "");
      notice.hidden = true;
      message = "";
    }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (loading) return;
    identity.value = identity.value.trim();
    setError(
      identity,
      !identity.value
        ? translate("Kullanıcı adını veya admin e-postanı yaz.")
        : "",
    );
    setError(password, !password.value ? translate("Şifreni yaz.") : "");
    const invalid = form.querySelector<HTMLInputElement>(
      '[aria-invalid="true"]',
    );
    notice.hidden = true;
    if (invalid) {
      invalid.focus();
      return;
    }
    const button = form.querySelector("button")!;
    loading = true;
    form.setAttribute("aria-busy", "true");
    button.disabled = true;
    button.textContent = translate("Giriş yapılıyor…");
    try {
      await api.login(identity.value, password.value);
      await api.accountInfo();
      await refresh();
      message = "";
      loading = false;
      await next();
    } catch (error) {
      if (!api.currentUser()) {
        const credentials =
          error instanceof api.LoginError && [400, 401].includes(error.status);
        const text =
          error instanceof api.LoginError
            ? error.message
            : translate(
                "Bağlantı kurulamadı. İnternet bağlantını kontrol edip yeniden dene.",
              );
        if (credentials) {
          setError(identity, translate("Giriş bilgileri ve şifre eşleşmedi."));
          setError(password, translate("Giriş bilgileri ve şifre eşleşmedi."));
        }
        notice.textContent = text;
        notice.hidden = false;
        notice.focus();
      } else handleError(error);
    } finally {
      loading = false;
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = translate("Giriş yap");
        form.removeAttribute("aria-busy");
      }
    }
  });
}
async function start() {
  render();
  if (!api.currentUser()) return;
  try {
    await api.accountInfo();
    await refresh();
    await next();
  } catch (error) {
    handleError(error);
  }
}
void start();

function bindLoginPreferences() {
  bindLanguage();
  root
    .querySelector<HTMLButtonElement>("[data-action='toggle-theme']")
    ?.addEventListener("click", () => {
      darkMode = !darkMode;
      try {
        localStorage.setItem("vocab-theme", darkMode ? "dark" : "light");
      } catch {}
      render();
    });
}
