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
export function tabs(tab: Tab) {
  const items: [Tab, string][] = [
    ["practice", "Alıştırma"],
    ["add", "Kelime Ekle"],
    ["words", "Kelimelerim"],
    ["stats", "İstatistik"],
    ["guide", "Nasıl çalışır?"],
  ];
  return `<nav class="main-nav" aria-label="Sayfalar">${items.map(([id, title]) => `<button data-tab="${id}" class="nav-button" ${tab === id ? 'aria-current="page"' : ""}>${title}</button>`).join("")}</nav>`;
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
  )}</strong></div><div class="stat-row"><span>Öğrenildi</span><strong>${view.data.words.filter((item) => item.learned).length}</strong></div></article><article class="streak-card"><div class="streak-head"><p class="streak-title">Öğrenme serisi</p><strong class="streak-count">${learningStreak(view)} gün</strong></div><div class="streak-days" aria-label="Son yedi gün">${Array.from({ length: 7 }, (_, index) => `<span class="${view.data.dailyStats.some((day) => day.date === shiftDay(localDay(), index - 6) && day.correct + day.incorrect > 0) ? "active" : ""}"></span>`).join("")}</div><p class="streak-note">Günlük hedefin <strong>${goal}%</strong> tamamlandı</p></article></aside><div class="study-column"><div class="work-toolbar"><span class="direction-toggle"><span>EN</span><span class="swap">⇄</span><span>TR</span></span><select id="direction" class="filter-button" aria-label="Soru yönü"><option value="mixed" ${view.direction === "mixed" ? "selected" : ""}>Karışık</option><option value="en2tr" ${view.direction === "en2tr" ? "selected" : ""}>İngilizce → Türkçe</option><option value="tr2en" ${view.direction === "tr2en" ? "selected" : ""}>Türkçe → İngilizce</option></select></div><article class="practice-card"><p class="practice-direction">${englishPrompt ? "İngilizce → Türkçe" : "Türkçe → İngilizce"}</p>${extra ? `<p class="extra-status">Ek çalışma · ${view.extraCount} cevap · puan ve tekrar planı etkilenmez</p>` : ""}<div class="word-display ${example ? "context-prompt" : ""}">${example ? markedSentence(example.sentence, word.en, false) : escape(englishPrompt ? word.en : word.tr)}</div>${englishPrompt || result ? button("speak-word", "🔊", "speaker", 'aria-label="İngilizce kelimeyi dinle"') : ""}${example ? '<p class="context-label">Koyu kelimenin Türkçe karşılığını yaz.</p>' : ""}<div class="answer-area"><label class="answer-label" for="answer">${answerLabel}</label><form id="answerForm"><input class="answer-input" id="answer" name="given" autocomplete="off" placeholder="Karşılığını yaz..." aria-label="Cevabın" value="${escape(view.given)}" ${result || busy ? "readonly" : ""}><div class="answer-actions"><button class="primary-button" ${busy ? "disabled" : ""}>${result ? "Sonraki kelime" : busy ? "Kontrol ediliyor…" : "Kontrol et"}</button>${!result ? button("hint", hint ? "İpucu açık" : "İpucu göster") : ""}<p class="keyboard-hint">Enter ile kontrol et</p></div></form>${feedback}</div>${!result && englishPrompt && question.contextEligible && !context && !extra ? `<div class="context-offer"><p>Bu kelimede zorlandın. Cümle desteği ekleyelim mi?</p>${button("context", view.contextError ? "↻ Tekrar dene" : "Cümle desteği ekle", "neutral-button")}${view.contextError ? `<p class="error">${escape(view.contextError)}</p>` : ""}<small>Cümle desteğiyle doğru cevap öğrenme puanında yarım sayılır.</small></div>` : ""}${sentenceVisible && (sentence || word.image) ? `<div class="sentence">${word.image ? `<img class="word-image" data-word-image="${escape(word.id)}" alt="${escape(word.en)} görseli">` : ""}${sentence && !example ? `<p>${markedSentence(sentence, word.en, hide)}</p>` : ""}${sentence && !hide ? button("speak-sentence", "🔊 Cümleyi dinle") : ""}${hide && sentence ? "<small>Cevabı açıklamamak için seslendirme, cevap verdikten sonra açılır.</small>" : ""}${button("edit-current", "Resmi veya cümleyi düzenle", "text-button")}</div>` : ""}</article><div class="practice-footer"><p class="practice-note">${extra ? "Serbest pratik: cevaplar istatistiklerini ve tekrar planını etkilemez." : "Yanlış kelimeler daha kısa aralıklarla tekrar gelir."}</p>${extra ? button("stop-extra", "Ek çalışmayı bitir", "outline-button") : ""}</div></div></section>`;
}
export function wordForm(editing: Word | null) {
  return `<header class="page-intro"><h1 class="page-heading">${editing ? "Kelimeyi düzenle" : "Kelime ekle"}</h1><p class="page-subtitle">Kelime anlamını, cümlesini ve görselini hesabına kaydet.</p></header><form id="wordForm" class="content-card content-grid"><div class="form-grid"><label class="field">İngilizce kelime<input name="en" maxlength="100" required value="${escape(editing?.en ?? "")}" placeholder="Örn. curious"></label><label class="field">Türkçe karşılığı<input name="tr" maxlength="800" required value="${escape(editing?.tr ?? "")}" placeholder="meraklı"><span class="field-hint">Birden fazla anlamı virgül veya / ile ayırabilirsin.</span></label><label class="field">İngilizce örnek cümle<textarea name="sentence" maxlength="800" placeholder="She is curious about the world.">${escape(editing?.sentence ?? "")}</textarea><span class="field-hint">İsteğe bağlı · Kelimeyi cümle içinde hatırlamana yardımcı olur.</span></label><p id="formNotice" role="status" class="form-notice"></p><div class="form-actions">${button("cancel-edit", "Vazgeç")}<button type="submit" class="primary-button">${editing ? "Kaydet" : "Kelimeyi ekle"}</button></div></div><aside class="form-grid"><label class="upload-box"><input name="image" type="file" accept="image/jpeg,image/png,image/webp"><span class="upload-placeholder"><span class="upload-icon">＋</span><p>Kelime için görsel ekle</p><small>JPG, PNG veya WebP · En fazla 5 MB</small></span><img class="upload-preview" alt="Seçilen görselin önizlemesi"></label><p id="imageNotice" class="upload-hint" role="status">Dosya seç, sürükle veya kopyaladığın görseli yapıştır.</p><div class="image-search-row">${button("image-search", "Google görsel ara ↗", "secondary image-search-button")}<small>Bulduğun görseli kopyalayıp buraya yapıştır veya indirip yükle.</small></div>${editing?.image ? `<img class="image-preview" data-word-image="${escape(editing.id)}" alt="Mevcut görsel">` : ""}<article class="ai-card"><h3>AI ile destekle</h3><p>Kelime için Türkçe anlam ve basit bir İngilizce cümle önerisi al.</p>${button("ai-word", "✦ AI ile öner")}</article></aside></form>`;
}
export function wordList(words: Word[], search: string) {
  const filtered = words.filter((word) =>
    `${word.en} ${word.tr}`
      .toLocaleLowerCase("tr")
      .includes(search.toLocaleLowerCase("tr")),
  );
  return `<header class="page-intro"><h1 class="page-heading">Kelimelerim</h1><p class="page-subtitle">Kelime ilerlemeni ve tekrar zamanlarını gör.</p></header>${words.length === 0 ? `<section class="notice"><p>Masaüstü verilerini bu boş hesabına bir kez taşıyabilirsin. Kelimeler, görseller ve çalışma geçmişin korunur.</p><label>Masaüstü JSON dosyasını seç<input id="desktopBackup" type="file" accept=".json,application/json" aria-label="Masaüstü JSON dosyasını seç"></label></section>` : ""}<div class="list-tools"><div class="search-wrap"><input class="search-input" id="search" type="text" placeholder="Kelime veya anlam ara..." aria-label="Kelimelerde ara" value="${escape(search)}"></div>${search ? button("clear-search", "×", "small-icon clear-search", 'aria-label="Aramayı temizle"') : ""}<span class="result-count">${filtered.length.toLocaleString("tr-TR")} kelime</span></div><section class="content-card"><div class="table-wrap"><table><thead><tr><th>İngilizce</th><th>Türkçe</th><th>Soruldu</th><th>Doğru / Yanlış</th><th>Başarı ve tekrar</th><th>İşlemler</th></tr></thead><tbody>${
    filtered
      .map(
        (word) =>
          `<tr><td class="word-cell">${escape(word.en)}${word.sentence ? '<small class="word-badge">cümle</small>' : ""}</td><td>${escape(word.tr)}</td><td>${word.asked}</td><td>${word.correct} / ${word.incorrect}<small class="detail">Art arda yanlış: ${word.wrongStreak ?? 0}<br>İpucu: ${word.hintUsed ?? 0}</small></td><td>${percent(word.correct, word.asked)}<small class="detail">Zorluk: ${(word.difficulty ?? 1).toFixed(1)}<br>Son soru: ${date(word.lastAskedDate)}<br>Tekrar: ${date(word.nextReviewDate)}</small>${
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
          }</td><td><div class="row-actions">${button("learned", word.learned ? "★" : "☆", "small-icon", `data-id="${escape(word.id)}" aria-label="${word.learned ? "Öğrenildi işaretini kaldır" : "Öğrenildi işaretle"}"`)}${button("edit", "✎", "small-icon", `data-id="${escape(word.id)}" aria-label="Düzenle"`)}${button("delete", "×", "small-icon", `data-id="${escape(word.id)}" aria-label="Sil"`)}</div></td></tr>`,
      )
      .join("") || '<tr><td colspan="6">Kelime bulunamadı.</td></tr>'
  }</tbody></table></div></section>`;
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
  return `<header class="page-intro"><h1 class="page-heading">İstatistik</h1><p class="page-subtitle">Günlük çalışma ve kalıcı öğrenme ilerlemen.</p></header><section class="stat-summary"><article class="summary-tile"><span>Son 3 gün öğrenme</span><strong class="accent">${Math.round(data.study.rate * 100)}%</strong></article><article class="summary-tile"><span>Toplam çalışma günü</span><strong>${data.dailyStats.length}</strong></article><article class="summary-tile"><span>Toplam cevap</span><strong>${answers.toLocaleString("tr-TR")}</strong></article><article class="summary-tile"><span>Bugünkü yeni kelime sınırı</span><strong>${data.study.introduced} / ${data.study.newLimit}</strong><div class="progress-track"><span style="width:${goal}%"></span></div></article></section>`;
}
export function statsTable(days: Daily[], selectedDay: Daily | null) {
  return `<h2>Günlük çalışma</h2><p>Yeni: bugün ilk kez çalışılan kelimeler. Öğrenilen: yeni kelimelerden en az bir kez ipucusuz doğru bilinenler. Kalıcı öğrenme için tekrarlar devam eder.</p><div class="table-wrap"><table><thead><tr><th>Tarih</th><th>Yeni</th><th>Öğrenilen</th><th>Eski tekrar</th><th>Doğru / Yanlış</th><th>Başarı</th><th>İpucu</th><th></th></tr></thead><tbody>${days.map((day) => `<tr><td>${date(day.date)}</td><td>${(day.newWords ?? []).length}</td><td>${(day.newWords ?? []).filter((word) => word.learned).length}</td><td>${day.oldReviews}<small class="detail">${(day.oldIds ?? []).length} farklı kelime</small></td><td>${day.correct} / ${day.incorrect}</td><td>${percent(day.correct, day.correct + day.incorrect)}</td><td>${day.hints}</td><td>${button("day-words", "Kelimeler", "secondary compact", `data-date="${escape(day.date)}"`)}</td></tr>`).join("") || '<tr><td colspan="8">Henüz çalışma kaydı yok.</td></tr>'}</tbody></table></div><p>Genel başarı tüm cevapları içerir. Üç günlük öğrenme puanı, her yönün günlük ilk denemesini esas alır. Ek çalışma kayıtları değiştirmez.</p>${selectedDay ? `<dialog id="dayDialog"><div class="dialog-head"><h2>${date(selectedDay.date)} · Yeni kelimeler</h2>${button("close-day", "×", "dialog-close", 'aria-label="Kapat"')}</div><ul>${(selectedDay.newWords ?? []).map((word) => `<li><b>${escape(word.en)}</b> — ${escape(word.tr)} ${word.learned ? "✓" : ""}</li>`).join("") || "<li>Bu gün yeni kelime çalışılmadı.</li>"}</ul></dialog>` : ""}`;
}
export function guide() {
  return `<header class="page-intro"><h1 class="page-heading">Vocab nasıl çalışır?</h1><p class="page-subtitle">Tekrar aralıkları, öğrenme puanı ve çalışma araçları.</p></header><section class="guide-list"><details class="guide-item" open><summary>Günlük çalışma ve tekrar</summary><div class="guide-copy"><p>Önce zamanı gelen tekrarlar ve zorlandığın kelimeler sorulur. Her çeviri yönünün başarısı, serisi ve tekrar günü ayrı tutulur. Aynı gün cevabını yeniden bildiğinde günlük başarı artar; aynı yönün öğrenme aralığı tekrar uzamaz.</p><p>Farklı günlerde desteksiz doğru cevaplar tekrar aralığını 1, 2, 3, 7, 14 ve 30 güne taşır. Yanlış cevap veya ipucu/cümle desteğiyle verilen doğru cevap o yönün serisini sıfırlar; kelime aynı çalışmada yeniden sorulur ve ertesi gün tekrar edilir.</p></div></details><details class="guide-item"><summary>Öğrenme puanı ve yeni kelimeler</summary><div class="guide-copy"><p>Üstteki öğrenme puanı son üç takvim gününde her kelimenin, her yönünün günlük ilk kalıcılık denemesine dayanır. İlk öğrenme günü puana girmez; sonraki günlerdeki ilk deneme ölçülür. Desteksiz doğru 1, ipucu veya cümle desteğiyle doğru 0,5, yanlış 0 puandır. Aynı günkü sonraki cevaplar bu puanı değiştirmez.</p><p>Öğrenme puanı %70'in altındaysa yeni kelime açılmaz. %70–79 arasında 1, %80–89 arasında 3, %90 ve üzerinde 5 yeni kelime açılır. Henüz kalıcılık ölçümü yoksa başlangıç limiti günde 1 kelimedir. Önce zamanı gelen tekrarları tamamlaman gerekir.</p></div></details><details class="guide-item"><summary>İpucu, cümle ve seslendirme</summary><div class="guide-copy"><p>İpucu görseli ve kayıtlı İngilizce cümleyi gösterir. İngilizce sorulurken kelime seslendirilir. Türkçeden İngilizceye sorulurken cevap açıklanmadan İngilizce seslendirme yapılmaz; cevap sonrasında İngilizce okunur.</p><p>İngilizceden Türkçeye sorulan zor kelimelerde cümle desteğini sen seçersin. AI örnekleri oluşturulur ve veritabanına kaydedilir. Çok anlamlı kelimelerde kayıtlı Türkçe karşılıklardan biri kabul edilir.</p></div></details><details class="guide-item"><summary>Ek çalışma</summary><div class="guide-copy"><p>Daha önce çalıştığın kelimeleri karışık tekrar edersin. İstediğin zaman bitirebilirsin. Ek çalışma doğru/yanlış sayılarını, öğrenme puanını, tekrar tarihlerini veya günlük istatistikleri değiştirmez.</p></div></details><details class="guide-item"><summary>Hesap ve kayıtlar</summary><div class="guide-copy"><p>Kelimelerin, resimlerin ve çalışma geçmişin hesabına bağlı olarak veritabanına kaydedilir. Aynı hesapla başka cihazda giriş yaparak devam edebilirsin. Kelime eklerken Google görsellerinde arayıp bulduğun dosyayı yükleyebilirsin. Masaüstü JSON aktarımı yalnızca boş hesaba yapılabilir.</p></div></details></section>`;
}
