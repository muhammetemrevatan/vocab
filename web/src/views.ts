import { profileMenu } from "./accounts.ts";
import { practiceIntro } from "./practice-intro.ts";
import { html, translate, getLanguage, locale } from "./i18n.ts";
import { matchingWords, paginate, pageNavigation, wordFilterBar, type WordFilter } from "./pagination.ts";
import type {
  StatisticsKind,
  AppState,
  AnswerResult,
  ContextPack,
  Daily,
  Question,
  Tab,
  Word,
} from "./types";
import { date, escape, markedSentence, percent } from "./ui.ts";
export type ViewState = {
  data: AppState;
  tab: Tab;
  direction: string;
  question: Question | null;
  result: AnswerResult | null;
  hint: boolean;
  context: ContextPack | null;
  contextIndex: number;
  contextError: string;
  mnemonicDraft?: string;
  mnemonicPending?: boolean;
  mnemonicError?: string;
  speakingMode?: "off" | "confirm" | "auto";
  voiceReview?: boolean;
  extra: boolean;
  hard?: boolean;
  extraPoolSize?: number;
  extraRemaining?: number;
  extraCount: number;
  search: string;
  wordFilters: WordFilter[];
  editing: Word | null;
  selectedDay: Daily | null;
  given: string;
  spellingWarning?: string;
  busy: boolean;
};
const button = (
  action: string,
  label: string,
  style = "secondary",
  attributes = "",
) => {
  const styles: Record<string, string> = {
    secondary: "neutral-button",
    primary: "primary-button",
    logout: "logout-button",
    speaker: "small-icon",
    "text-button": "text-button",
    "dialog-close": "small-icon dialog-close",
  };
  const className = style
    .split(" ")
    .filter(Boolean)
    .map((name) => styles[name] ?? name)
    .join(" ");
  return html`<button type="button" class="${className}" data-action="${action}" ${attributes}>${label}</button>`;
};
export function header(
  data: AppState,
  darkMode = false,
  user: { role?: string; avatar_id?: string } | null = null,
) {
  const correct = data.words.reduce((sum, word) => sum + word.correct, 0);
  const asked = data.words.reduce((sum, word) => sum + word.asked, 0);
  const chip = (value: unknown, title: string) =>
    html`<span class="chip"><b>${escape(value)}</b> ${title}</span>`;
  const themeIcon = darkMode
    ? translate(
        '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
      )
    : translate(
        '<path d="M20.5 15.2A8.8 8.8 0 0 1 8.8 3.5 8.9 8.9 0 1 0 20.5 15.2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
      );
  return html`<header class="topbar"><a class="brand" href="#" aria-label="Vocab ana sayfa"><span class="brand-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M7 9h10M7 13h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span><span>Vocab</span></a><div class="header-metrics">${chip(data.words.length, translate("kelime"))}${chip(percent(correct, asked), translate("başarı"))}</div><div class="header-actions"><select id="language" class="filter-button language-select" aria-label="Dil"><option value="en" ${getLanguage() === "en" ? "selected" : ""}>English</option><option value="tr" ${getLanguage() === "tr" ? "selected" : ""}>${"Türkçe"}</option></select><button type="button" class="icon-button" data-action="toggle-theme" aria-label="${darkMode ? translate("Açık temaya geç") : translate("Koyu temaya geç")}"><svg viewBox="0 0 24 24" aria-hidden="true">${themeIcon}</svg></button>${profileMenu(user, data.wordEditingLocked)}</div></header>`;
}
export function tabs(tab: Tab, editingLocked = false) {
  const items: [Tab, string][] = [
    ["practice", translate("Alıştırma")],
    ["phrases", translate("Kalıp alıştırması")],
    ["sentences", translate("Cümle alıştırması")],
    ["grammar", translate("Gramer alıştırması")],
  ];
  return html`<nav class="main-nav" aria-label="Sayfalar">${items.map(([id, title]) => html`<button data-tab="${id}" class="nav-button" ${id === "add" && editingLocked ? translate('disabled title="Önce günlük alıştırmayı iki yönde tamamla"') : ""} ${tab === id ? 'aria-current="page"' : ""}>${title}</button>`).join("")}</nav>`;
}
function shiftDay(value: string, amount: number) {
  const [year, month, day] = value.split("-").map(Number);
  const dateValue = new Date(Date.UTC(year!, month! - 1, day! + amount));
  return dateValue.toISOString().slice(0, 10);
}
function streakFreezeNotice(data: AppState) {
  if (!data.frozenStreakDays?.length || !data.frozenStreakDays.includes(shiftDay(data.study.day, -1))) return "";
  return html`<p class="notice streak-freeze-notice" role="status">❄ Dünkü serin donduruldu.</p>`;
}

function streakCalendar(data: AppState) {
  const studied = new Set(data.dailyStats.filter((day) => day.correct + day.incorrect > 0).map((day) => day.date));
  const frozen = new Set(data.frozenStreakDays ?? []);
  const dates = Array.from({ length: 7 }, (_, index) => shiftDay(data.study.day, index - 6));
  return html`<div class="streak-days" role="group" aria-label="Son yedi gün">${dates.map((day) => {
    const status = studied.has(day) ? "active" : frozen.has(day) ? "frozen" : "";
    const label = translate(status === "active" ? "Çalışıldı" : status === "frozen" ? "Donduruldu" : "Çalışılmadı");
    const dayLabel = escape(`${date(day)} · ${label}`);
    return html`<span class="${status}" role="img" aria-label="${dayLabel}" title="${dayLabel}">${status === "frozen" ? "❄" : Number(day.slice(-2))}</span>`;
  }).join("")}</div>${dates.some((day) => frozen.has(day)) ? html`<p class="streak-note streak-frozen-label">❄ Donduruldu</p>` : ""}`;
}

function streakCard(data: AppState, goal?: number) {
  if (!data.study.day) return "";
  return html`<article class="streak-card"><div class="streak-head"><p class="streak-title">Öğrenme serisi</p><strong class="streak-count">${data.learningStreak ?? "—"} gün</strong></div>${streakCalendar(data)}${goal == null ? "" : html`<p class="streak-note">Günlük hedefin <strong>${goal}%</strong> tamamlandı</p>`}</article>`;
}

function historyDate(day: Daily | string) {
  return typeof day === "string" ? day : day.date;
}

export function statisticsRows(days: Daily[], kind: StatisticsKind, frozenDays?: string[]): (Daily | string)[] {
  if (kind !== "words" || !frozenDays?.length) return days;
  const frozen = new Set(frozenDays);
  return [...days.filter((day) => !frozen.has(day.date)), ...frozen]
    .sort((a, b) => historyDate(b).localeCompare(historyDate(a)));
}

function memoryCard(view: ViewState, word: Word) {
  if (!view.result || view.result.correct || (view.extra && !word.mnemonic)) return "";
  const editing = view.mnemonicDraft !== undefined;
  let content = "";
  if (view.mnemonicPending) {
    content = html`<p role="status">${translate(editing ? "Kaydediliyor…" : "Çağrışım hazırlanıyor…")}</p>`;
  } else if (editing) {
    content = html`<textarea id="mnemonicDraft" rows="3" maxlength="240" aria-labelledby="memoryTitle">${escape(view.mnemonicDraft ?? "")}</textarea>
      <div class="memory-actions">${button("mnemonic-save", translate("Kaydet"), "secondary compact")}${button("mnemonic-cancel", translate("Vazgeç"), "text-button")}</div>`;
  } else if (word.mnemonic) {
    content = html`<p>${escape(word.mnemonic)}</p>${view.extra ? "" : button("mnemonic-edit", translate("Düzenle"), "text-button")}`;
  } else {
    content = html`<div class="memory-actions">${button("mnemonic-ai", translate("AI ile çağrışım oluştur"), "secondary compact")}${button("mnemonic-edit", translate("Kendim yazacağım"), "text-button")}</div>`;
  }
  return html`<aside class="memory-card" aria-labelledby="memoryTitle"><strong id="memoryTitle">Hafıza çağrışımı</strong>${content}${view.mnemonicError ? html`<p role="alert" class="error">${escape(view.mnemonicError)}</p>` : ""}</aside>`;
}

