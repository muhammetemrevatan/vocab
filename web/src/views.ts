import type {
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
  extra: boolean;
  extraCount: number;
  search: string;
  editing: Word | null;
  selectedDay: Daily | null;
  given: string;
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
  return `<button type="button" class="${className}" data-action="${action}" ${attributes}>${label}</button>`;
};
export function header(data: AppState, darkMode = false) {
  const correct = data.words.reduce((sum, word) => sum + word.correct, 0);
  const asked = data.words.reduce((sum, word) => sum + word.asked, 0);
  const chip = (value: unknown, title: string) =>
    `<span class="chip"><b>${escape(value)}</b> ${title}</span>`;
  const themeIcon = darkMode
    ? '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
    : '<path d="M20.5 15.2A8.8 8.8 0 0 1 8.8 3.5 8.9 8.9 0 1 0 20.5 15.2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  return `<header class="topbar"><a class="brand" href="#" aria-label="Vocab ana sayfa"><span class="brand-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M7 9h10M7 13h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span><span>Vocab</span></a><div class="header-metrics">${chip(data.words.length, "kelime")}${chip(percent(correct, asked), "başarı")}${chip(`${Math.round(data.study.rate * 100)}%`, "3 günlük öğrenme")}</div><div class="header-actions"><button type="button" class="icon-button" data-action="toggle-theme" aria-label="${darkMode ? "Açık temaya geç" : "Koyu temaya geç"}"><svg viewBox="0 0 24 24" aria-hidden="true">${themeIcon}</svg></button>${button("logout", "Çıkış", "logout")}</div></header>`;
}
export function tabs(tab: Tab, editingLocked = false) {
  const items: [Tab, string][] = [
    ["practice", "Alıştırma"],
    ["add", "Kelime Ekle"],
    ["words", "Kelimelerim"],
    ["stats", "İstatistik"],
    ["guide", "Nasıl çalışır?"],
  ];
  return `<nav class="main-nav" aria-label="Sayfalar">${items.map(([id, title]) => `<button data-tab="${id}" class="nav-button" ${id === "add" && editingLocked ? 'disabled title="Önce günlük alıştırmayı iki yönde tamamla"' : ""} ${tab === id ? 'aria-current="page"' : ""}>${title}</button>`).join("")}</nav>`;
}
function localDay() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
  }).format(new Date());
}
function shiftDay(value: string, amount: number) {
  const [year, month, day] = value.split("-").map(Number);
  const dateValue = new Date(Date.UTC(year!, month! - 1, day! + amount));
  return dateValue.toISOString().slice(0, 10);
}
function reviewCount(view: ViewState) {
  return view.data.words.filter((word) => {
    if (word.asked === 0) return false;
    const reviews = word.directionReview;
    return reviews
      ? [reviews.en2tr, reviews.tr2en].some(
          (review) =>
            review.nextReviewDate &&
            review.nextReviewDate <= view.data.study.day,
        )
      : !word.nextReviewDate || word.nextReviewDate <= view.data.study.day;
  }).length;
}
function learningStreak(view: ViewState) {
  const studiedDays = new Set(
    view.data.dailyStats
      .filter((day) => day.correct + day.incorrect > 0)
      .map((day) => day.date),
  );
  let day = localDay();
  if (!studiedDays.has(day)) day = shiftDay(day, -1);
  let streak = 0;
  while (studiedDays.has(day)) {
    streak++;
    day = shiftDay(day, -1);
  }
  return streak;
}
export function practice(view: ViewState) {
  const { question, result, hint, context, contextIndex, extra, busy } = view;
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
      ? `<p>Yarın (${date(tomorrow.day)}): ${tomorrow.reviewCount} farklı kelime tekrarı · Tahmini ${tomorrow.newLimit} yeni kelime.<br><small>Önce tekrarlar tamamlanacak. Tahmin mevcut kayıtlara dayanır; cevaplarınla değişebilir.</small></p>`
      : "";
    return `<section class="completion-card"><p class="eyebrow">${extra ? "SERBEST PRATİK" : "BUGÜNÜN ÖZETİ"}</p><h1 class="page-heading">${extra ? "Ek çalışma tamamlandı." : "Bugünkü çalışma tamamlandı."}</h1>${extra ? `<p>${view.extraCount} cevap verdin. Serbest pratik, günlük istatistikleri ve tekrar planını değiştirmez.</p>` : `<p>Bugün ${count} farklı kelime çalıştın (${answers} cevap).</p><div class="completion-stats"><span>Doğru<strong>${today?.correct ?? 0}</strong></span><span>Yanlış<strong>${today?.incorrect ?? 0}</strong></span><span>Başarı<strong>${percent(today?.correct ?? 0, answers)}</strong></span><span>Yeni kelime<strong>${(today?.newWords ?? []).length}</strong></span></div><p>Yeni kelime sınırı: ${view.data.study.newLimit}/gün · Üç günlük öğrenme puanı: ${Math.round(view.data.study.rate * 100)}%</p>${forecast}`}${button("start-extra", "Ek çalışmaya başla", "primary")}${button("stats", "İstatistik")}</section>`;
  }
  const word = question.word;
  const englishPrompt = question.direction === "en2tr";
  const example = context?.examples[contextIndex];
  const hide = !englishPrompt && !result;
  const sentence = example?.sentence || word.sentence;
  const feedback = result
    ? `<div class="feedback ${result.correct ? "good" : "bad"}">${result.correct ? "✓ Doğru!" : `✕ Yanlış. Doğrusu: ${escape(result.expected)}`}<div class="feedback-meanings">Anlamlar: ${escape(word.tr)}</div>${example ? `<small>Bu cümlede: ${escape(example.meanings.join(" / "))}</small>` : ""}</div>`
    : "";
  const sentenceVisible = Boolean(example || hint || result);
  const remaining = extra
    ? Math.max(
        0,
        view.data.words.filter((item) => item.asked > 0).length -
          view.extraCount,
      )
    : reviewCount(view) +
      Math.max(0, view.data.study.newLimit - view.data.study.introduced);
  const goal = view.data.study.newLimit
    ? Math.min(
        100,
        Math.round(
          (view.data.study.introduced / view.data.study.newLimit) * 100,
        ),
      )
    : 0;
  const answerLabel = englishPrompt
    ? "Türkçe karşılığı"
    : "İngilizce karşılığı";
  return `<section class="practice-layout"><aside class="sidebar" aria-label="Çalışma özeti"><article class="remaining-card"><p class="eyebrow">KALAN</p><strong class="remaining-number">${remaining}</strong><p class="remaining-caption">kelime · ${extra ? "Ek çalışma" : "Bugünkü çalışma"}</p></article><article class="stat-card"><div class="stat-row"><span>Toplam kelime</span><strong>${view.data.words.length.toLocaleString("tr-TR")}</strong></div><div class="stat-row"><span>Başarı</span><strong>${percent(
    view.data.words.reduce((sum, item) => sum + item.correct, 0),
    view.data.words.reduce((sum, item) => sum + item.asked, 0),
  )}</strong></div><div class="stat-row"><span>Öğrenildi</span><strong>${view.data.words.filter((item) => item.learned).length}</strong></div></article><article class="streak-card"><div class="streak-head"><p class="streak-title">Öğrenme serisi</p><strong class="streak-count">${learningStreak(view)} gün</strong></div><div class="streak-days" aria-label="Son yedi gün">${Array.from({ length: 7 }, (_, index) => `<span class="${view.data.dailyStats.some((day) => day.date === shiftDay(localDay(), index - 6) && day.correct + day.incorrect > 0) ? "active" : ""}"></span>`).join("")}</div><p class="streak-note">Günlük hedefin <strong>${goal}%</strong> tamamlandı</p></article></aside><div class="study-column"><div class="work-toolbar"><span class="direction-toggle"><span>EN</span><span class="swap">⇄</span><span>TR</span></span><select id="direction" class="filter-button" aria-label="Soru yönü"><option value="mixed" ${view.direction === "mixed" ? "selected" : ""}>Karışık</option><option value="en2tr" ${view.direction === "en2tr" ? "selected" : ""}>İngilizce → Türkçe</option><option value="tr2en" ${view.direction === "tr2en" ? "selected" : ""}>Türkçe → İngilizce</option></select></div><article class="practice-card"><p class="practice-direction">${englishPrompt ? "İngilizce → Türkçe" : "Türkçe → İngilizce"}</p>${extra ? `<p class="extra-status">Ek çalışma · ${view.extraCount} cevap · puan ve tekrar planı etkilenmez</p>` : ""}<div class="word-display ${example ? "context-prompt" : ""}">${example ? markedSentence(example.sentence, word.en, false) : escape(englishPrompt ? word.en : word.tr)}</div>${englishPrompt || result ? button("speak-word", "🔊", "speaker", 'aria-label="İngilizce kelimeyi dinle"') : ""}${example ? '<p class="context-label">Koyu kelimenin Türkçe karşılığını yaz.</p>' : ""}<div class="answer-area"><label class="answer-label" for="answer">${answerLabel}</label><form id="answerForm"><input class="answer-input" id="answer" name="given" autocomplete="off" placeholder="Karşılığını yaz..." aria-label="Cevabın" value="${escape(view.given)}" ${result || busy ? "readonly" : ""}><div class="answer-actions"><button class="primary-button" ${busy ? "disabled" : ""}>${result ? "Sonraki kelime" : busy ? "Kontrol ediliyor…" : "Kontrol et"}</button>${!result ? button("hint", hint ? "İpucu açık" : "İpucu göster") : ""}<p class="keyboard-hint">Enter ile kontrol et</p></div></form>${feedback}</div>${!result && englishPrompt && question.contextEligible && !context && !extra ? `<div class="context-offer"><p>Bu kelimede zorlandın. Cümle desteği ekleyelim mi?</p>${button("context", view.contextError ? "↻ Tekrar dene" : "Cümle desteği ekle", "neutral-button")}${view.contextError ? `<p class="error">${escape(view.contextError)}</p>` : ""}<small>Cümle desteğiyle doğru cevap öğrenme puanında yarım sayılır.</small></div>` : ""}${sentenceVisible && (sentence || word.image || (result && !result.correct)) ? `<div class="sentence">${word.image ? `<img class="word-image" data-word-image="${escape(word.id)}" alt="${escape(word.en)} görseli">` : ""}${sentence && !example ? `<p>${markedSentence(sentence, word.en, hide)}</p>` : ""}${sentence && !hide ? button("speak-sentence", "🔊 Cümleyi dinle") : ""}${hide && sentence ? "<small>Cevabı açıklamamak için seslendirme, cevap verdikten sonra açılır.</small>" : ""}${!sentence && !word.image ? "<p>Bu kelime için henüz resim veya cümle eklenmedi.</p>" : ""}${button("edit-current", sentence || word.image ? "Resmi veya cümleyi düzenle" : "Resim veya cümle ekle", "text-button")}</div>` : ""}</article><div class="practice-footer"><p class="practice-note">${extra ? "Serbest pratik: cevaplar istatistiklerini ve tekrar planını etkilemez." : "Yanlış kelimeler daha kısa aralıklarla tekrar gelir."}</p>${extra ? button("stop-extra", "Ek çalışmayı bitir", "outline-button") : ""}</div></div></section>`;
}
export function wordForm(editing: Word | null, addingHint = false) {
  return `<header class="page-intro"><h1 class="page-heading">${addingHint ? "İpucu ekle" : editing ? "Kelimeyi düzenle" : "Kelime ekle"}</h1><p class="page-subtitle">${addingHint ? "Bu kelime için resim veya İngilizce cümle ekle. Kaydettikten sonra soruya döneceksin." : "Kelime anlamını, cümlesini ve görselini hesabına kaydet."}</p></header><form id="wordForm" class="content-card content-grid"><div class="form-grid"><label class="field">İngilizce kelime<input name="en" maxlength="100" required value="${escape(editing?.en ?? "")}" placeholder="Örn. curious"></label><label class="field">Türkçe karşılığı<input name="tr" maxlength="800" required value="${escape(editing?.tr ?? "")}" placeholder="meraklı"><span class="field-hint">Birden fazla anlamı virgül veya / ile ayırabilirsin.</span></label><label class="field">İngilizce örnek cümle<textarea name="sentence" maxlength="800" placeholder="She is curious about the world.">${escape(editing?.sentence ?? "")}</textarea><span class="field-hint">İsteğe bağlı · Kelimeyi cümle içinde hatırlamana yardımcı olur.</span></label><p id="formNotice" role="status" class="form-notice"></p><div class="form-actions">${button("cancel-edit", "Vazgeç")}<button type="submit" class="primary-button">${editing ? "Kaydet" : "Kelimeyi ekle"}</button></div></div><aside class="form-grid"><label class="upload-box"><input name="image" type="file" accept="image/jpeg,image/png,image/webp"><span class="upload-placeholder"><span class="upload-icon">＋</span><p>Kelime için görsel ekle</p><small>JPG, PNG veya WebP · En fazla 5 MB</small></span><img class="upload-preview" alt="Seçilen görselin önizlemesi"></label><p id="imageNotice" class="upload-hint" role="status">Dosya seç, sürükle veya kopyaladığın görseli yapıştır.</p><div class="image-search-row">${button("image-search", "Google görsel ara ↗", "secondary image-search-button")}<small>Bulduğun görseli kopyalayıp buraya yapıştır veya indirip yükle.</small></div>${editing?.image ? `<img class="image-preview" data-word-image="${escape(editing.id)}" alt="Mevcut görsel">` : ""}<article class="ai-card"><h3>AI ile destekle</h3><p>Kelime için Türkçe anlam ve basit bir İngilizce cümle önerisi al.</p>${button("ai-word", "✦ AI ile öner")}</article></aside></form>`;
}
export function wordList(words: Word[], search: string, editingLocked = false) {
  const filtered = words.filter((word) =>
    `${word.en} ${word.tr}`
      .toLocaleLowerCase("tr")
      .includes(search.toLocaleLowerCase("tr")),
  );
  return `<header class="page-intro"><h1 class="page-heading">Kelimelerim</h1><p class="page-subtitle">Kelime ilerlemeni ve tekrar zamanlarını gör.</p></header>${words.length === 0 ? `<section class="notice"><p>Masaüstü verilerini bu boş hesabına bir kez taşıyabilirsin. Kelimeler, görseller ve çalışma geçmişin korunur.</p><label>Masaüstü JSON dosyasını seç<input id="desktopBackup" type="file" accept=".json,application/json" aria-label="Masaüstü JSON dosyasını seç"></label></section>` : ""}${editingLocked ? '<p class="notice">Kelime ekleme ve düzenleme, günlük alıştırmayı iki yönde tamamladığında açılır.</p>' : ""}<div class="list-tools"><div class="search-wrap"><input class="search-input" id="search" type="text" placeholder="Kelime veya anlam ara..." aria-label="Kelimelerde ara" value="${escape(search)}"></div>${search ? button("clear-search", "×", "small-icon clear-search", 'aria-label="Aramayı temizle"') : ""}<span class="result-count">${filtered.length.toLocaleString("tr-TR")} kelime</span></div><section class="content-card"><div class="table-wrap"><table><thead><tr><th>İngilizce</th><th>Türkçe</th><th>Soruldu</th><th>Doğru / Yanlış</th><th>Başarı ve tekrar</th><th>İşlemler</th></tr></thead><tbody>${
    filtered
      .map(
        (word) =>
          `<tr><td class="word-cell">${escape(word.en)}${word.sentence ? '<small class="word-badge">cümle</small>' : ""}</td><td>${escape(word.tr)}</td><td>${word.asked}</td><td>${word.correct} / ${word.incorrect}<small class="detail">İpucu: ${word.hintUsed ?? 0}</small></td><td>${percent(word.correct, word.asked)}<small class="detail">Zorluk: ${(word.difficulty ?? 1).toFixed(1)}<br>Son soru: ${date(word.lastAskedDate)}<br>Tekrar: ${date(word.nextReviewDate)}</small>${
            word.directionReview
              ? `<details class="direction-detail"><summary>Yönler</summary>${(
                  ["en2tr", "tr2en"] as const
                )
                  .map((direction) => {
                    const value = word.directionReview![direction];
                    return `<p>${direction === "en2tr" ? "İngilizce → Türkçe" : "Türkçe → İngilizce"}<br>Genel: ${percent(value.correct, value.asked)} · ${value.asked} cevap<br>İlk deneme: ${percent(value.recallCorrect, value.recallAsked)} · ${value.recallAsked} deneme<br>Tekrar: ${date(value.nextReviewDate)}</p>`;
                  })
                  .join("")}</details>`
              : ""
          }</td><td><div class="row-actions">${button("learned", word.learned ? "★" : "☆", "small-icon", `data-id="${escape(word.id)}" aria-label="${word.learned ? "Öğrenildi işaretini kaldır" : "Öğrenildi işaretle"}"`)}${button("edit", "✎", "small-icon", `data-id="${escape(word.id)}" aria-label="Düzenle" ${editingLocked ? 'disabled title="Önce günlük alıştırmayı tamamla"' : ""}`)}${button("delete", "×", "small-icon", `data-id="${escape(word.id)}" aria-label="Sil"`)}</div></td></tr>`,
      )
      .join("") || '<tr><td colspan="6">Kelime bulunamadı.</td></tr>'
  }</tbody></table></div></section>`;
}
function directionSummary(words: Word[]) {
  const rows = (
    [
      ["en2tr", "İngilizce → Türkçe"],
      ["tr2en", "Türkçe → İngilizce"],
    ] as const
  ).map(([key, label]) => {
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
    return `<tr><th scope="row">${label}</th><td>${totals.asked.toLocaleString("tr-TR")}</td><td>${totals.correct.toLocaleString("tr-TR")} / ${totals.incorrect.toLocaleString("tr-TR")}</td><td>${percent(totals.correct, totals.asked)}</td><td>${totals.recallAsked.toLocaleString("tr-TR")}</td><td>${totals.recallCorrect.toLocaleString("tr-TR")} / ${totals.recallSupported.toLocaleString("tr-TR")} / ${recallWrong.toLocaleString("tr-TR")}</td></tr>`;
  });
  return `<section class="content-card direction-summary"><h2>Çeviri yönlerine göre toplam</h2><p>Genel başarı, her yöndeki tüm normal çalışma cevaplarını içerir. İlk tekrar, kelime ilk öğrenildikten sonraki günlerde o yönde verilen günlük ilk cevaptır.</p><div class="table-wrap"><table><thead><tr><th>Yön</th><th>Toplam cevap</th><th>Doğru / Yanlış</th><th>Genel başarı</th><th>İlk tekrar</th><th>Desteksiz / Destekli / Yanlış</th></tr></thead><tbody>${rows.join("")}</tbody></table></div><p class="direction-summary-note">Ek çalışma ve yönü bilinmeyen eski masaüstü cevapları bu yön toplamlarına dahil değildir. Bu sayılar tüm kayıtlı geçmişi kapsar; üstteki üç günlük öğrenme puanı ayrı hesaplanır.</p></section>`;
}

