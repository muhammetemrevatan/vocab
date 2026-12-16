import * as api from "./api.ts";
import { registerTranslations, translate } from "./i18n.ts";
import { recordAnswer } from "./record-answer.ts";
import type { Direction } from "./types";

registerTranslations({
  "Türkçe cevap ver": "Answer in Turkish",
  "İngilizce cevap ver": "Answer in English",
  "Ses Cloudflare’da yazıya çevrilir.": "Cloudflare transcribes your audio.",
  "Mikrofon hazırlanıyor…": "Preparing microphone…",
  "Türkçe dinliyorum…": "Listening in Turkish…",
  "İngilizce dinliyorum…": "Listening in English…",
  "Kaydı bitir": "Finish recording",
  "İptal et": "Cancel",
  "Yazıya çevriliyor…": "Transcribing…",
  "Seslendirme bitince dinleyeceğim.": "Listening will start after playback.",
  "Devam etmek için mikrofona dokun.": "Tap the microphone to continue.",
  "Sesini anlayamadım. Tekrar dene.": "I couldn’t hear an answer. Try again.",
  "Mikrofon izni gerekiyor. Tarayıcı ayarlarını kontrol et.":
    "Allow microphone access in your browser settings.",
  "Mikrofon açılamadı. Cihazını kontrol et.":
    "Microphone unavailable. Check your device.",
  "Geçersiz ses kaydı.": "Invalid recording.",
  "Sesli cevap şu anda kullanılamıyor.":
    "Voice input is currently unavailable.",
  "Çok fazla sesli deneme yaptın. Biraz bekleyip tekrar dene.":
    "Too many voice attempts. Wait a moment and try again.",
  "Ses yazıya çevrilemedi. Tekrar dene veya cevabını yaz.":
    "Couldn’t transcribe audio. Try again or type your answer.",
});

export function transcriptForInput(text: string, sentence: boolean) {
  const value = text.trim().replace(/[’‘]/g, "'");
  return sentence ? value : value.replace(/[.!?…]+$/u, "").trim();
}