function speakingControls(view: ViewState) {
  if (!view.data.speechEnabled || !view.speakingMode) return "";
  const mode = view.speakingMode;
  return html`<label class="speaking-mode" data-mode="${mode}">
    <span>Konuşma modu</span>
    <select id="speakingMode" aria-label="Konuşma modu" ${view.busy ? "disabled" : ""}>
      <option value="off" ${mode === "off" ? "selected" : ""}>Kapalı</option>
      <option value="confirm" ${mode === "confirm" ? "selected" : ""}>Enter ile onayla</option>
      <option value="auto" ${mode === "auto" ? "selected" : ""}>Otomatik geçiş</option>
    </select>
  </label>`;
}

export function practice(view: ViewState) {
  const { question, result, hint, context, contextIndex, extra, busy } = view;
  const intro = practiceIntro(
    "KELİME ALIŞTIRMASI",
    extra ? "Ek kelime çalışman" : "Günlük kelime çalışman",
    "İki çeviri yönünde kelimelerini çalış ve ilerlemeni takip et.",
  ) + (extra ? "" : streakFreezeNotice(view.data));
  if (!question) {
    const today = view.data.dailyStats.find(
      (day) => day.date === view.data.study.day,
    );
    const answers = (today?.correct ?? 0) + (today?.incorrect ?? 0);
    const count = new Set([
      ...(today?.oldIds ?? []),
      ...(today?.newWords ?? []).map((word) => word.id),
    ]).size;
    const tomorrow = view.data.tomorrow;
    const forecast = tomorrow
      ? html`<p>Yarın (${date(tomorrow.day)}): ${tomorrow.reviewCount} farklı kelime tekrarı · Tahmini ${tomorrow.newLimit} yeni kelime.<br><small>Önce tekrarlar tamamlanacak. Tahmin mevcut kayıtlara dayanır; cevaplarınla değişebilir.</small></p>`
      : "";
    return html`${intro}<section class="completion-card"><p class="eyebrow">${extra ? translate("SERBEST PRATİK") : translate("BUGÜNÜN ÖZETİ")}</p><h2 class="page-heading">${extra ? translate(view.hard ? "Zor kelime alıştırması tamamlandı." : "Ek çalışma tamamlandı.") : translate("Bugünkü çalışma tamamlandı.")}</h2>${extra ? html`<p>${view.extraCount} cevap verdin. Serbest pratik, günlük istatistikleri ve tekrar planını değiştirmez.</p>` : html`<p>Bugün ${count} farklı kelime çalıştın (${answers} cevap).</p><div class="completion-stats"><span>Doğru<strong>${today?.correct ?? 0}</strong></span><span>Yanlış<strong>${today?.incorrect ?? 0}</strong></span><span>Başarı<strong>${percent(today?.correct ?? 0, answers)}</strong></span><span>Yeni kelime<strong>${(today?.newWords ?? []).length}</strong></span></div><p>Yeni kelime sınırı: ${view.data.study.newLimit}/gün</p>${forecast}`}${button("start-extra", translate("Ek çalışmaya başla"), "primary", view.data.practice?.canStartExtra ? "" : "disabled")}${!extra && !view.data.wordEditingLocked ? button("start-hard", translate("Zor kelime alıştırması"), "secondary", view.data.practice?.canStartHard ? "" : "disabled") : ""}${button("stats", translate("İstatistik"))}</section>`;
  }
  const word = question.word;
  const englishPrompt = question.direction === "en2tr";
  const example = context?.examples[contextIndex];
  const hide = !englishPrompt && !result;
  const voiceNotice = view.voiceReview && !result
    ? html`<p id="voiceReview" role="status">Eşleşmedi. Henüz kaydedilmedi. Metni düzelt, tekrar söyle veya onayla.</p>`
    : "";
  const sentence = example?.sentence || word.sentence;
  const spellingWarning =
    !result && view.spellingWarning === view.given.trim()
      ? html`<aside id="spelling-warning" class="spelling-warning" role="status" aria-live="polite"><p>Küçük bir yazım hatası olabilir. Cevabını kontrol et. Henüz doğru veya yanlış kaydedilmedi.</p>${button("confirm-spelling", translate("Yazdığım cevabı değerlendir"))}</aside>`
      : "";
  const answerFeedback = result
    ? html`<div class="feedback ${result.correct ? "good" : "bad"}">${result.correct ? translate("✓ Doğru!") : html`✕ Yanlış. Doğrusu: ${escape(result.expected)}`}${!extra && result.word?.knownOnFirstAnswer && result.word.asked === 1 ? html`<p>${translate("İlk denemede desteksiz bildin. Bugün bir yeni kelime hakkı daha kazandın.")}</p>` : ""}${result.pairedWrong ? html`<p class="paired-wrong-note">Yeni kelimenin ilk cevabı yanlış olduğu için iki yön de yanlış kaydedildi.</p>` : ""}<div class="feedback-meanings">Anlamlar: ${escape(word.tr)}</div>${example ? html`<small>Bu cümlede: ${escape(example.meanings.join(" / "))}</small>` : ""}</div>`
    : "";
  const retryNote = result?.smartGap && !extra
    ? html`<small class="smart-gap">${result.smartGap === 3 ? translate("Yaklaşık 3 cevap sonra yeniden deneyeceksin.") : html`Yeterli soru kalırsa ${result.smartGap} cevap sonra yeniden deneyeceksin.`}</small>`
    : "";
  const feedback = answerFeedback + retryNote + memoryCard(view, word);
  const editExample = !extra && question.canEditExample
    ? html`<div class="card-example">${button("card-example", translate(word.sentence ? "Örnek cümleyi düzenle" : "Örnek cümle ekle"), "text-button")}${!result ? translate("<small>Cevaplamadan önce örneği görmek veya kaydetmek ipucu sayılır.</small>") : ""}</div>`
    : "";
  const sentenceVisible = Boolean(example || hint || result);
  const remaining = extra
    ? (view.extraRemaining ?? Math.max(0, (view.extraPoolSize ?? 0) - view.extraCount))
    : (view.data.practice?.remaining ?? "—");
  const goal = view.data.study.newLimit
    ? Math.min(
        100,
        Math.round(
          (view.data.study.introduced / view.data.study.newLimit) * 100,
        ),
      )
    : 0;
  const answerLabel = englishPrompt
    ? translate("Türkçe karşılığı")
    : translate("İngilizce karşılığı");
  return html`${intro}<section class="practice-layout"><aside class="sidebar" aria-label="Çalışma özeti"><article class="remaining-card"><p class="eyebrow">KALAN</p><strong class="remaining-number">${remaining}</strong><p class="remaining-caption">kelime · ${extra ? translate(view.hard ? "Zor kelime alıştırması" : "Ek çalışma") : translate("Bugünkü çalışma")}</p></article><article class="stat-card"><div class="stat-row"><span>Toplam kelime</span><strong>${view.data.words.length.toLocaleString(locale())}</strong></div><div class="stat-row"><span>Başarı</span><strong>${percent(
    view.data.words.reduce((sum, item) => sum + item.correct, 0),
    view.data.words.reduce((sum, item) => sum + item.asked, 0),
  )}</strong></div><div class="stat-row"><span>Öğrenildi</span><strong>${view.data.words.filter((item) => item.learned).length}</strong></div></article>${streakCard(view.data, goal)}</aside><div class="study-column"><div class="work-toolbar"><span class="direction-toggle"><span>EN</span><span class="swap">⇄</span><span>TR</span></span><select id="direction" class="filter-button" aria-label="Soru yönü"><option value="mixed" ${view.direction === "mixed" ? "selected" : ""}>Karışık</option><option value="en2tr" ${view.direction === "en2tr" ? "selected" : ""}>İngilizce → Türkçe</option><option value="tr2en" ${view.direction === "tr2en" ? "selected" : ""}>Türkçe → İngilizce</option></select>${speakingControls(view)}</div><article class="practice-card${result ? result.correct ? " answer-correct" : " answer-incorrect" : ""}"><p class="practice-direction">${englishPrompt ? translate("İngilizce → Türkçe") : translate("Türkçe → İngilizce")}</p>${extra ? html`<p class="extra-status">${translate(view.hard ? "Zor kelime alıştırması" : "Ek çalışma")} · ${view.extraCount} cevap · puan ve tekrar planı etkilenmez</p>` : ""}<div class="word-display ${example ? "context-prompt" : ""}">${example ? markedSentence(example.sentence, word.en, false) : escape(englishPrompt ? word.en : word.tr)}</div>${englishPrompt || result ? button("speak-word", "🔊", "speaker", translate('aria-label="İngilizce kelimeyi dinle"')) : ""}${example ? translate('<p class="context-label">Koyu kelimenin Türkçe karşılığını yaz.</p>') : ""}<div class="answer-area"><label class="answer-label" for="answer">${answerLabel}</label><form id="answerForm"><input class="answer-input" id="answer" name="given" autocomplete="off" placeholder="Karşılığını yaz..." aria-label="Cevabın" value="${escape(view.given)}" ${spellingWarning ? 'aria-invalid="spelling" aria-describedby="spelling-warning"' : ""} ${result || busy ? "readonly" : ""}><div class="answer-actions"><button class="primary-button" ${busy ? "disabled" : ""}>${result ? translate("Sonraki kelime") : busy ? translate("Kontrol ediliyor…") : translate(view.voiceReview ? "Cevabı onayla" : "Kontrol et")}</button>${!result ? button("hint", hint ? translate("İpucu açık") : translate("İpucu göster")) : ""}<p class="keyboard-hint">${translate(result ? "Sonraki kelime için Enter" : "Enter ile kontrol et")}</p></div></form>${voiceNotice}${spellingWarning}${feedback}${editExample}</div>${!result && englishPrompt && question.contextEligible && !context && !extra ? html`<div class="context-offer"><p>Bu kelimede zorlandın. Cümle desteği ekleyelim mi?</p>${button("context", view.contextError ? translate("↻ Tekrar dene") : translate("Cümle desteği ekle"), "neutral-button")}${view.contextError ? html`<p class="error">${escape(view.contextError)}</p>` : ""}<small>Cümle desteğiyle doğru cevap destekli olarak kaydedilir.</small></div>` : ""}${sentenceVisible && (sentence || word.image || (result && !result.correct)) ? html`<div class="sentence">${word.image ? html`<img class="word-image" data-word-image="${escape(word.id)}" alt="${escape(word.en)} görseli">` : ""}${sentence && !example ? html`<p>${markedSentence(sentence, word.en, hide)}</p>` : ""}${sentence && !hide ? button("speak-sentence", translate("🔊 Cümleyi dinle")) : ""}${hide && sentence ? translate("<small>Cevabı açıklamamak için seslendirme, cevap verdikten sonra açılır.</small>") : ""}${!sentence && !word.image ? translate("<p>Bu kelime için henüz resim veya cümle eklenmedi.</p>") : ""}${!extra && question.canEditExample && (!result || result.correct) ? "" : button("edit-current", sentence || word.image ? translate("Resmi veya cümleyi düzenle") : translate("Resim veya cümle ekle"), "text-button")}</div>` : ""}</article><div class="practice-footer"><p class="practice-note">${extra ? translate("Serbest pratik: cevaplar istatistiklerini ve tekrar planını etkilemez.") : translate("Yanlış kelimeler daha kısa aralıklarla tekrar gelir.")}</p>${extra ? button("stop-extra", translate(view.hard ? "Zor kelime alıştırmasını bitir" : "Ek çalışmayı bitir"), "outline-button") : ""}</div></div></section>`;
}
export function wordForm(editing: Word | null, addingHint = false) {
  return html`<header class="page-intro"><h1 class="page-heading">${addingHint ? translate("İpucu ekle") : editing ? translate("Kelimeyi düzenle") : translate("Kelime ekle")}</h1><p class="page-subtitle">${addingHint ? translate("Bu kelime için resim veya İngilizce cümle ekle. Kaydettikten sonra soruya döneceksin.") : translate("Kelime anlamını, cümlesini ve görselini hesabına kaydet.")}</p></header><form id="wordForm" class="content-card content-grid"><div class="form-grid"><label class="field">İngilizce kelime<input name="en" maxlength="100" required value="${escape(editing?.en ?? "")}" placeholder="Örn. curious"></label><label class="field">Türkçe karşılığı<input name="tr" maxlength="800" required value="${escape(editing?.tr ?? "")}" placeholder="meraklı"><span class="field-hint">Birden fazla anlamı virgül veya / ile ayırabilirsin.</span></label><label class="field">İngilizce örnek cümle<textarea name="sentence" maxlength="800" placeholder="She is curious about the world.">${escape(editing?.sentence ?? "")}</textarea><span class="field-hint">İsteğe bağlı · Kelimeyi cümle içinde hatırlamana yardımcı olur.</span></label><label class="field" for="sentenceTr">Türkçe cümle<textarea id="sentenceTr" name="sentenceTr" maxlength="2000" rows="3" placeholder="${translate("İngilizce cümlenin Türkçe çevirisini yaz…")}">${escape(editing?.sentenceTr ?? "")}</textarea><span class="field-hint">Cümle alıştırması için İngilizce örneğin tam Türkçe çevirisi.</span></label><p id="formNotice" role="status" class="form-notice"></p><div class="form-actions">${button("cancel-edit", translate("Vazgeç"))}<button type="submit" class="primary-button">${editing ? translate("Kaydet") : translate("Kelimeyi ekle")}</button></div></div><aside class="form-grid"><label class="upload-box"><input name="image" type="file" accept="image/jpeg,image/png,image/webp"><span class="upload-placeholder"><span class="upload-icon">＋</span><p>Kelime için görsel ekle</p><small>JPG, PNG veya WebP · En fazla 5 MB</small></span><img class="upload-preview" alt="Seçilen görselin önizlemesi"></label><p id="imageNotice" class="upload-hint" role="status">Dosya seç, sürükle veya kopyaladığın görseli yapıştır.</p><div class="image-search-row">${button("image-search", translate("Google görsel ara ↗"), "secondary image-search-button")}<small>Bulduğun görseli kopyalayıp buraya yapıştır veya indirip yükle.</small></div>${editing?.image ? html`<img class="image-preview" data-word-image="${escape(editing.id)}" alt="Mevcut görsel">` : ""}<article class="ai-card"><h3>AI ile destekle</h3><p>Kelime için Türkçe anlam ve basit bir İngilizce cümle önerisi al.</p>${button("ai-word", translate("✦ AI ile öner"))}</article></aside></form>`;
}
// Matches intervals in server/review.go. Actual review dates may be capped.