export function statsOverview(data: AppState) {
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
  return `<header class="page-intro"><h1 class="page-heading">İstatistik</h1><p class="page-subtitle">Günlük çalışma ve kalıcı öğrenme ilerlemen.</p></header><section class="stat-summary"><article class="summary-tile"><span>Son 3 gün öğrenme</span><strong class="accent">${Math.round(data.study.rate * 100)}%</strong></article><article class="summary-tile"><span>Toplam çalışma günü</span><strong>${data.dailyStats.length}</strong></article><article class="summary-tile"><span>Toplam cevap</span><strong>${answers.toLocaleString("tr-TR")}</strong></article><article class="summary-tile"><span>Bugünkü yeni kelime sınırı</span><strong>${data.study.introduced} / ${data.study.newLimit}</strong><div class="progress-track"><span style="width:${goal}%"></span></div></article></section>${directionSummary(data.words)}`;
}
export function statsTable(days: Daily[], selectedDay: Daily | null) {
  return `<h2>Günlük çalışma</h2><p>Yeni: bugün ilk kez çalışılan kelimeler. Öğrenilen: yeni kelimelerden en az bir kez ipucusuz doğru bilinenler. Kalıcı öğrenme için tekrarlar devam eder.</p><div class="table-wrap"><table><thead><tr><th>Tarih</th><th>Yeni</th><th>Öğrenilen</th><th>Eski tekrar</th><th>Doğru / Yanlış</th><th>Başarı</th><th>İpucu</th><th></th></tr></thead><tbody>${days.map((day) => `<tr><td>${date(day.date)}</td><td>${(day.newWords ?? []).length}</td><td>${(day.newWords ?? []).filter((word) => word.learned).length}</td><td>${day.oldReviews}<small class="detail">${(day.oldIds ?? []).length} farklı kelime</small></td><td>${day.correct} / ${day.incorrect}</td><td>${percent(day.correct, day.correct + day.incorrect)}</td><td>${day.hints}</td><td>${button("day-words", "Kelimeler", "secondary compact", `data-date="${escape(day.date)}"`)}</td></tr>`).join("") || '<tr><td colspan="8">Henüz çalışma kaydı yok.</td></tr>'}</tbody></table></div><p>Genel başarı tüm cevapları içerir. Üç günlük öğrenme puanı, her yönün günlük ilk denemesini esas alır. Ek çalışma kayıtları değiştirmez.</p>${selectedDay ? `<dialog id="dayDialog"><div class="dialog-head"><h2>${date(selectedDay.date)} · Yeni kelimeler</h2>${button("close-day", "×", "dialog-close", 'aria-label="Kapat"')}</div><ul>${(selectedDay.newWords ?? []).map((word) => `<li><b>${escape(word.en)}</b> — ${escape(word.tr)} ${word.learned ? "✓" : ""}</li>`).join("") || "<li>Bu gün yeni kelime çalışılmadı.</li>"}</ul></dialog>` : ""}`;
}
export function guide(data?: AppState) {
  const score = data
    ? `<section class="guide-score" aria-label="Güncel öğrenme puanın"><span>SON 3 TAKVİM GÜNÜ</span><strong>${Math.round(data.study.rate * 100)}% öğrenme puanı</strong><p>${data.study.total} ölçülebilir ilk deneme · Bugün ${data.study.introduced} / ${data.study.newLimit} yeni kelime</p><p>Üstteki genel başarı tüm normal çalışma cevaplarını içerir. Bu puan yalnızca kalıcılık için ölçülen ilk denemeleri içerir.</p></section>`
    : "";
  const sections = [
    {
      title: "1. Günlük çalışma ve soru sırası",
      body: `<p>İngilizce → Türkçe, Türkçe → İngilizce veya karışık yönü seçebilirsin. Her yönün tekrar tarihi ve başarı kaydı ayrıdır. Karışık modda aynı kelime iki yönde de gelebilir; tek yön seçersen yalnız o yöndeki sorular gelir.</p><p>Önce aynı gün yeniden sorulması gerekenler ve zamanı gelen tekrarlar çalışılır. Aynı tarihte zorlanılan yönler öne çıkar; mümkün olduğunda aynı kelime art arda sorulmaz. Sonra günlük limite göre yeni kelime açılır. Cevabı Kontrol et veya Enter ile gönderir, sonucu gördükten sonra aynı düğmeyle sonraki soruya geçersin.</p>`,
    },
    {
      title: "2. Doğru, yanlış ve tekrar aralıkları",
      body: `<p>Bir kelimeyi ilk öğrendiğin gün, ilgili yön yarına planlanır. Sonraki günlerde o yönün ilk denemesinde desteksiz doğru bildiğinde aralık sırasıyla 1, 2, 3, 7, 14 ve 30 güne kadar uzar. Son ilk denemelerdeki başarı düşükse bu aralık 1 veya 3 günle sınırlanabilir.</p><p>Yanlış veya ipucu/cümle desteğiyle doğru cevap o yönün serisini ve aşamasını sıfırlar. Kelime genellikle araya üç cevap girdikten sonra aynı gün yeniden gelir ve yarına da planlanır. Başka soru kalmadıysa daha erken gelebilir. Aynı gün sonraki desteksiz doğru, yakın tekrarı bitirir; o günün ilk denemesini değiştirmez veya aşamayı ilerletmez. Diğer çeviri yönünün aşaması etkilenmez.</p>`,
    },
    {
      title: "3. Öğrenme puanı ve yeni kelime limiti",
      body: `<p>Son üç takvim gününde her kelimenin her yöndeki günlük ilk kalıcılık denemesi sayılır. İlk öğrenme günündeki cevaplar bu ölçüme girmez. Desteksiz doğru 1 puan, ipucu veya cümle desteğiyle doğru 0,5 puan, yanlış 0 puandır. Aynı cevapta iki desteği kullanmak puanı ikinci kez düşürmez.</p><p><strong>Öğrenme puanı = ilk denemelerden kazanılan puan ÷ ölçülen ilk deneme sayısı × 100.</strong> Günlük sonraki cevaplar genel başarıyı ve çalışma kayıtlarını etkiler; öğrenme puanını değiştirmez.</p><div class="guide-table-wrap"><table class="guide-table"><thead><tr><th>Öğrenme puanı</th><th>Günlük yeni kelime</th></tr></thead><tbody><tr><td>%70 altı</td><td>0</td></tr><tr><td>%70–79</td><td>1</td></tr><tr><td>%80–89</td><td>3</td></tr><tr><td>%90 ve üzeri</td><td>5</td></tr></tbody></table></div><p>Ölçülebilir ilk deneme henüz yoksa limit 1'dir. Önce zamanı gelen tekrarlar tamamlanır; çalışılmamış kelime kalmadıysa yeni kelime gelmez.</p>`,
    },
    {
      title: "4. İpucu ve ipucu ekleme",
      body: `<p>İpucu göster, kelimeye kaydedilmiş resmi ve İngilizce örnek cümleyi açar. İkisi de yoksa önce mevcut cevap yanlış olarak kaydedilir, ardından yalnızca o kelimenin düzenleme ekranı açılır. Kaydetmek veya vazgeçmek kaydedilen yanlışı geri almaz; soruya döndüğünde sonraki kelimeye geçebilirsin. Düzenleme ekranını açmak aynı cevap için ikinci bir yanlış oluşturmaz. Ek çalışmada yanlış sonucu gösterilir ama kayıtlı istatistikler değişmez.</p><p>Görseli dosyadan seçebilir, sürükleyebilir veya panodan yapıştırabilirsin. İngilizce cümle doğrudan yazılabilir. İpucu ile doğru bilmek günlük doğru sayılır ama kalıcılık ilk denemesinde yarım puan getirir ve o yön kısa aralıkla yeniden sorulur.</p>`,
    },
    {
      title: "5. İsteğe bağlı cümle desteği",
      body: `<p>İngilizce → Türkçe yönünde en az iki yanlış birikmiş ve o yöndeki ağırlıklı başarı %70'in altındaysa cümle desteği teklif edilir. İki yanlışın art arda olması gerekmez. Teklifi kabul etmeden AI isteği gönderilmez ve cümle sorusu açılmaz.</p><p>Kayıtlı iki örnek varsa yeniden kullanılır; yoksa AI iki kısa İngilizce örnek üretip kelimeye kaydeder. Farklı anlamlar örneklenebilir. Cümle gerçekten gösterilirse cevap destekli sayılır; teklifi görmek veya AI hatası almak sayılmaz. İki cümle destekli sorunun ardından en az bir cümlesiz soru gelir.</p>`,
    },
    {
      title: "6. Anlamlar ve cevap kontrolü",
      body: `<p>Türkçe karşılıkları virgül veya / ile ayırabilirsin. Örneğin “miss → özlemek / kaçırmak” için kayıtlı karşılıklardan biri yeterlidir. Birden fazla cevap yazarsan yazdıklarının hepsi kayıtlı karşılıklar arasında olmalıdır.</p><p>Cümle içinde başka bir anlam gösterilse bile kelimeye kaydedilmiş Türkçe karşılıklardan biri kabul edilir; cevap sonrasında cümledeki anlam ayrıca gösterilir. Kayıtlı olmayan eş anlamlılar ve yazım hataları otomatik doğru sayılmaz.</p>`,
    },
    {
      title: "7. Sesli okuma",
      body: `<p>Yalnızca İngilizce seslendirilir. İngilizce soru gösterildiğinde kelime okunur; o yönde kayıtlı cümle ipucu açıldığında cümle de okunur. Hoparlör düğmeleriyle tekrar dinleyebilirsin.</p><p>Türkçe → İngilizce sorusunda cevap verilmeden önce İngilizce kelime veya cümle seslendirilmez; örnek cümlede hedef kelime gizlenir. Cevaptan sonra İngilizce kelime okunur.</p>`,
    },
    {
      title: "8. Ek çalışma",
      body: `<p>Günlük çalışma bittikten sonra daha önce cevapladığın kelimelerle serbest pratik yapabilirsin. Kelimeler karıştırılır; tur bitince yeni karışık tur başlar. İstediğin zaman Ek çalışmayı bitir ile çıkabilirsin.</p><p>Ek çalışma yeni kelime açmaz. Doğru, yanlış ve ipucu cevapları; kayıtlı başarıyı, öğrenme puanını, zorluğu, tekrar tarihlerini veya günlük istatistikleri değiştirmez.</p>`,
    },
    {
      title: "9. İstatistikler, özet ve Öğrenildi yıldızı",
      body: `<p>İstatistik ekranı İngilizce → Türkçe ve Türkçe → İngilizce yönleri için tüm kayıtlı cevapların doğru/yanlış toplamını, genel başarısını ve ilk tekrar sonuçlarını ayrı gösterir. Yönü bilinmeyen eski masaüstü cevapları bu yön toplamına girmez. Günlük tablo her günün yeni kelime, eski tekrar cevabı, doğru, yanlış, başarı ve ipucu sayılarını gösterir. Eski tekrar, cevap sayısıdır; farklı kelime sayısı ayrıca yazılır. Günlük “öğrenilen”, o gün yeni gelenlerden en az bir kez desteksiz doğru bildiklerindir; kalıcı öğrenme garantisi değildir.</p><p>Kelimelerim'deki yıldızla bir kelimeyi Öğrenildi olarak işaretlersen iki yönü 14 gün sonrasına planlanır; işareti kaldırırsan bugüne alınır. Çalışma sonunda bugünün sonuçları ve yarının tahmini tekrar/yeni kelime sayısı gösterilir. Tahmin gelecekteki cevaplarına göre değişebilir.</p>`,
    },
    {
      title: "10. Kelimeler, AI ve hesabın",
      body: `<p>Günlük alıştırmayı iki yönde tamamladıktan sonra kelime ekleyebilir ve düzenleyebilirsin. Tamamlanana kadar kelime ekleme, düzenleme ve görsel yükleme kapalıdır. Boş bir hesapta önce başlangıç kelimelerini ekleyebilirsin. Tek istisna, İpucu göster ile açılan ipucusuz kelimedir: cevap önce yanlış kaydedilir ve yalnızca ilgili kelimeyi düzenleyebilirsin. Sonraki soruya geçince bu istisna kapanır. Kelimelerini arayabilir ve silebilirsin. Aynı İngilizce kelime yeniden eklenemez. Kelimelerim tablosunda iki yönün çalışma sonuçları ve sonraki tekrarları ayrı görülebilir. Eski masaüstü cevaplarının bilinmeyen yönleri tahmin edilmez.</p><p>AI ile öner Türkçe anlam ve İngilizce cümle hazırlar; kaydetmeden önce kontrol edebilirsin. Google görsel ara dışarıda arama açar; bulduğun resmi kopyalayıp yapıştırır veya indirip yüklersin. Görsel kaydetmeden önce önizlenir; en fazla 5 MB JPG, PNG veya WebP kabul edilir.</p><p>Kelimelerin, görsellerin ve ilerlemen hesabına bağlı veritabanında saklanır. Aynı hesapla başka cihazdan devam edebilirsin. Masaüstü JSON aktarımı yalnızca boş hesaba bir kez yapılır; web uygulamasında günlük yedek indirme akışı yoktur.</p>`,
    },
  ];
  return `<header class="page-intro"><h1 class="page-heading">Vocab nasıl çalışır?</h1><p class="page-subtitle">Günlük planın, tekrar kuralları ve çalışma araçları.</p></header>${score}<section class="guide-list">${sections.map((section, index) => `<details class="guide-item" ${index === 0 ? "open" : ""}><summary>${section.title}</summary><div class="guide-copy">${section.body}</div></details>`).join("")}</section>`;
}
