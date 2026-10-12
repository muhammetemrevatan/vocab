import type {
  AppState,
  AnswerResult,
  ContextPack,
  Daily,
  Question,
  Tab,
  Word,
} from "./types";
import { date, escape, markedSentence, percent } from "./ui";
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
) =>
  `<button type="button" class="${style}" data-action="${action}" ${attributes}>${label}</button>`;
export function header(data: AppState) {
  const correct = data.words.reduce((sum, word) => sum + word.correct, 0);
  const asked = data.words.reduce((sum, word) => sum + word.asked, 0);
  const chip = (value: unknown, title: string) =>
    `<span class="chip"><b>${escape(value)}</b> ${title}</span>`;
  return `<header><div><h1>Vocab</h1><p>İngilizce ⇄ Türkçe kelime çalışması</p></div><div class="chips">${chip(data.words.length, "kelime")}${chip(percent(correct, asked), "başarı")}${chip(`${Math.round(data.study.rate * 100)}%`, "3 günlük öğrenme")}</div>${button("logout", "Çıkış", "logout")}</header>`;
}
export function tabs(tab: Tab) {
  const items: [Tab, string][] = [
    ["practice", "Alıştırma"],
    ["add", "Kelime Ekle"],
    ["words", "Kelimelerim"],
    ["stats", "İstatistik"],
    ["guide", "Nasıl çalışır?"],
  ];
  return `<nav class="tabs" aria-label="Sayfalar">${items.map(([id, title]) => `<button data-tab="${id}" class="tab ${tab === id ? "active" : ""}" ${tab === id ? 'aria-current="page"' : ""}>${title}</button>`).join("")}</nav>`;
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
    return `<div class="empty"><h2>${extra ? "Ek çalışma tamamlandı." : "Bugünkü çalışma tamamlandı."}</h2><p>Bugün ${count} farklı kelime çalıştın (${answers} cevap).</p><p>Doğru: ${today?.correct ?? 0} · Yanlış: ${today?.incorrect ?? 0} · Başarı: ${percent(today?.correct ?? 0, answers)}</p><p>Yeni kelime sınırı: ${view.data.study.newLimit}/gün.<br>Üç günlük öğrenme puanı: ${Math.round(view.data.study.rate * 100)}%</p>${forecast}${button("start-extra", "Ek çalışma", "primary")}${button("stats", "İstatistik")}</div>`;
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
  return `<div class="workbar"><span class="pill">${englishPrompt ? "İngilizce → Türkçe" : "Türkçe → İngilizce"}</span>${extra ? '<span class="pill">Ek çalışma · puanı değiştirmez</span>' : ""}<select id="direction" aria-label="Soru yönü"><option value="mixed" ${view.direction === "mixed" ? "selected" : ""}>Karışık</option><option value="en2tr" ${view.direction === "en2tr" ? "selected" : ""}>İngilizce → Türkçe</option><option value="tr2en" ${view.direction === "tr2en" ? "selected" : ""}>Türkçe → İngilizce</option></select>${extra ? button("stop-extra", "Bitir") : ""}</div><section class="flashcard">${extra ? `<p class="muted">${view.extraCount} cevap verdin. İstediğin zaman bitirebilirsin.</p>` : ""}<div class="prompt ${example ? "context-prompt" : ""}">${example ? markedSentence(example.sentence, word.en, false) : escape(englishPrompt ? word.en : word.tr)}</div>${englishPrompt || result ? button("speak-word", "🔊", "speaker", 'aria-label="İngilizce kelimeyi dinle"') : ""}${example ? '<p class="muted">Koyu kelimenin Türkçe karşılığını yaz.</p>' : ""}<form id="answerForm"><input id="answer" name="given" autocomplete="off" placeholder="Karşılığını yaz..." aria-label="Cevabın" value="${escape(view.given)}" ${result || busy ? "readonly" : ""}><button class="primary" ${busy ? "disabled" : ""}>${result ? "Sonraki kelime" : busy ? "Kontrol ediliyor…" : "Kontrol et"}</button></form>${feedback}${!result ? button("hint", hint ? "İpucu açık" : "İpucu göster") : ""}${!result && englishPrompt && question.contextEligible && !context && !extra ? `<div class="context-offer"><p>Bu kelimede zorlandın. Cümle desteği ekleyelim mi?</p>${button("context", view.contextError ? "↻ Tekrar dene" : "Cümle desteği ekle")}${view.contextError ? `<p class="error">${escape(view.contextError)}</p>` : ""}<small>Cümle desteğiyle doğru cevap öğrenme puanında yarım sayılır.</small></div>` : ""}${sentenceVisible && (sentence || word.image) ? `<div class="sentence">${word.image ? `<img class="word-image" data-word-image="${escape(word.id)}" alt="${escape(word.en)} görseli">` : ""}${sentence && !example ? `<p>${markedSentence(sentence, word.en, hide)}</p>` : ""}${sentence && !hide ? button("speak-sentence", "🔊 Cümleyi dinle") : ""}${hide && sentence ? "<small>Cevabı açıklamamak için seslendirme, cevap verdikten sonra açılır.</small>" : ""}${button("edit-current", "Resmi veya cümleyi düzenle", "text-button")}</div>` : ""}</section>`;
}
export function wordForm(editing: Word | null) {
  return `<form id="wordForm" class="form"><h2>${editing ? "Kelimeyi düzenle" : "Yeni kelime ekle"}</h2><label>İngilizce kelime<input name="en" maxlength="100" required value="${escape(editing?.en ?? "")}"></label><div class="ai-row">${button("ai-word", editing ? "✦ AI ile düzenle" : "✦ AI ile doldur")}<small>Türkçe anlamları ve basit bir İngilizce cümle önerir.</small></div><p id="formNotice" role="status" class="form-notice"></p><label>Türkçesi<input name="tr" maxlength="800" required value="${escape(editing?.tr ?? "")}"><small>Birden fazla anlamı virgül veya / ile ayırabilirsin.</small></label><label>Örnek cümle <small>isteğe bağlı</small><textarea name="sentence" maxlength="800">${escape(editing?.sentence ?? "")}</textarea></label><label>Resim <small>isteğe bağlı · JPG, PNG veya WebP · en fazla 5 MB</small>${editing?.image ? `<img class="image-preview" data-word-image="${escape(editing.id)}" alt="Mevcut görsel">` : ""}<input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label><div class="form-actions">${button("cancel-edit", "Vazgeç")}<button class="primary">${editing ? "Kaydet" : "Kelime ekle"}</button></div></form>`;
}
export function wordList(words: Word[], search: string) {
  const filtered = words.filter((word) =>
    `${word.en} ${word.tr}`
      .toLocaleLowerCase("tr")
      .includes(search.toLocaleLowerCase("tr")),
  );
  return `${words.length === 0 ? `<section class="notice"><p>Masaüstü verilerini bu boş hesabına bir kez taşıyabilirsin. Kelimeler, görseller ve çalışma geçmişin korunur.</p><label>Masaüstü JSON dosyasını seç<input id="desktopBackup" type="file" accept=".json,application/json" aria-label="Masaüstü JSON dosyasını seç"></label></section>` : ""}<div class="list-head"><input id="search" type="text" placeholder="Kelime ara..." aria-label="Kelimelerde ara" value="${escape(search)}">${search ? button("clear-search", "×", "clear-search", 'aria-label="Aramayı temizle"') : ""}<span>${filtered.length} kelime</span></div><div class="table-wrap"><table><thead><tr><th>İngilizce</th><th>Türkçe</th><th>Soruldu</th><th>Doğru / Yanlış</th><th>Başarı ve tekrar</th><th>İşlemler</th></tr></thead><tbody>${
    filtered
      .map(
        (word) =>
          `<tr><td>${escape(word.en)}${word.sentence ? '<small class="badge">cümle</small>' : ""}</td><td>${escape(word.tr)}</td><td>${word.asked}</td><td>${word.correct} / ${word.incorrect}<small class="detail">Art arda yanlış: ${word.wrongStreak ?? 0}<br>İpucu: ${word.hintUsed ?? 0}</small></td><td>${percent(word.correct, word.asked)}<small class="detail">Zorluk: ${(word.difficulty ?? 1).toFixed(1)}<br>Son soru: ${date(word.lastAskedDate)}<br>Tekrar: ${date(word.nextReviewDate)}</small>${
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
          }</td><td class="actions">${button("learned", word.learned ? "★" : "☆", "", `data-id="${escape(word.id)}" aria-label="${word.learned ? "Öğrenildi işaretini kaldır" : "Öğrenildi işaretle"}"`)}${button("edit", "✎", "", `data-id="${escape(word.id)}" aria-label="Düzenle"`)}${button("delete", "×", "", `data-id="${escape(word.id)}" aria-label="Sil"`)}</td></tr>`,
      )
      .join("") || '<tr><td colspan="6">Kelime bulunamadı.</td></tr>'
  }</tbody></table></div>`;
}
export function statsTable(days: Daily[], selectedDay: Daily | null) {
  return `<h2>Günlük çalışma</h2><p>Yeni: bugün ilk kez çalışılan kelimeler. Öğrenilen: yeni kelimelerden en az bir kez ipucusuz doğru bilinenler. Kalıcı öğrenme için tekrarlar devam eder.</p><div class="table-wrap"><table><thead><tr><th>Tarih</th><th>Yeni</th><th>Öğrenilen</th><th>Eski tekrar</th><th>Doğru / Yanlış</th><th>Başarı</th><th>İpucu</th><th></th></tr></thead><tbody>${days.map((day) => `<tr><td>${date(day.date)}</td><td>${(day.newWords ?? []).length}</td><td>${(day.newWords ?? []).filter((word) => word.learned).length}</td><td>${day.oldReviews}<small class="detail">${(day.oldIds ?? []).length} farklı kelime</small></td><td>${day.correct} / ${day.incorrect}</td><td>${percent(day.correct, day.correct + day.incorrect)}</td><td>${day.hints}</td><td>${button("day-words", "Kelimeler", "secondary compact", `data-date="${escape(day.date)}"`)}</td></tr>`).join("") || '<tr><td colspan="8">Henüz çalışma kaydı yok.</td></tr>'}</tbody></table></div><p>Genel başarı tüm cevapları içerir. Üç günlük öğrenme puanı, her yönün günlük ilk denemesini esas alır. Ek çalışma kayıtları değiştirmez.</p>${selectedDay ? `<dialog id="dayDialog"><div class="dialog-head"><h2>${date(selectedDay.date)} · Yeni kelimeler</h2>${button("close-day", "×", "dialog-close", 'aria-label="Kapat"')}</div><ul>${(selectedDay.newWords ?? []).map((word) => `<li><b>${escape(word.en)}</b> — ${escape(word.tr)} ${word.learned ? "✓" : ""}</li>`).join("") || "<li>Bu gün yeni kelime çalışılmadı.</li>"}</ul></dialog>` : ""}`;
}
export function guide() {
  return `<h2>Vocab nasıl çalışır?</h2><div class="guide"><details open><summary>Günlük çalışma ve tekrar</summary><p>Önce zamanı gelen tekrarlar ve zorlandığın kelimeler sorulur. Her çeviri yönünün başarısı, serisi ve tekrar günü ayrı tutulur. Aynı gün cevabını yeniden bildiğinde günlük başarı artar; aynı yönün öğrenme aralığı tekrar uzamaz.</p><p>Farklı günlerde desteksiz doğru cevaplar tekrar aralığını 1, 2, 3, 7, 14 ve 30 güne taşır. Yanlış cevap veya ipucu/cümle desteğiyle verilen doğru cevap o yönün serisini sıfırlar; kelime aynı çalışmada yeniden sorulur ve ertesi gün tekrar edilir. İlk öğrenme gününde doğru bilinen kelime de ertesi gün gelir. Başarı düşükse tekrar aralığı kısa tutulabilir.</p></details><details><summary>Öğrenme puanı ve yeni kelimeler</summary><p>Üstteki öğrenme puanı son üç takvim gününde her kelimenin, her yönünün günlük ilk kalıcılık denemesine dayanır. İlk öğrenme günü puana girmez; sonraki günlerdeki ilk deneme ölçülür. Desteksiz doğru 1, ipucu veya cümle desteğiyle doğru 0,5, yanlış 0 puandır. Aynı günkü sonraki cevaplar bu puanı değiştirmez.</p><p>Öğrenme puanı %70'in altındaysa yeni kelime açılmaz. %70–79 arasında 1, %80–89 arasında 3, %90 ve üzerinde 5 yeni kelime açılır. Henüz kalıcılık ölçümü yoksa başlangıç limiti günde 1 kelimedir. Önce zamanı gelen tekrarları tamamlaman gerekir.</p></details><details><summary>İpucu, cümle ve seslendirme</summary><p>İpucu görseli ve kayıtlı İngilizce cümleyi gösterir. İngilizce sorulurken kelime seslendirilir. Türkçeden İngilizceye sorulurken cevap açıklanmadan İngilizce seslendirme yapılmaz; cevap sonrasında İngilizce okunur.</p><p>İngilizceden Türkçeye sorulan zor kelimelerde cümle desteğini sen seçersin. AI basit İngilizce örnekleri hazırlar ve veritabanına kaydeder. Çok anlamlı kelimelerde kayıtlı Türkçe karşılıklardan biri kabul edilir; cevap sonrası tüm anlamları görebilirsin.</p></details><details><summary>Ek çalışma</summary><p>Daha önce çalıştığın kelimeleri karışık tekrar edersin. İstediğin zaman bitirebilirsin. Ek çalışma doğru/yanlış sayılarını, öğrenme puanını, tekrar tarihlerini veya günlük istatistikleri değiştirmez.</p></details><details><summary>Hesap ve kayıtlar</summary><p>Kelimelerin, resimlerin ve çalışma geçmişin hesabına bağlı olarak veritabanına kaydedilir. Aynı hesapla başka cihazda giriş yaparak devam edebilirsin. Kaydetme işlemi başarısızsa hata gösterilir. Aynı İngilizce kelime tekrar eklenemez.</p></details></div>`;
}