function reviewButton(word: Word) {
  const label = translate("Tekrar aşamaları");
  return button(
    "review-stages",
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 19h18M5 15v-3m7 3V8m7 7V4" stroke-width="3"/></svg>',
    "small-icon",
    html`data-id="${escape(word.id)}" aria-haspopup="dialog" aria-controls="reviewDialog" title="${label}" aria-label="${label} · ${escape(word.en)}"`,
  );
}

function reviewTrack(
  reviewIntervals: number[],
  label: string,
  track: Pick<Word, "asked" | "reviewStage" | "nextReviewDate">,
) {
  const stage = Math.max(
    0,
    Math.min(reviewIntervals.length, track.reviewStage ?? 0),
  );
  const days = reviewIntervals[stage - 1];
  const status = days
    ? translate("{n} günlük aşama").replace("{n}", String(days))
    : translate(track.asked ? "Öğrenme aşaması" : "Henüz başlanmadı");
  const boxes = reviewIntervals.map((interval, index) => {
    const reached = index < stage ? " reached" : "";
    const current = index + 1 === stage ? ' aria-current="step"' : "";
    return html`<li class="review-step${reached}"${current}>${interval}</li>`;
  });
  return html`<section class="review-track">
    <div class="review-track-head"><h3>${label}</h3><strong>${status}</strong></div>
    <ol aria-label="${label}">${boxes.join("")}</ol>
    <p>Sonraki tekrar <b>${escape(date(track.nextReviewDate))}</b></p>
  </section>`;
}