const microphoneIcon = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg>`;

export function canRecordVoice() {
  return typeof window !== "undefined" && Boolean(
    window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function" &&
    window.AudioWorkletNode && window.AudioContext && window.OfflineAudioContext,
  );
}

export function bindVoice(
  root: HTMLElement,
  direction: Direction,
  onAuthError: (error: unknown) => void,
  options: {
    context?: AudioContext;
    listen?: boolean;
    onTranscript?: (text: string) => void;
  } = {},
) {
  const field = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    "#answer, #phraseAnswer, #sentenceAnswer, #grammarAnswer",
  );
  if (
    !field ||
    field.readOnly ||
    field.disabled ||
    !canRecordVoice()
  )
    return;
  const sentence = field instanceof HTMLTextAreaElement;
  const language = !sentence && direction === "en2tr" ? "tr" : "en";
  const label = translate(
    language === "tr" ? "Türkçe cevap ver" : "İngilizce cevap ver",
  );
  const wrapper = document.createElement("div");
  wrapper.className = "voice-field";
  const mic = document.createElement("button");
  mic.type = "button";
  mic.className = "voice-button";
  mic.innerHTML = microphoneIcon;
  const status = document.createElement("div");
  status.className = "voice-status";
  status.setAttribute("role", "status");
  field.before(wrapper);
  wrapper.append(field, mic);
  wrapper.after(status);

  let active: AbortController | undefined;
  let pendingStart: number | undefined;
  let finish: (() => void) | undefined;
  function display(action: string, message: string, recording = false) {
    mic.title = action;
    mic.setAttribute("aria-label", action);
    mic.classList.toggle("listening", recording);
    status.textContent = message;
  }
  const reset = (notice = "") => {
    window.clearTimeout(pendingStart);
    pendingStart = undefined;
    finish = undefined;
    active?.abort();
    active = undefined;
    display(
      label,
      notice || label + " · " + translate("Ses Cloudflare’da yazıya çevrilir."),
    );
  };
  reset();
  const cancel = () => {
    if (active || pendingStart !== undefined) reset();
  };
  const hide = () => {
    if (document.hidden) cancel();
  };
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", cancel);
  window.addEventListener("vocab-playback", cancel);
  field.addEventListener("input", cancel);
  const beforeSubmit = (event: SubmitEvent) => {
    // Enter during a retry must never submit the previous transcription.
    if (active && options.onTranscript) {
      event.preventDefault();
      event.stopImmediatePropagation();
      finish?.();
      return;
    }
    cancel();
  };
  field.form?.addEventListener("submit", beforeSubmit, true);
  async function listen() {
    if (document.hidden || !field?.isConnected || mic.disabled) return;
    window.clearTimeout(pendingStart);
    pendingStart = undefined;
    if (finish) {
      finish();
      return;
    }
    if (active) {
      reset();
      return;
    }
    window.speechSynthesis?.cancel();
    const session = new AbortController();
    active = session;
    const { signal } = session;
    const initialUser = api.currentUser()?.id;
    let sending = false;
    display(translate("İptal et"), translate("Mikrofon hazırlanıyor…"));
    try {
      const audio = await recordAnswer(signal, (stop) => {
        finish = stop;
        display(
          translate("Kaydı bitir"),
          translate(
            language === "tr" ? "Türkçe dinliyorum…" : "İngilizce dinliyorum…",
          ),
          true,
        );
      }, options.context);
      if (
        signal.aborted ||
        document.hidden ||
        !field.isConnected ||
        initialUser !== api.currentUser()?.id
      )
        return;
      finish = undefined;
      sending = true;
      display(translate("İptal et"), translate("Yazıya çevriliyor…"));
      const result = await api.transcribe(audio, language, signal);
      if (
        signal.aborted ||
        document.hidden ||
        !field.isConnected ||
        initialUser !== api.currentUser()?.id
      )
        return;
      const text = transcriptForInput(result.text, sentence);
      if (!text) {
        reset(translate("Sesini anlayamadım. Tekrar dene."));
        return;
      }
      reset();
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      if (!window.matchMedia("(pointer: coarse)").matches)
        field.focus({ preventScroll: true });
      options.onTranscript?.(text);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof api.AuthExpiredError) {
        onAuthError(error);
        return;
      }
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        reset(
          translate("Mikrofon izni gerekiyor. Tarayıcı ayarlarını kontrol et."),
        );
      } else if (
        error instanceof Error &&
        error.name === "Error" &&
        (sending ||
          error.message === translate("Sesini anlayamadım. Tekrar dene."))
      ) {
        reset(error.message);
      } else {
        reset(
          translate(
            sending
              ? "Ses yazıya çevrilemedi. Tekrar dene veya cevabını yaz."
              : "Mikrofon açılamadı. Cihazını kontrol et.",
          ),
        );
      }
    } finally {
      if (active === session) reset();
    }
  }
  mic.addEventListener("click", listen);
  if (options.listen && !field.value && !document.hidden) {
    const deadline = Date.now() + 15000;
    const afterPlayback = () => {
      if (document.hidden || !field.isConnected || field.value || mic.disabled) return;
      if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) {
        if (Date.now() >= deadline) {
          reset(translate("Devam etmek için mikrofona dokun."));
          return;
        }
        display(label, translate("Seslendirme bitince dinleyeceğim."));
        pendingStart = window.setTimeout(afterPlayback, 100);
        return;
      }
      void listen();
    };
    pendingStart = window.setTimeout(afterPlayback, 150);
  }
  return () => {
    mic.disabled = true;
    cancel();
    field.removeEventListener("input", cancel);
    field.form?.removeEventListener("submit", beforeSubmit, true);
    mic.removeEventListener("click", listen);
    document.removeEventListener("visibilitychange", hide);
    window.removeEventListener("pagehide", cancel);
    window.removeEventListener("vocab-playback", cancel);
  };
}
