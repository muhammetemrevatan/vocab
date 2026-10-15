import "./style.css";
import * as api from "./api";
import type { AnswerInput, AppState, Tab, Word } from "./types";
import { escape, speak } from "./ui";
import * as views from "./views";
const root = document.querySelector<HTMLDivElement>("#app")!;
let view: views.ViewState | null = null;
let message = "";
let loading = false;
let extraQueue: Word[] = [];
let answerRequest: { input: AnswerInput; key: string } | null = null;
let formReturn: Tab = "words";
let hintEditWordId: string | null = null;
let renderGeneration = 0;
let darkMode = false;
try {
  darkMode = localStorage.getItem("vocab-theme") === "dark";
} catch {}
function initial(data: AppState): views.ViewState {
  return {
    data,
    tab: "practice",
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
    editing: null,
    selectedDay: null,
    given: "",
    busy: false,
  };
}
function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Bir hata oluştu. Tekrar deneyebilirsin.";
}
function handleError(error: unknown) {
  message = errorText(error);
  if (error instanceof api.AuthExpiredError) {
    view = null;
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
function render() {
  renderGeneration++;
  document.documentElement.dataset.theme = darkMode ? "dark" : "light";
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", darkMode ? "#12141a" : "#f2f3f7");
  if (!api.currentUser()) {
    loginView();
    return;
  }
  if (!view) {
    root.innerHTML = `<main class="loading-shell"><section class="loading-card" aria-labelledby="loading-title"><div class="loading-brand"><img src="/favicon.svg" alt="" width="48" height="48"><span>Vocab</span></div><div class="loading-copy"><p class="loading-eyebrow">KELİME ÇALIŞMAN</p><h1 id="loading-title">${message ? "Bağlantı kurulamadı" : "Çalışmana hazırlanıyor"}</h1><p id="notice" role="status" class="${message ? "loading-error" : ""}">${message ? escape(message) : "Kelimelerin ve tekrar planın yükleniyor…"}</p></div>${message ? '<button type="button" class="primary-button loading-retry">Yeniden dene</button>' : '<div class="loading-track" role="progressbar" aria-label="Çalışma bilgileri yükleniyor"><span></span></div>'}</section></main>`;
    root
      .querySelector<HTMLButtonElement>(".loading-retry")
      ?.addEventListener("click", () => {
        message = "";
        void start();
      });
    return;
  }
  const content =
    view.tab === "practice"
      ? views.practice(view)
      : view.tab === "add"
        ? views.wordForm(view.editing, hintEditWordId === view.editing?.id)
        : view.tab === "words"
          ? views.wordList(
              view.data.words,
              view.search,
              view.data.wordEditingLocked,
            )
          : view.tab === "stats"
            ? `${views.statsOverview(view.data)}<section class="content-card">${views.statsTable(view.data.dailyStats, view.selectedDay)}</section>`
            : views.guide(view.data);
  root.innerHTML = `<main class="app">${views.header(view.data, darkMode)}${views.tabs(view.tab, view.data.wordEditingLocked)}<section class="page-shell"><div id="notice" class="notice" role="status" ${message ? "" : "hidden"}>${escape(message)}</div>${content}</section></main>`;
  root
    .querySelector<HTMLInputElement>("#desktopBackup")
    ?.addEventListener("change", (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) void importDesktopFile(file);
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
      if (view) view.given = (event.target as HTMLInputElement).value;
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
      if (!view || view.busy) return;
      if (button.dataset.tab === "add" && view.data.wordEditingLocked) return;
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
  root.querySelector<HTMLDialogElement>("#dayDialog")?.showModal();
  if (view.tab === "practice")
    root.querySelector<HTMLInputElement>("#answer")?.focus();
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
      notice.textContent = "JPG, PNG veya WebP görsel seç.";
      input.value = "";
      return false;
    }
    if (file.size > 5 * 1024 * 1024) {
      clearPreview();
      notice.textContent = "Görsel en fazla 5 MB olabilir.";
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
      notice.textContent =
        "Görselin önizlemesi açılamadı. Başka bir dosya seç.";
    };
    preview.src = url;
    drop.classList.add("has-preview");
    form.querySelector<HTMLImageElement>(".image-preview")?.remove();
    notice.textContent = file.name + " seçildi. Kaydettiğinde yüklenecek.";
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
    else notice.textContent = "Görseli kopyala veya indirip yükle.";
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
  for (const element of root.querySelectorAll<HTMLImageElement>(
    "[data-word-image]",
  )) {
    const word = view.data.words.find(
      (item) => item.id === element.dataset.wordImage,
    );
    if (!word) continue;
    try {
      const url = await api.imageUrl(word);
      if (generation === renderGeneration && element.isConnected)
        element.src = url;
    } catch (error) {
      if (error instanceof api.AuthExpiredError) handleError(error);
      else if (element.isConnected) {
        element.hidden = true;
        const label = document.createElement("small");
        label.textContent = "Görsel yüklenemedi.";
        element.after(label);
      }
    }
  }
}
function resetQuestion() {
  if (!view) return;
  view.result = null;
  view.given = "";
  view.hint = false;
  hintEditWordId = null;
  view.context = null;
  view.contextError = "";
  answerRequest = null;
}
async function next() {
  if (!view || loading || view.busy) return;
  loading = true;
  try {
    resetQuestion();
    if (view.extra) {
      if (!extraQueue.length)
        extraQueue = shuffle(view.data.words.filter((word) => word.asked > 0));
      const word = extraQueue.shift();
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
      view.data.study = result.study;
      view.data.wordEditingLocked = result.wordEditingLocked;
      view.question = result.question;
      if (view.question) {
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
    render();
    if (view.question?.direction === "en2tr") speak(view.question.word.en);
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
async function checkAnswer() {
  if (!view?.question || view.busy || loading) return;
  if (view.result) {
    await next();
    return;
  }
  const given = view.given.trim();
  if (!given) return;
  const key = `${view.question.word.id}|${view.question.direction}|${given}|${view.hint}|${Boolean(view.context)}`;
  if (!answerRequest || answerRequest.key !== key)
    answerRequest = {
      key,
      input: {
        requestId: crypto.randomUUID(),
        wordId: view.question.word.id,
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
    const result = await (view.extra
      ? api.extraAnswer(answerRequest.input)
      : api.answer(answerRequest.input));
    if (!view) return;
    view.result = result;
    if (view.extra) view.extraCount++;
    else await refresh();
    speak(view.question!.word.en);
    message = "";
  } catch (error) {
    handleError(error);
  } finally {
    if (view) {
      view.busy = false;
      render();
    }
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
    status.textContent = "İpucu için resim veya İngilizce cümle ekle.";
    return;
  }
  if (image instanceof File && image.size > 5 * 1024 * 1024) {
    status.textContent = "Resim en fazla 5 MB olabilir.";
    return;
  }
  const submit = form.querySelector<HTMLButtonElement>(
    "button[type=submit], .form-actions .primary",
  )!;
  view.busy = true;
  submit.disabled = true;
  try {
    const saved = await api.saveWord({
      id: view.editing?.id,
      en: String(data.get("en")).trim(),
      tr: String(data.get("tr")).trim(),
      sentence: String(data.get("sentence")).trim(),
    });
    view.editing = saved;
    if (image instanceof File && image.size > 0) {
      try {
        await api.uploadImage(saved.id, image);
      } catch (error) {
        status.textContent = `Kelime kaydedildi ancak resim yüklenemedi: ${errorText(error)}. Kaydet ile resmi tekrar deneyebilirsin.`;
        return;
      }
    }
    await refresh();
    const updated =
      view.data.words.find((word) => word.id === saved.id) ?? saved;
    if (view.question?.word.id === saved.id) view.question.word = updated;
    const revealHint =
      hintEditWordId === saved.id && Boolean(updated.sentence || updated.image);
    if (revealHint) view.hint = true;
    hintEditWordId = null;
    view.editing = null;
    view.tab = formReturn;
    message = "Kelime kaydedildi.";
    view.busy = false;
    render();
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
    status.textContent = "Önce İngilizce kelimeyi yaz.";
    return;
  }
  button.disabled = true;
  const original = button.textContent;
  button.textContent = "AI hazırlıyor…";
  try {
    const suggestion = await api.generateWord(word, view?.editing?.id);
    if (!form.isConnected) return;
    (form.elements.namedItem("tr") as HTMLInputElement).value =
      suggestion.meanings.join(" / ");
    (form.elements.namedItem("sentence") as HTMLTextAreaElement).value =
      suggestion.sentence;
    status.textContent =
      "AI önerisi eklendi. Kaydetmeden önce kontrol edebilirsin.";
  } catch (error) {
    if (error instanceof api.AuthExpiredError) handleError(error);
    else if (status.isConnected) status.textContent = errorText(error);
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}
async function action(button: HTMLButtonElement) {
  if (!view || view.busy || loading) return;
  const name = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (name === "logout") {
      api.logout();
      view = null;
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
    if (name === "next") return await next();
    if (name === "stats") {
      view.tab = "stats";
      render();
      return;
    }
    if (name === "start-extra") {
      if (view.data.wordEditingLocked) {
        message = "Ek çalışmadan önce günlük alıştırmayı iki yönde tamamla.";
        render();
        return;
      }
      const studied = view.data.words.filter((word) => word.asked > 0);
      if (!studied.length) {
        message = "Ek çalışma için önce kelime çalışmalısın.";
        render();
        return;
      }
      view.extra = true;
      view.extraCount = 0;
      extraQueue = shuffle(studied);
      await next();
      return;
    }
    if (name === "stop-extra") {
      view.extra = false;
      extraQueue = [];
      await refresh();
      await next();
      return;
    }
    if (name === "hint" && view.question) {
      const word = view.question.word;
      if (!word.image && !word.sentence?.trim() && !view.context) {
        if (!view.result) {
          const key = `${word.id}|${view.question.direction}|missing-hint`;
          if (!answerRequest || answerRequest.key !== key) {
            answerRequest = {
              key,
              input: {
                requestId: crypto.randomUUID(),
                wordId: word.id,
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
              ? api.extraAnswer(answerRequest.input)
              : api.answer(answerRequest.input));
            if (view.extra) view.extraCount++;
            else await refresh();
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
          ? "Bu ek çalışma cevabı yanlış sayıldı. İstatistiklerin değişmedi."
          : "İpucu bulunmadığı için cevap yanlış olarak kaydedildi. Şimdi bu kelimeye ipucu ekleyebilirsin.";
        render();
        return;
      }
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
      button.textContent = "Cümle hazırlanıyor…";
      const questionId = view.question.word.id;
      try {
        const context = await api.generateContext(questionId);
        if (view.question.word.id !== questionId) return;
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
          view.contextError = `Cümle oluşturma başarısız: ${errorText(error)}`;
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
        if (notice) notice.textContent = "Önce İngilizce kelimeyi yaz.";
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
        message =
          "Günlük alıştırma sürerken yalnızca İpucu göster üzerinden ipucusuz kelimeyi düzenleyebilirsin.";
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
        message =
          "Kelime düzenlemek için önce günlük alıştırmayı iki yönde tamamla.";
        render();
        return;
      }
      hintEditWordId = null;
      view.editing = view.data.words.find((word) => word.id === id) ?? null;
      formReturn = "words";
      view.tab = "add";
      render();
      return;
    }
    if (name === "cancel-edit") {
      hintEditWordId = null;
      view.editing = null;
      view.tab = formReturn;
      render();
      return;
    }
    if (
      name === "delete" &&
      id &&
      confirm("Bu kelimeyi silmek istiyor musun?")
    ) {
      button.disabled = true;
      await api.removeWord(id);
      await refresh();
      if (view.question?.word.id === id) view.question = null;
      render();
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
    if (name === "clear-search") {
      view.search = "";
      render();
      root.querySelector<HTMLInputElement>("#search")?.focus();
      return;
    }
    if (name === "day-words") {
      view.selectedDay =
        view.data.dailyStats.find((day) => day.date === button.dataset.date) ??
        null;
      render();
      return;
    }
    if (name === "close-day") {
      view.selectedDay = null;
      render();
    }
  } catch (error) {
    button.disabled = false;
    handleError(error);
  }
}
async function importDesktopFile(file: File) {
  if (!view || view.busy || loading) return;
  if (file.size > 32 * 1024 * 1024) {
    message = "JSON dosyası en fazla 32 MB olabilir.";
    render();
    return;
  }
  view.busy = true;
  message = "Masaüstü verilerin taşınıyor; bu sayfayı açık tut.";
  render();
  try {
    const result = await api.importDesktop(file);
    await refresh();
    view.tab = "stats";
    message = `${result.alreadyImported ? "Bu dosya zaten taşınmıştı." : "Taşıma tamamlandı."} ${result.words} kelime, ${result.days} günlük kayıt ve ${result.images} görsel hesabında.`;
  } catch (error) {
    message = errorText(error);
  } finally {
    if (view) view.busy = false;
    render();
  }
}
function loginView() {
  root.innerHTML = `<main class="login-shell"><button type="button" class="icon-button login-theme" data-action="toggle-theme" aria-label="Temayı değiştir">${darkMode ? "☼" : "☾"}</button><section class="login"><div class="brand-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M7 9h10M7 13h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div><h1>Vocab</h1><p>Kelime çalışmana giriş yap</p><form id="loginForm"><label>E-posta<input name="email" type="email" required autocomplete="username"></label><label>Şifre<input name="password" type="password" required autocomplete="current-password"></label><button class="primary-button">Giriş yap</button><p id="notice" class="error" role="status">${escape(message)}</p></form></section></main>`;
  root
    .querySelector<HTMLButtonElement>("[data-action='toggle-theme']")
    ?.addEventListener("click", () => {
      darkMode = !darkMode;
      try {
        localStorage.setItem("vocab-theme", darkMode ? "dark" : "light");
      } catch {}
      render();
    });
  root
    .querySelector<HTMLFormElement>("#loginForm")!
    .addEventListener("submit", async (event) => {
      event.preventDefault();
      if (loading) return;
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const button = form.querySelector("button")!;
      loading = true;
      button.disabled = true;
      try {
        await api.login(
          String(data.get("email")),
          String(data.get("password")),
        );
        await refresh();
        message = "";
        loading = false;
        await next();
      } catch (error) {
        handleError(error);
      } finally {
        loading = false;
        if (button.isConnected) button.disabled = false;
      }
    });
}
async function start() {
  render();
  if (!api.currentUser()) return;
  try {
    await refresh();
    await next();
  } catch (error) {
    handleError(error);
  }
}
void start();