export function reviewProgress(word: Word, intervals: number[]) {
  const tracks = word.directionReview;
  const rows = tracks
    ? reviewTrack(intervals, translate("İngilizce → Türkçe"), tracks.en2tr) +
      reviewTrack(intervals, translate("Türkçe → İngilizce"), tracks.tr2en)
    : word.asked
      ? reviewTrack(intervals, translate("Genel ilerleme"), word)
      : html`<p class="review-empty">Bu kelimeyi henüz çalışmadın.</p>`;
  return html`<div class="dialog-head">
    <div><span class="review-caption">Tekrar aşamaları</span>
    <h2 id="reviewTitle">${escape(word.en)}</h2></div>
    <form method="dialog"><button class="small-icon dialog-close" aria-label="Kapat" autofocus>×</button></form>
  </div>
  ${rows}
  <p class="review-note">İlk öğrenme gününden sonra, günün ilk denemesinde desteksiz doğru cevap verdiğinde bir aşama ilerlersin. Yanlış veya destekli cevap o yönü başa alır.</p>`;
}

export function wordList(
  words: Word[],
  search: string,
  editingLocked = false,
  requestedPage = 1,
  filters: WordFilter[] = [],
  threshold?: number,
) {
  const filtered = matchingWords(words, search, filters, threshold);
  const page = paginate(filtered, requestedPage);
  return html`<header class="page-intro"><h1 class="page-heading">Kelimelerim</h1><p class="page-subtitle">Kelime ilerlemeni ve tekrar zamanlarını gör.</p></header>${words.length === 0 ? html`<section class="notice"><p>Masaüstü verilerini bu boş hesabına bir kez taşıyabilirsin. Kelimeler, görseller ve çalışma geçmişin korunur.</p><label>Masaüstü JSON dosyasını seç<input id="desktopBackup" type="file" accept=".json,application/json" aria-label="Masaüstü JSON dosyasını seç"></label></section>` : ""}${editingLocked ? translate('<p class="notice">Kelime ekleme ve düzenleme, günlük alıştırmayı iki yönde tamamladığında açılır.</p>') : ""}<div class="list-tools"><div class="search-wrap"><input class="search-input" id="search" type="text" placeholder="Kelime veya anlam ara..." aria-label="Kelimelerde ara" value="${escape(search)}"></div>${search ? button("clear-search", "×", "small-icon clear-search", translate('aria-label="Aramayı temizle"')) : ""}<span class="result-count">${filtered.length.toLocaleString(locale())} kelime</span></div>${wordFilterBar(filters, threshold)}<section class="content-card"><div class="table-wrap"><table><thead><tr><th>İngilizce</th><th>Türkçe</th><th>Soruldu</th><th>Doğru / Yanlış</th><th>Başarı ve tekrar</th><th>İşlemler</th></tr></thead><tbody>${
    page.items
      .map(
        (word) =>
          html`<tr><td class="word-cell">${escape(word.en)}${word.sentence ? translate('<small class="word-badge">cümle</small>') : ""}</td><td>${escape(word.tr)}</td><td>${word.asked}</td><td>${word.correct} / ${word.incorrect}<small class="detail">İpucu: ${word.hintUsed ?? 0}</small></td><td>${percent(word.correct, word.asked)}<small class="detail">Zorluk: ${(word.difficulty ?? 1).toFixed(1)}<br>Son soru: ${date(word.lastAskedDate)}<br>Tekrar: ${date(word.nextReviewDate)}</small>${
            word.directionReview
              ? html`<details class="direction-detail"><summary>Yönler</summary>${(
                  ["en2tr", "tr2en"] as const
                )
                  .map((direction) => {
                    const value = word.directionReview![direction];
                    return html`<p>${direction === "en2tr" ? translate("İngilizce → Türkçe") : translate("Türkçe → İngilizce")}<br>Genel: ${percent(value.correct, value.asked)} · ${value.asked} cevap<br>İlk deneme: ${percent(value.recallCorrect, value.recallAsked)} · ${value.recallAsked} deneme<br>Tekrar: ${date(value.nextReviewDate)}</p>`;
                  })
                  .join("")}</details>`
              : ""
          }</td><td><div class="row-actions">${reviewButton(word)}${button("learned", word.learned ? "★" : "☆", "small-icon", html`data-id="${escape(word.id)}" aria-label="${word.learned ? translate("Öğrenildi işaretini kaldır") : translate("Öğrenildi işaretle")}"`)}${button("edit", "✎", "small-icon", html`data-id="${escape(word.id)}" aria-label="Düzenle" ${editingLocked ? translate('disabled title="Önce günlük alıştırmayı tamamla"') : ""}`)}${button("delete", "×", "small-icon", html`data-id="${escape(word.id)}" aria-label="Sil"`)}</div></td></tr>`,
      )
      .join("") || translate('<tr><td colspan="6">Kelime bulunamadı.</td></tr>')
  }</tbody></table></div>${pageNavigation(page.total, page.page, "words")}</section><dialog id="reviewDialog" class="review-dialog" aria-labelledby="reviewTitle" closedby="any"></dialog>`;
}
function statisticsHtml(kind: StatisticsKind) {
  return (parts: TemplateStringsArray, ...values: unknown[]) =>
    html(
      parts.map((part) =>
        kind !== "words"
          ? part
              .replace(
                /kelimelerin/g,
                kind === "sentences" ? "cümlelerin" : "kalıpların",
              )
              .replace(
                /kelimelerden/g,
                kind === "sentences" ? "cümlelerden" : "kalıplardan",
              )
              .replace(
                /kelimeler/g,
                kind === "sentences" ? "cümleler" : "kalıplar",
              )
              .replace(/kelime/g, kind === "sentences" ? "cümle" : "kalıp")
              .replace(
                /Kelimeler/g,
                kind === "sentences" ? "Cümleler" : "Kalıplar",
              )
              .replace(/Kelime/g, kind === "sentences" ? "Cümle" : "Kalıp")
          : part,
      ) as unknown as TemplateStringsArray,
      ...values,
    );
}
function directionSummary(words: Word[], kind: StatisticsKind = "words") {
  const html = statisticsHtml(kind);
  const rows = (
    [
      ["en2tr", translate("İngilizce → Türkçe")],
      ["tr2en", translate("Türkçe → İngilizce")],
    ] as const
  )
    .filter(([key]) => kind !== "sentences" || key === "tr2en")
    .map(([key, label]) => {
      const totals = words.reduce(
        (sum, word) => {
          const review = word.directionReview?.[key];
          if (!review) return sum;
          sum.asked += review.asked;
          sum.correct += review.correct;
          sum.incorrect += review.incorrect;
          sum.recallAsked += review.recallAsked;
          sum.recallCorrect += review.recallCorrect;
          sum.recallSupported += review.recallSupported;
          return sum;
        },
        {
          asked: 0,
          correct: 0,
          incorrect: 0,
          recallAsked: 0,
          recallCorrect: 0,
          recallSupported: 0,
        },
      );
      const recallWrong =
        totals.recallAsked - totals.recallCorrect - totals.recallSupported;
      return html`<tr><th scope="row">${label}</th><td>${totals.asked.toLocaleString(locale())}</td><td>${totals.correct.toLocaleString(locale())} / ${totals.incorrect.toLocaleString(locale())}</td><td>${percent(totals.correct, totals.asked)}</td><td>${totals.recallAsked.toLocaleString(locale())}</td><td>${totals.recallCorrect.toLocaleString(locale())} / ${totals.recallSupported.toLocaleString(locale())} / ${recallWrong.toLocaleString(locale())}</td></tr>`;
    });
  return html`<section class="content-card direction-summary"><h2>Çeviri yönlerine göre toplam</h2><p>Genel başarı, her yöndeki tüm normal çalışma cevaplarını içerir. İlk tekrar, kelime ilk öğrenildikten sonraki günlerde o yönde verilen günlük ilk cevaptır.</p><div class="table-wrap"><table><thead><tr><th>Yön</th><th>Toplam cevap</th><th>Doğru / Yanlış</th><th>Genel başarı</th><th>İlk tekrar</th><th>Desteksiz / Destekli / Yanlış</th></tr></thead><tbody>${rows.join("")}</tbody></table></div><p class="direction-summary-note">Ek çalışma ve yönü bilinmeyen eski masaüstü cevapları bu yön toplamlarına dahil değildir. Bu sayılar tüm kayıtlı geçmişi kapsar.</p></section>`;
}

function studyCoverage(words: Word[], kind: StatisticsKind) {
  const html = statisticsHtml(kind);
  const started = words.filter((word) => word.asked > 0).length;
  const total = words.length;
  const rate = total ? Math.round((started / total) * 100) : 0;
  return html`<section class="study-coverage" aria-label="Çalışmaya başlanan kelimeler"><div class="study-coverage-heading"><h2>Çalışmaya başlanan kelimeler</h2><strong>${started.toLocaleString(locale())} / ${total.toLocaleString(locale())}</strong></div><div class="progress-track" aria-hidden="true"><span style="width:${rate}%"></span></div><p>Henüz çalışılmayan kelimeler: <strong>${(total - started).toLocaleString(locale())}</strong></p><p>En az bir kez cevapladığın kayıtlar sayılır. İki yönde çalışmak aynı kaydı iki kez saymaz; bu sayı öğrenildiği anlamına gelmez.</p></section>`;
}
export function statsOverview(data: AppState, kind: StatisticsKind = "words") {
  const html = statisticsHtml(kind);
  const answers = data.dailyStats.reduce(
    (sum, day) => sum + day.correct + day.incorrect,
    0,
  );
  const goal = data.study.newLimit
    ? Math.min(
        100,
        Math.round((data.study.introduced / data.study.newLimit) * 100),
      )
    : 0;
  const studyDays = kind === "words"
    ? data.dailyStats.filter((day) => day.correct + day.incorrect > 0).length
    : data.dailyStats.length;
  return html`<header class="page-intro"><h1 class="page-heading">İstatistik</h1><p class="page-subtitle">Günlük çalışma ve kalıcı öğrenme ilerlemen.</p></header>${kind === "sentences" ? "" : studyCoverage(data.words, kind)}<section class="stat-summary"><article class="summary-tile"><span>Toplam çalışma günü</span><strong>${studyDays}</strong></article><article class="summary-tile"><span>Toplam cevap</span><strong>${answers.toLocaleString(locale())}</strong></article><article class="summary-tile"><span>Bugünkü yeni kelime sınırı</span><strong>${data.study.introduced} / ${data.study.newLimit}</strong><div class="progress-track"><span style="width:${goal}%"></span></div></article></section>${kind === "words" ? streakCard(data) : ""}${directionSummary(data.words, kind)}`;
}
type WordLibrary = Pick<AppState, "words" | "wordEditingLocked" | "frozenStreakDays">;

function dayWordActions(word: Word, locked: boolean) {
  const id = escape(word.id);
  const name = escape(word.en);
  const editTitle = translate(locked ? "Önce günlük alıştırmayı tamamla" : "Düzenle");
  return html`<div class="row-actions">
    ${button(
      "edit",
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1 13-13-4-4L4 15z"/></svg>',
      "small-icon",
      html`data-id="${id}" aria-label="Düzenle · ${name}" title="${editTitle}" ${locked ? "disabled" : ""}`,
    )}
    ${button(
      "delete",
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>',
      "small-icon",
      html`data-id="${id}" aria-label="Sil · ${name}" title="Sil" ${locked ? "disabled" : ""}`,
    )}
  </div>`;
}

function dayDialog(day: Daily, kind: StatisticsKind, library?: WordLibrary) {
  const html = statisticsHtml(kind);
  // Historical labels survive deletion. Only link to the original record by ID.
  const current = kind === "words" && library
    ? new Map(library.words.map((word) => [word.id, word]))
    : null;
  const locked = Boolean(current && library?.wordEditingLocked);
  const entries = day.newWords ?? [];
  const rows = entries.map((entry) => {
    const live = current?.get(entry.id);
    const word = live ?? entry;
    const actions = live
      ? dayWordActions(live, locked)
      : current
        ? html`<span class="day-archived">Listede yok</span>`
        : "";
    return html`<li>
      <div class="day-word"><b>${escape(word.en)}</b>${entry.learned ? html`<span class="day-check" title="Öğrenilen" role="img" aria-label="Öğrenilen">✓</span>` : ""}
      <span class="day-meaning">${escape(word.tr)}</span></div>
      ${actions}
    </li>`;
  });
  return html`<dialog id="dayDialog" class="day-dialog" aria-labelledby="dayTitle">
    <div class="dialog-head">
      <div><span class="day-date">${escape(date(day.date))}</span>
      <h2 id="dayTitle">Yeni kelimeler <span>${entries.length}</span></h2></div>
      ${button("close-day", "×", "dialog-close", translate('aria-label="Kapat"'))}
    </div>
    ${locked && entries.length ? html`<p class="day-lock">Kelime düzenlemek için önce günlük alıştırmayı iki yönde tamamla.</p>` : ""}
    <p class="day-error" role="alert" hidden></p>
    <ul>${rows.join("") || html`<li>Bu gün yeni kelime çalışılmadı.</li>`}</ul>
  </dialog>`;
}

export function statsTable(
  days: Daily[],
  selectedDay: Daily | null,
  kind: StatisticsKind = "words",
  requestedPage = 1,
  library?: WordLibrary,
) {
  const html = statisticsHtml(kind);
  const page = paginate(statisticsRows(days, kind, library?.frozenStreakDays), requestedPage);
  return html`<h2 id="dailyStats">Günlük çalışma</h2><p>Yeni: bugün ilk kez çalışılan kelimeler. Öğrenilen: yeni kelimelerden en az bir kez ipucusuz doğru bilinenler. Kalıcı öğrenme için tekrarlar devam eder.</p><div class="table-wrap"><table><thead><tr><th>Tarih</th><th>Yeni</th><th>Öğrenilen</th><th>Eski tekrar</th><th>Doğru / Yanlış</th><th>Başarı</th><th>İpucu</th><th></th></tr></thead><tbody>${page.items.map((day) => typeof day === "string"
    ? html`<tr><td>${date(day)}</td><td colspan="7"><span class="streak-frozen-label">❄ Donduruldu</span></td></tr>`
    : html`<tr><td>${date(day.date)}</td><td>${(day.newWords ?? []).length}</td><td>${(day.newWords ?? []).filter((word) => word.learned).length}</td><td>${day.oldReviews}<small class="detail">${(day.oldIds ?? []).length} farklı kelime</small></td><td>${day.correct} / ${day.incorrect}</td><td>${percent(day.correct, day.correct + day.incorrect)}</td><td>${day.hints}</td><td>${button("day-words", translate(kind === "sentences" ? "Cümleler" : kind === "phrases" ? "Kalıplar" : "Kelimeler"), "secondary compact", html`data-date="${escape(day.date)}"`)}</td></tr>`).join("") || translate('<tr><td colspan="8">Henüz çalışma kaydı yok.</td></tr>')}</tbody></table></div>${pageNavigation(page.total, page.page, "stats")}<p>Genel başarı tüm normal çalışma cevaplarını içerir. Ek çalışma kayıtları değiştirmez.</p>${selectedDay ? dayDialog(selectedDay, kind, library) : ""}`;
}
export function guide(data?: AppState) {
  const intervals = data?.rules?.reviewIntervals ?? [];
  const separator = getLanguage() === "tr" ? " ve " : " and up to ";
  const reviewDays = intervals.length < 2 ? String(intervals[0] ?? "—")
    : intervals.slice(0, -1).join(", ") + separator + intervals.at(-1);
  const threshold = data?.rules?.hardThreshold.toLocaleString(locale()) ?? "—";
  const sections = [
    {
      title: translate("1. Günlük çalışma ve soru sırası"),
      body: html`<p>İngilizce → Türkçe, Türkçe → İngilizce veya karışık yönü seçebilirsin. Her yönün tekrar tarihi ve başarı kaydı ayrıdır. Karışık modda aynı kelime iki yönde de gelebilir; tek yön seçersen yalnız o yöndeki sorular gelir.</p><p>Önce aynı gün yeniden sorulması gerekenler ve zamanı gelen tekrarlar çalışılır. Karışık modda seçenek varsa soru yönü değişir ve aynı kelimenin iki yönü aralanır. Sonra günlük limite göre yeni kelime açılır. Cevabı Kontrol et veya Enter ile gönderir, sonucu gördükten sonra aynı düğmeyle sonraki soruya geçersin.</p>`,
    },
    {
      title: translate("2. Doğru, yanlış ve tekrar aralıkları"),
      body: html`<p>Bir kelimeyi ilk öğrendiğin gün, ilgili yön yarına planlanır. Sonraki günlerde o yönün ilk denemesinde desteksiz doğru bildiğinde aralık sırasıyla {reviewDays} güne kadar uzar. Son ilk denemelerdeki başarı düşükse bu aralık 1 veya 3 günle sınırlanabilir.</p><p>Yanlış veya destekli doğru cevap o yönün serisini ve aşamasını sıfırlar. Kelime yarına planlanır ve genellikle araya 3 cevap girdikten sonra bugün tekrar gelir. Başka soru yoksa bu ilk tekrar öne çekilebilir.</p><p>Akıllı tekrar, ilk çalışma günündeki kelimelerde ve zorluk puanı en az {threshold} olan kelimelerde devreye girer. Yanlış veya destekli cevaptan sonra aynı yönde desteksiz doğru bilirsen araya 10, bir daha bilirsen 25 cevap girdiğinde yeniden sorulur. Yanlış veya destekli cevap aralığı 3’e döndürür. İki yöne kaydedilen ilk yanlış, aralık sayacında tek cevap sayılır. Yeterli soru kalmazsa 10 ve 25 adımları atlanır. Aynı gün tekrarları ilk denemeyi, zorluk puanını veya günlük tekrar aşamasını ilerletmez.</p><p>Kelimelerim sayfasında İşlemler altındaki Tekrar aşamaları düğmesi her yönü ayrı gösterir. Yeşil kutular ulaştığın aşamaları, dolu kutu güncel aşamanı gösterir. Örneğin 7 günlük aşamada 1, 2, 3 ve 7 yeşildir. Sayılar ilk çalışmadan beri geçen günleri değil, tekrar aralıklarını gösterir. Planlanan tarihi her sıranın altında görebilirsin.</p><p>Yeni bir kelimeye verdiğin ilk cevap yanlışsa iki çeviri yönüne de birer yanlış kaydedilir. Her iki yön aynı gün yeniden sorulur ve yarına planlanır. Bu otomatik kayıt yalnızca ilk cevapta uygulanır; eski kelimelerde veya aynı gün sonraki yanlışlarda diğer yön etkilenmez. Aynı gün daha sonra doğru bilmek ilk yanlış kaydını değiştirmez. Günlük ve yön bazındaki toplamlarda iki yanlış görünür; yeni kelime kotasında tek kelime sayılır.</p>`,
    },
    {
      title: translate("3. Yeni kelime limiti"),
      body: html`<p>Güne 5 yeni kelime hakkıyla başlarsın. Bir kelimeye ilk karşılaşmanda ipucu veya cümle desteği kullanmadan doğru cevap verirsen o gün bir yeni kelime hakkı daha açılır. İlk 5 kelimenin 3’ünü böyle bilirsen listende kelime olduğu sürece en az 8 farklı kelime görebilirsin. Yanlış veya destekli ilk cevap bir hakkı kullanır. Aynı kelimenin tekrarı ikinci bir hak açmaz. Zamanı gelen tekrarlar önceliklidir. Kalıp ve cümle alıştırmalarının ayrı günlük sınırları 5’tir.</p>`,
    },
    {
      title: translate("4. İpucu ve ipucu ekleme"),
      body: html`<p>İpucu göster, kelimeye kaydedilmiş resmi ve İngilizce örnek cümleyi açar. İkisi de yoksa önce mevcut cevap yanlış olarak kaydedilir, ardından yalnızca o kelimenin düzenleme ekranı açılır. Kaydetmek veya vazgeçmek kaydedilen yanlışı geri almaz; soruya döndüğünde sonraki kelimeye geçebilirsin. Yanlış cevap sonrasında Resim veya cümle ekle bağlantısıyla da yalnızca o kelimeyi düzenleyebilirsin. Düzenleme ekranını açmak aynı cevap için ikinci bir yanlış oluşturmaz. Ek çalışmada yanlış sonucu gösterilir ama kayıtlı istatistikler değişmez.</p><p>Görseli dosyadan seçebilir, sürükleyebilir veya panodan yapıştırabilirsin. İngilizce cümle doğrudan yazılabilir. İpucuyla verilen doğru cevap, günlük özette doğru ve destekli olarak kaydedilir. O yön kısa aralıkla yeniden sorulur.</p><p>Yanlış cevaptan sonra hafıza çağrışımını kendin yazabilir veya AI ile oluşturabilirsin. AI yalnızca sen istediğinde kelime ve Türkçe anlamlarıyla bir sahne oluşturur. Çağrışım kelimeye kaydedilir ve sonraki yanlışlarında görünür. Düzenleyebilirsin. Kelimeyi veya anlamını değiştirirsen eski çağrışım silinir. Çağrışımı açmak puanını etkilemez.</p>`,
    },
    {
      title: translate("5. İsteğe bağlı cümle desteği"),
      body: html`<p>İngilizce → Türkçe yönünde en az iki yanlış birikmiş ve o yöndeki ağırlıklı başarı %70'in altındaysa cümle desteği teklif edilir. İki yanlışın art arda olması gerekmez. Teklifi kabul etmeden AI isteği gönderilmez ve cümle sorusu açılmaz.</p><p>Kayıtlı iki örnek varsa yeniden kullanılır; yoksa AI iki kısa İngilizce örnek üretip kelimeye kaydeder. Farklı anlamlar örneklenebilir. Cümle gerçekten gösterilirse cevap destekli sayılır; teklifi görmek veya AI hatası almak sayılmaz. İki cümle destekli sorunun ardından en az bir cümlesiz soru gelir.</p>`,
    },
    {
      title: translate("6. Anlamlar ve cevap kontrolü"),
      body: html`<p>Türkçe karşılıkları virgül veya / ile ayırabilirsin. Örneğin “miss → özlemek / kaçırmak” için kayıtlı karşılıklardan biri yeterlidir. Birden fazla cevap yazarsan yazdıklarının hepsi kayıtlı karşılıklar arasında olmalıdır.</p><p>Cümle içinde başka bir anlam gösterilse bile kelimeye kaydedilmiş Türkçe karşılıklardan biri kabul edilir; cevap sonrasında cümledeki anlam ayrıca gösterilir. Kayıtlı olmayan eş anlamlılar ve yazım hataları otomatik doğru sayılmaz.</p><p>Kelime alıştırmasında Türkçe cevapları İngilizce klavyeyle yazabilirsin. Örneğin gündem için GUNDEM, yatak odası için yatak odasi doğru sayılır. En az 5 harfli bir Türkçe karşılıkta veya tek kelimelik İngilizce cevapta bir harfi eksik, fazla, farklı ya da yanındakiyle yer değiştirmiş yazarsan küçük yazım hatası uyarısı görürsün. Bu aşamada puanın değişmez. Cevabını düzeltebilir veya Yazdığım cevabı değerlendir ile gönderebilirsin.</p>`,
    },
    {
      title: translate("7. Sesli okuma ve sesli cevap"),
      body: html`<p>Mikrofon düğmesi tek cevap içindir. Elle veya otomatik dinleme başladığında iki kısa ses yükselir, kayıt durduğunda alçalır. Dinleme dili sorunun yönüne göre değişir. Konuşman bitince kayıt durur. Düğmeyle de durdurabilirsin. En fazla 15 saniyelik ses Cloudflare’a gönderilir ve Vocab’da saklanmaz. Sesli giriş ipucu sayılmaz.</p><p>Günlük, ek ve zor kelime çalışmalarında Konuşma modu her yeni soruda seslendirmeden sonra dinlemeye başlar. Enter ile onayla seçeneğinde ilk Enter cevabını kontrol eder, ikincisi yeni soruyu açar. Ekrandaki düğmeleri de kullanabilirsin. Otomatik geçişte yalnızca eşleşen sesli cevap kaydedilir ve sonraki soru açılır. Eşleşmezse metni düzelt, tekrar söyle veya onayla. Onay verene kadar yanlış sayılmaz. Klavyeyle yazdığın cevapları kendin gönderirsin. Sekmeyi gizlediğinde veya çalışmadan çıktığında mod kapanır.</p><p>Yalnızca İngilizce seslendirilir. İngilizce soru gösterildiğinde kelime okunur; o yönde kayıtlı cümle ipucu açıldığında cümle de okunur. Hoparlör düğmeleriyle tekrar dinleyebilirsin.</p><p>Türkçe → İngilizce sorusunda cevap verilmeden önce İngilizce kelime veya cümle seslendirilmez; örnek cümlede hedef kelime gizlenir. Cevaptan sonra İngilizce kelime okunur.</p>`,
    },
    {
      title: translate("8. Ek çalışma"),
      body: html`<p>Günlük çalışma bittikten sonra daha önce cevapladığın kelimelerle serbest pratik yapabilirsin. Kelimeler karıştırılır; tur bitince yeni karışık tur başlar. İstediğin zaman Ek çalışmayı bitir ile çıkabilirsin.</p><p>Ek çalışma yeni kelime açmaz. Doğru, yanlış ve ipucu cevapları; kayıtlı başarıyı, zorluğu, tekrar tarihlerini veya günlük istatistikleri değiştirmez.</p>`,
    },
    {
      title: translate("9. İstatistikler, özet ve Öğrenildi yıldızı"),
      body: html`<p>Günlük kelime çalışmasında bir cevabın kaydedilmesi seriyi ilerletir. Bir günü kaçırırsan seri otomatik dondurulabilir. İki dondurma arasında en az 7 gün geçer. Dondurulan gün takvimde görünür ve çalışma günü sayılmaz. Art arda iki gün kaçırırsan seri kesilir.</p><p>Kelime ve kalıp istatistiklerinde çalışmaya başlanan / toplam sayısı gösterilir. En az bir kayıtlı cevabı olan her kelime veya kalıp, doğru ya da yanlış olmasına ve yönüne bakılmadan bir kez sayılır. Henüz cevaplanmayan kayıtlar ayrıca gösterilir. Bu sayı, Öğrenildi işaretinden ve başarı oranından bağımsızdır. Üst çubukta toplam kelime ve genel başarı gösterilir.</p><p>İstatistik ekranı İngilizce → Türkçe ve Türkçe → İngilizce yönleri için tüm kayıtlı cevapların doğru/yanlış toplamını, genel başarısını ve ilk tekrar sonuçlarını ayrı gösterir. Yönü bilinmeyen eski masaüstü cevapları bu yön toplamına girmez. Günlük tablo her günün yeni kelime, eski tekrar cevabı, doğru, yanlış, başarı ve ipucu sayılarını gösterir. Eski tekrar, cevap sayısıdır; farklı kelime sayısı ayrıca yazılır. Günlük “öğrenilen”, o gün yeni gelenlerden en az bir kez desteksiz doğru bildiklerindir; kalıcı öğrenme garantisi değildir.</p><p>İstatistikte bir günün Kelimeler listesinden kalemle düzenleme ekranını açabilirsin. Kaydet veya Vazgeç ile aynı güne dönersin. Çöp kutusuyla silme işlemini onaylarsan kelime listenden kaldırılır. O günün sayıları ve geçmiş kaydı korunur.</p><p>Kelimelerim'deki yıldızla bir kelimeyi Öğrenildi olarak işaretlersen iki yönü 14 gün sonrasına planlanır; işareti kaldırırsan bugüne alınır. Çalışma sonunda bugünün sonuçları ve yarının tahmini tekrar/yeni kelime sayısı gösterilir. Tahmin gelecekteki cevaplarına göre değişebilir.</p>`,
    },
    {
      title: translate("10. Kelimeler, AI ve hesabın"),
      body: html`<p>Günlük alıştırmayı iki yönde tamamladıktan sonra kelime ekleyebilir ve düzenleyebilirsin. Günlük çalışmada o gün tanıştığın kelimenin örnek cümlesini ve çevirisini karttan iki yönde de değiştirebilirsin. Cevaplamadan önce örneği görmek veya kaydetmek ipucu sayılır. AI boş alanları önerir. Kaydet ile onaylarsın. Boş bir hesapta önce başlangıç kelimelerini ekleyebilirsin. Yanlış cevapladığın kelimeye, günlük çalışma sürerken de ipucu ekleyebilirsin. İpucusuz kelimeyi İpucu göster ile açarsan cevap önce yanlış kaydedilir. Her iki durumda da yalnızca ilgili kelime düzenlenebilir; ek bir yanlış kaydedilmez. Sonraki soruya geçince bu istisna kapanır. Kelimelerini arayabilir ve silebilirsin. Aynı İngilizce kelime yeniden eklenemez. Kelimelerim tablosunda iki yönün çalışma sonuçları ve sonraki tekrarları ayrı görülebilir. Eski masaüstü cevaplarının bilinmeyen yönleri tahmin edilmez.</p><p>AI önerisi alınamazsa otomatik olarak diğer yapılandırılmış AI servisi denenir. Sonucu kaydetmeden önce kontrol et.</p><p>AI ile öner Türkçe anlam ve İngilizce cümle hazırlar; kaydetmeden önce kontrol edebilirsin. Google görsel ara dışarıda arama açar; bulduğun resmi kopyalayıp yapıştırır veya indirip yüklersin. Görsel kaydetmeden önce önizlenir; en fazla 5 MB JPG, PNG veya WebP kabul edilir.</p><p>Kelimelerin, görsellerin ve ilerlemen hesabına bağlı veritabanında saklanır. Aynı hesapla başka cihazdan devam edebilirsin. Masaüstü JSON aktarımı yalnızca boş hesaba bir kez yapılır; web uygulamasında günlük yedek indirme akışı yoktur.</p>`,
    },
  ];
  sections.push(
    {
      title: translate("11. Zor kelime alıştırması"),
      body: html`<p>Günlük kelime çalışmasını iki yönde tamamladıktan sonra zorluk skoru {threshold} veya daha yüksek olan, daha önce çalışılmış kelimelerle pratik yapabilirsin. Uygun kelimeler karışık gelir. İstediğin zaman bitirebilirsin.</p><p>Bu alıştırma ek çalışma gibi çalışır: cevapların zorluk skorunu, tekrar planını ve kayıtlı istatistiklerini değiştirmez. Zorluk skoru için ilk öğrenme günü dahil her gün her yöndeki ilk cevabın sayılır. İki yönden toplam son 20 ilk deneme kullanılır. Yakın tarihli denemeler daha fazla ağırlık taşır. Desteksiz doğru 1, ipucu veya cümle desteğiyle doğru 0,5, yanlış 0 puan kazandırır. Başarı arttıkça zorluk azalır. Aynı gün aynı yöndeki tekrarlar genel başarıya katılır ama zorluk skorunu değiştirmez.</p>`,
    },
    {
      title: translate("12. Kalıp alıştırması"),
      body: html`<p>Kalıp alıştırması, günlük kelime çalışmasından bağımsızdır. İngilizce → Türkçe, Türkçe → İngilizce veya karışık çalışabilirsin. Kalıpların kendi günlük planı, yeni kalıp limiti, tekrar tarihleri ve istatistikleri vardır; kelimelerle aynı öğrenme kuralları uygulanır.</p><p>Kalıplar, cevaplar ve ilerleme ayrı veritabanı kayıtlarında tutulur; kelime puanını veya tekrar planını etkilemez. İstatistik sayfasının sağ üstündeki listeden Kelimeler veya Kalıplar seçerek ilgili kayıtları görebilirsin.</p><p>Başlangıç kataloğunda 255 farklı kalıp vardır. Her yönün günlük ilk kalıcılık denemesi ayrı ölçülür. Cevap kontrolü noktalama, kesme işareti ve yaygın İngilizce kısaltma farklarına tolerans gösterir.</p>`,
    },
    {
      title: translate("13. Arayüz dili"),
      body: html`<p>Üstteki dil listesinden English veya Türkçe seçebilirsin. Seçimin bu tarayıcıda hatırlanır. Arayüz dili, kelimelerin ve kalıpların kayıtlı anlamlarını veya alıştırmanın çeviri yönünü değiştirmez.</p>`,
    },
    {
      title: translate("14. Görünüm ve sayfalama"),
      body: html`<p>Kelimelerim ve günlük istatistik tabloları her sayfada en fazla 20 kayıt gösterir. Önceki, Sonraki veya sayfa numaralarıyla ilerleyebilirsin. Arama yapmak ilk sayfaya döndürür; istatistik özetleri tüm kayıtlarını kapsar. Masaüstünde arayüz yüzde 80 ölçeğinde daha kompakt görünür; mobil görünüm ekran genişliğine uyum sağlar.</p><p>Kelimelerim ekranında arama ve filtreler birlikte çalışır. Örneğin Zor kelimeler ile Resmi olmayanlar seçeneklerini açarak görseli eksik zor kelimeleri bulabilirsin. Filtreler tekrar planını etkilemez.</p>`,
    },
    {
      title: translate("15. Cümle alıştırması"),
      body: html`<p>Yeni cümle açıldığında İngilizcesi otomatik seslendirilir. Dinle düğmesiyle yeniden dinleyebilirsin; İngilizce metin Cevabı göster ile açılır. Seslendirme sorunun bir parçasıdır; Cevabı göster ile yazılı cevabı açmak destekli deneme sayılır.</p><p>Cümle alıştırması bağımsızdır. Günde 5 yeni cümle ve zamanı gelen tekrarlar vardır. Türkçe cümleyi İngilizceye çevirirsin. Yalnızca daha önce çalıştığın kelimelerin onaylı çevirileri seçilir. Tekrar aralıkları 1, 2, 3, 7, 14 ve 30 gündür; yanlışlar aynı oturumda yeniden gelir. İngilizce cevabı açmak destekli deneme sayılır. Kayıtlı örnek ve onaylı alternatifler hızlı kontrol edilir. Eşleşmeyen cevap henüz yanlış sayılmaz; AI ile değerlendirebilir veya yanlış olarak kaydedebilirsin. AI hatası kayıt oluşturmaz. Yeni cümle geldiğinde ve doğru cevabın kaydedildiğinde kayıtlı İngilizce örnek otomatik okunur. Dinle düğmesiyle tekrar oynatabilirsin. Cümle metni değişirse o cümlenin ilerlemesi sıfırlanır; kelime ve kalıp geçmişi etkilenmez.</p>`,
    },
  );
  sections.push({
    title: translate("16. Gramer alıştırması"),
    body: html`<p>Gramer alıştırması bağımsız ve isteğe bağlıdır. Başlamadan önce 12 zaman biçiminden istediklerini ve 1–20 cümlelik tur uzunluğunu seçersin. Günlük sınır yoktur; istediğin kadar yeni tur açabilirsin. AI, daha önce çalıştığın kelimelerle Türkçe cümleler hazırlar; sen İngilizcesini yazarsın. Soruda zamanın adı veya İngilizce cevap gösterilmez. Cevabı AI değerlendirir; yanlışta doğru örnek, zaman adı, yapı ve gramer açıklaması gösterilir. AI hatası cevap kaydetmez. Son turun sunucuda saklanır ve yeniden açılabilir; kelime, kalıp ve cümle puanların ile tekrar planların etkilenmez. AI hizmetinin kota ve hız sınırları geçerlidir.</p><p>Tur oluştururken Başlangıç veya Normal seçebilirsin. Her iki modun hedef kelimeleri, en az bir kez cevapladığın kelimelerden seçilir; doğru bilmiş olman gerekmez. Başlangıç modunda AI, bu kelimelerden alınan en fazla 80 aday arasından daha sade olanları seçer ve kısa cümleler kurar. Normal mod mevcut çeşitliliği korur. Cümleyi kurmak için basit yardımcı kelimeler de kullanılabilir. Zaman seçimin değişmez. Gramer kuralı ve AI açıklaması şimdilik arayüz dilinden bağımsız Türkçe verilir; zaman adları ve İngilizce örnekler İngilizce kalır.</p><p>Tur oluşturulurken AI cümleleri hazırladığı için 10–30 saniye veya daha uzun sürebilir; ilerleme ekranı gösterilir. Her bağlantı denemesi en fazla 60 saniye bekler. Bağlantı koparsa veya süre dolarsa aynı tur kimliğiyle yalnızca bir kez otomatik yeniden denenir. AI veya kota hatasında otomatik yeniden deneme yapılmaz; tur ayarların korunur.</p>`,
  });
  sections.push({
    title: translate("17. Profil ve kayıt onayı"),
    body: html`<p>Sağ üstteki Profil menüsünden Kelime Ekle, Kelimelerim, İstatistik ve Nasıl çalışır sayfalarına ulaşabilirsin. Avatarını 10 hazır çizgi karakter arasından seçersin; kişisel fotoğraf yüklenmez. Yeni hesap için kullanıcı adı ve şifreyle kayıt isteği gönderilir; e-posta istenmez. Kullanıcı adı 3–32 karakterdir; İngilizce harfle başlar, İngilizce harf, rakam ve alt çizgi içerebilir. Admin hesabı e-postayla girişe devam edebilir. Normal hesaplarda e-posta saklanmaz. Yönetici onayına kadar giriş ve çalışma verilerine erişim kapalıdır. Onay beklediği bilgisi yalnızca doğru şifreyle giriş denenince gösterilir. Yönetici isteği reddederse hesap ve ilişkili uygulama kayıtları silinir. İstersen kayıt sırasında sunulan başlangıç kelimelerini seçebilirsin; yalnızca kelime ve anlamları kopyalanır, skorlar ve çalışma geçmişi sıfırdan başlar. Her hesabın kelimeleri, görselleri, planları ve istatistikleri kendine özeldir. Yalnızca yöneticiler Profil menüsündeki Yönetim panelinden kayıt isteklerini onaylayabilir veya reddedebilir.</p><p>Hesap ayarlarından mevcut şifreni kullanarak şifreni değiştirebilirsin. Şifre değiştiğinde tüm oturumların kapanır. Kullanıcı adı sabittir. Giriş ekranındaki Şifremi unuttum formu kullanıcı adını ve hatırladığın çalışma bilgilerini yöneticiye iletir. Yönetici, hesap sahibini ayrıca doğrular.</p><p>Yönetim panelinde kayıt istekleri, onaylı kullanıcılar ve adminler ayrı bölümlerde gösterilir. Kullanıcı adıyla arayabilir, sayfa başına en fazla 20 hesap görebilirsin. Yalnızca adminler onaylı hesapların avatarını ve rolünü düzenleyebilir. Değişiklikler önce inceleme ekranında gösterilir; ayrıca onaylayınca kaydedilir. Son adminin yetkisi kaldırılamaz. Aynı hesap bu sırada değişmişse eski ekranın üzerine kaydedilmez; listeyi yenilemen gerekir. Şifreler görüntülenmez veya bu panelden değiştirilmez. Admin rolü kaldırılırsa kayıtlı e-posta temizlenir ve hesap kullanıcı adıyla giriş yapar. E-posta silindiğinde mevcut oturumlar geçersiz olur; kendi hesabını düzenliyorsan yeniden giriş istenir. Uygulama adminliği PocketBase superuser yetkisi vermez.</p>`,
  });
  return html`<header class="page-intro"><h1 class="page-heading">Vocab nasıl çalışır?</h1><p class="page-subtitle">Günlük planın, tekrar kuralları ve çalışma araçları.</p></header><section class="guide-list">${sections.map((section, index) => html`<details class="guide-item" ${index === 0 ? "open" : ""}><summary>${section.title}</summary><div class="guide-copy">${section.body.replaceAll("{reviewDays}", escape(reviewDays)).replaceAll("{threshold}", escape(threshold))}</div></details>`).join("")}</section>`;
}
