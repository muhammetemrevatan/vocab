export type Language = "en" | "tr";
let language: Language = "en";
const translations: Record<string, string> = {};
let matcher: RegExp | null = null;
export function registerTranslations(entries: Record<string, string>) {
  Object.assign(translations, entries);
  matcher = null;
}
export function setLanguage(value: Language) {
  language = value;
}
export function getLanguage(): Language {
  return language;
}
export function locale(): string {
  return language === "en" ? "en-US" : "tr-TR";
}
export function translate(source: string): string {
  if (language === "tr") return source;
  source = source.replace(/\s+/g, " ");
  if (Object.hasOwn(translations, source)) return translations[source]!;
  if (!matcher) {
    const keys = Object.keys(translations).sort((a, b) => b.length - a.length);
    matcher = new RegExp(
      "(?<![\\p{L}])(?:" +
        keys
          .map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("|") +
        ")(?![\\p{L}])",
      "gu",
    );
  }
  return source.replace(matcher, (value) => translations[value]!);
}
export function html(
  strings: TemplateStringsArray,
  ...values: unknown[]
): string {
  return strings.reduce(
    (result, part, index) =>
      result +
      translate(part) +
      (index < values.length ? String(values[index] ?? "") : ""),
    "",
  );
}
registerTranslations({
  "Örnek cümle": "Example sentence",
  "Türkçe çeviri": "Turkish translation",
  "Yükleniyor…": "Loading…",
  "Örnek cümleyi düzenle": "Edit example sentence",
  "Örnek cümle ekle": "Add example sentence",
  "Cevaplamadan önce örneği görmek veya kaydetmek ipucu sayılır.": "Viewing or saving an example before answering counts as a hint.",
  "Eksikleri AI ile öner": "Suggest missing fields with AI",
  kelime: "words",
  başarı: "accuracy",
  "3 günlük öğrenme": "3-day learning",
  "Vocab ana sayfa": "Vocab home",
  "Açık temaya geç": "Switch to light mode",
  "Koyu temaya geç": "Switch to dark mode",
  Çıkış: "Log out",
  Alıştırma: "Practice",
  "Kelime Ekle": "Add word",
  Kelimelerim: "My words",
  İstatistik: "Statistics",
  "Nasıl çalışır?": "How it works",
  Sayfalar: "Pages",
  "Önce günlük alıştırmayı iki yönde tamamla":
    "Complete daily practice in both directions first",
  "Kalıp alıştırması": "Phrase practice",
  Dil: "Language",
  "Yarın (": "Tomorrow (",
  "farklı kelime tekrarı · Tahmini": "different words to review · Estimated",
  "yeni kelime.": "new words.",
  "Önce tekrarlar tamamlanacak. Tahmin mevcut kayıtlara dayanır; cevaplarınla değişebilir.":
    "Reviews come first. This estimate is based on your current records and may change with your answers.",
  "SERBEST PRATİK": "FREE PRACTICE",
  "BUGÜNÜN ÖZETİ": "TODAY'S SUMMARY",
  "Ek çalışma tamamlandı.": "Extra practice complete.",
  "Bugünkü çalışma tamamlandı.": "Today's practice is complete.",
  "cevap verdin. Serbest pratik, günlük istatistikleri ve tekrar planını değiştirmez.":
    "answers completed. Free practice does not change daily statistics or your review schedule.",
  Bugün: "Today",
  "farklı kelime çalıştın (": "different words studied (",
  "cevap).": "answers).",
  Doğru: "Correct",
  Yanlış: "Incorrect",
  Başarı: "Accuracy",
  "Yeni kelime": "New words",
  "Yeni kelime sınırı:": "New word limit:",
  "/gün · Üç günlük öğrenme puanı:": "/day · Three-day learning score:",
  "Ek çalışmaya başla": "Start extra practice",
  "✓ Doğru!": "✓ Correct!",
  "✕ Yanlış. Doğrusu:": "✕ Incorrect. Correct answer:",
  "Anlamlar:": "Meanings:",
  "Bu cümlede:": "In this sentence:",
  "Türkçe karşılığı": "Turkish meaning",
  "İngilizce karşılığı": "English equivalent",
  "Çalışma özeti": "Practice summary",
  KALAN: "REMAINING",
  "Ek çalışma": "Extra practice",
  "Bugünkü çalışma": "Today's practice",
  "Toplam kelime": "Total words",
  Öğrenildi: "Learned",
  "Öğrenme serisi": "Learning streak",
  gün: "days",
  "Son yedi gün": "Last seven days",
  "Günlük hedefin": "Daily goal",
  tamamlandı: "complete",
  "Soru başka bir cihazda cevaplandı veya değişti. Güncel soruyu aç.":
    "This question changed or was answered on another device. Reload to continue.",
  "Soru yönü": "Question direction",
  Karışık: "Mixed",
  "İngilizce → Türkçe": "English → Turkish",
  "Türkçe → İngilizce": "Turkish → English",
  "cevap · puan ve tekrar planı etkilenmez":
    "answers · score and review schedule are unaffected",
  "İngilizce kelimeyi dinle": "Listen to the English word",
  "Koyu kelimenin Türkçe karşılığını yaz.":
    "Enter the Turkish meaning of the bold word.",
  "Karşılığını yaz...": "Type your answer...",
  Cevabın: "Your answer",
  "Sonraki kelime": "Next word",
  "Kontrol ediliyor…": "Checking…",
  "Kontrol et": "Check answer",
  "Cevabı onayla": "Confirm answer",
  "İpucu açık": "Hint shown",
  "İpucu göster": "Show hint",
  "Enter ile kontrol et": "Press Enter to check",
  "Bu kelimede zorlandın. Cümle desteği ekleyelim mi?":
    "You've found this word difficult. Add sentence support?",
  "↻ Tekrar dene": "↻ Try again",
  "Cümle desteği ekle": "Add sentence support",
  "Cümle desteğiyle doğru cevap öğrenme puanında yarım sayılır.":
    "A correct answer with sentence support earns half a point toward your learning score.",
  görseli: "image",
  "🔊 Cümleyi dinle": "🔊 Listen to the sentence",
  "Cevabı açıklamamak için seslendirme, cevap verdikten sonra açılır.":
    "Audio becomes available after your answer to avoid revealing it.",
  "Bu kelime için henüz resim veya cümle eklenmedi.":
    "This word has no image or sentence yet.",
  "Resmi veya cümleyi düzenle": "Edit image or sentence",
  "Resim veya cümle ekle": "Add image or sentence",
  "Serbest pratik: cevaplar istatistiklerini ve tekrar planını etkilemez.":
    "Free practice: answers do not affect your statistics or review schedule.",
  "Yanlış kelimeler daha kısa aralıklarla tekrar gelir.":
    "Words you miss return at shorter intervals.",
  "Ek çalışmayı bitir": "Finish extra practice",
  "İpucu ekle": "Add a hint",
  "Kelimeyi düzenle": "Edit word",
  "Kelime ekle": "Add word",
  "Bu kelime için resim veya İngilizce cümle ekle. Kaydettikten sonra soruya döneceksin.":
    "Add an image or an English sentence for this word. You'll return to the question after saving.",
  "Kelime anlamını, cümlesini ve görselini hesabına kaydet.":
    "Save a word's meaning, sentence and image to your account.",
  "İngilizce kelime": "English word",
  "Örn. curious": "e.g. curious",
  meraklı: "meraklı",
  "Birden fazla anlamı virgül veya / ile ayırabilirsin.":
    "Separate multiple meanings with a comma or /.",
  "İngilizce örnek cümle": "English example sentence",
  "İsteğe bağlı · Kelimeyi cümle içinde hatırlamana yardımcı olur.":
    "Optional · Helps you remember the word in context.",
  Vazgeç: "Cancel",
  Kaydet: "Save",
  "Kelimeyi ekle": "Add word",
  "Kelime için görsel ekle": "Add an image for this word",
  "JPG, PNG veya WebP · En fazla 5 MB": "JPG, PNG or WebP · Up to 5 MB",
  "Seçilen görselin önizlemesi": "Selected image preview",
  "Dosya seç, sürükle veya kopyaladığın görseli yapıştır.":
    "Choose a file, drag an image or paste one from your clipboard.",
  "Google görsel ara ↗": "Search Google Images ↗",
  "Bulduğun görseli kopyalayıp buraya yapıştır veya indirip yükle.":
    "Copy and paste an image here, or download and upload it.",
  "Mevcut görsel": "Current image",
  "AI ile destekle": "AI assistance",
  "Kelime için Türkçe anlam ve basit bir İngilizce cümle önerisi al.":
    "Get a suggested Turkish meaning and a simple English sentence.",
  "✦ AI ile öner": "✦ Suggest with AI",
  "Kelime ilerlemeni ve tekrar zamanlarını gör.":
    "See your word progress and review dates.",
  "Masaüstü verilerini bu boş hesabına bir kez taşıyabilirsin. Kelimeler, görseller ve çalışma geçmişin korunur.":
    "Import your desktop data into this empty account once. Your words, images and practice history are preserved.",
  "Masaüstü JSON dosyasını seç": "Choose desktop JSON file",
  "Kelime ekleme ve düzenleme, günlük alıştırmayı iki yönde tamamladığında açılır.":
    "Adding and editing words unlocks after you complete daily practice in both directions.",
  "Kelime veya anlam ara...": "Search words or meanings...",
  "Kelimelerde ara": "Search words",
  "Aramayı temizle": "Clear search",
  İngilizce: "English",
  Türkçe: "Turkish",
  Soruldu: "Asked",
  "Doğru / Yanlış": "Correct / Incorrect",
  "Başarı ve tekrar": "Accuracy and review",
  İşlemler: "Actions",
  cümle: "sentence",
  "İpucu:": "Hints:",
  "Zorluk:": "Difficulty:",
  "Son soru:": "Last asked:",
  "Tekrar:": "Review:",
  Yönler: "Directions",
  "Tekrar aşamaları": "Review stages",
  "{n} günlük aşama": "{n}-day stage",
  "Öğrenme aşaması": "Learning",
  "Henüz başlanmadı": "Not started",
  "Sonraki tekrar": "Next review",
  "Genel ilerleme": "Overall progress",
  "Bu kelimeyi henüz çalışmadın.": "You haven’t studied this word yet.",
  "İlk öğrenme gününden sonra, günün ilk denemesinde desteksiz doğru cevap verdiğinde bir aşama ilerlersin. Yanlış veya destekli cevap o yönü başa alır.":
    "After the first day, a correct first try without help advances you one stage. A wrong or assisted answer resets that direction.",
  "Kelimelerim sayfasında İşlemler altındaki Tekrar aşamaları düğmesi her yönü ayrı gösterir. Yeşil kutular ulaştığın aşamaları, dolu kutu güncel aşamanı gösterir. Örneğin 7 günlük aşamada 1, 2, 3 ve 7 yeşildir. Sayılar ilk çalışmadan beri geçen günleri değil, tekrar aralıklarını gösterir. Planlanan tarihi her sıranın altında görebilirsin.":
    "In My words, choose Review stages under Actions to see each direction separately. Green squares show the stages you have reached. The solid square marks your current stage. At the 7-day stage, 1, 2, 3 and 7 are green. The numbers are review intervals, not days since you first studied the word. The scheduled date appears below each row.",
  "Genel:": "Overall:",
  cevap: "answers",
  "İlk deneme:": "First attempt:",
  deneme: "attempts",
  "Öğrenildi işaretini kaldır": "Unmark as learned",
  "Öğrenildi işaretle": "Mark as learned",
  Düzenle: "Edit",
  "Önce günlük alıştırmayı tamamla": "Complete daily practice first",
  Sil: "Delete",
  "Kelime bulunamadı.": "No words found.",
  "Çeviri yönlerine göre toplam": "Totals by translation direction",
  "Genel başarı, her yöndeki tüm normal çalışma cevaplarını içerir. İlk tekrar, kelime ilk öğrenildikten sonraki günlerde o yönde verilen günlük ilk cevaptır.":
    "Overall accuracy includes all regular practice answers in each direction. First recall is the first answer of the day in that direction after the word's initial learning day.",
  Yön: "Direction",
  "Toplam cevap": "Total answers",
  "Genel başarı": "Overall accuracy",
  "İlk tekrar": "First recall",
  "Desteksiz / Destekli / Yanlış": "Unaided / Supported / Incorrect",
  "Ek çalışma ve yönü bilinmeyen eski masaüstü cevapları bu yön toplamlarına dahil değildir. Bu sayılar tüm kayıtlı geçmişi kapsar; üstteki üç günlük öğrenme puanı ayrı hesaplanır.":
    "Extra practice and old desktop answers with an unknown direction are excluded. These totals cover your entire recorded history; the three-day learning score is calculated separately.",
  "Günlük çalışma ve kalıcı öğrenme ilerlemen.":
    "Your daily practice and long-term learning progress.",
  "Son 3 gün öğrenme": "3-day learning",
  "Toplam çalışma günü": "Total practice days",
  "Bugünkü yeni kelime sınırı": "Today's new word limit",
  "Günlük çalışma": "Daily practice",
  "Yeni: bugün ilk kez çalışılan kelimeler. Öğrenilen: yeni kelimelerden en az bir kez ipucusuz doğru bilinenler. Kalıcı öğrenme için tekrarlar devam eder.":
    "New: words first studied that day. Learned: new words answered correctly without a hint at least once. Reviews continue to build long-term memory.",
  Tarih: "Date",
  Yeni: "New",
  Öğrenilen: "Learned",
  "Eski tekrar": "Reviews",
  İpucu: "Hints",
  "farklı kelime": "different words",
  Kelimeler: "Words",
  "Henüz çalışma kaydı yok.": "No practice records yet.",
  "Genel başarı tüm cevapları içerir. Üç günlük öğrenme puanı, her yönün günlük ilk denemesini esas alır. Ek çalışma kayıtları değiştirmez.":
    "Overall accuracy includes all answers. The three-day learning score uses each direction's first recall attempt of the day. Extra practice does not change these records.",
  "Yeni kelimeler": "New words",
  "Listede yok": "Not in list",
  "“{word}” kelimesini listenden silmek istiyor musun? Günlük çalışma geçmişin korunur.":
    "Delete “{word}” from your word list? Your daily practice history will be kept.",
  "İstatistikte bir günün Kelimeler listesinden kalemle düzenleme ekranını açabilirsin. Kaydet veya Vazgeç ile aynı güne dönersin. Çöp kutusuyla silme işlemini onaylarsan kelime listenden kaldırılır. O günün sayıları ve geçmiş kaydı korunur.":
    "In Statistics, open Words for a day and select the pencil to edit a word. Save or Cancel returns you to that day. Select the trash icon and confirm to remove a word from your list. The entry and totals for that day stay in your history.",
  Kapat: "Close",
  "Bu gün yeni kelime çalışılmadı.": "No new words were studied on this day.",
  "SON 3 TAKVİM GÜNÜ": "LAST 3 CALENDAR DAYS",
  "Güncel öğrenme puanın": "Your current learning score",
  "% öğrenme puanı": "% learning score",
  "ölçülebilir ilk deneme · Bugün": "measured first attempts · Today",
  "yeni kelime": "new words",
  "Bu puan bugün, dün ve önceki gün ilk denemede ne kadarını hatırladığını gösterir. Günlük yeni kelime limitini veya tekrar tarihlerini değiştirmez. Genel başarı ise normal çalışmadaki tüm cevaplarını kapsar.":
    "This score shows how much you recalled on your first try today and over the previous two days. It does not change your daily new word limit or review dates. Overall accuracy includes every regular practice answer.",
  "Vocab nasıl çalışır?": "How does Vocab work?",
  "Günlük planın, tekrar kuralları ve çalışma araçları.":
    "Your daily plan, review rules and study tools.",
  "1. Günlük çalışma ve soru sırası": "1. Daily practice and question order",
  "2. Doğru, yanlış ve tekrar aralıkları": "2. Answers and review intervals",
  "3. Öğrenme puanı ve yeni kelime limiti":
    "3. Learning score and new word limit",
  "4. İpucu ve ipucu ekleme": "4. Using and adding hints",
  "5. İsteğe bağlı cümle desteği": "5. Optional sentence support",
  "6. Anlamlar ve cevap kontrolü": "6. Meanings and answer checking",
  "7. Sesli okuma ve sesli cevap": "7. Audio and voice answers",
  "Mikrofon düğmesi tek cevap içindir. Elle veya otomatik dinleme başladığında iki kısa ses yükselir, kayıt durduğunda alçalır. Dinleme dili sorunun yönüne göre değişir. Konuşman bitince kayıt durur. Düğmeyle de durdurabilirsin. En fazla 15 saniyelik ses Cloudflare’a gönderilir ve Vocab’da saklanmaz. Sesli giriş ipucu sayılmaz.":
    "Tap the microphone for one answer. Two short notes rise when manual or automatic listening starts and fall when recording stops. The listening language follows the question direction. Recording stops when you finish speaking or tap again. Up to 15 seconds of audio is sent to Cloudflare for transcription. Vocab does not store your audio. Voice input does not count as a hint.",
  "Günlük, ek ve zor kelime çalışmalarında Konuşma modu her yeni soruda seslendirmeden sonra dinlemeye başlar. Enter ile onayla seçeneğinde ilk Enter cevabını kontrol eder, ikincisi yeni soruyu açar. Ekrandaki düğmeleri de kullanabilirsin. Otomatik geçişte yalnızca eşleşen sesli cevap kaydedilir ve sonraki soru açılır. Eşleşmezse metni düzelt, tekrar söyle veya onayla. Onay verene kadar yanlış sayılmaz. Klavyeyle yazdığın cevapları kendin gönderirsin. Sekmeyi gizlediğinde veya çalışmadan çıktığında mod kapanır.":
    "In daily, extra and hard word practice, speaking mode listens after each new prompt finishes playing. With Enter confirmation, press Enter to check and again to move on, or use the on-screen buttons. Auto-advance submits matching spoken answers and opens the next question. If the transcript does not match, edit it, speak again or confirm. It will not count as a miss until you confirm. Submit typed answers manually. Hiding the tab or leaving practice turns speaking mode off.",
  "Konuşma modu":
    "Speaking mode",
  "Enter ile onayla":
    "Confirm with Enter",
  "Otomatik geçiş":
    "Auto-advance",
  "Kapalı":
    "Off",
  "Eşleşmedi. Henüz kaydedilmedi. Metni düzelt, tekrar söyle veya onayla.":
    "No match. Nothing saved yet. Edit the text, speak again or confirm.",
  "Sonraki kelime için Enter":
    "Press Enter for the next word",
  "8. Ek çalışma": "8. Extra practice",
  "9. İstatistikler, özet ve Öğrenildi yıldızı":
    "9. Statistics, summary and the Learned star",
  "10. Kelimeler, AI ve hesabın": "10. Words, AI and your account",
  "Öğrenme puanı": "Learning score",
  "Günlük yeni kelime": "Daily new words",
  "%70 altı": "Below 70%",
  "%70–79": "70–79%",
  "%80–89": "80–89%",
  "%90 ve üzeri": "90% or higher",
  "İngilizce → Türkçe, Türkçe → İngilizce veya karışık yönü seçebilirsin. Her yönün tekrar tarihi ve başarı kaydı ayrıdır. Karışık modda aynı kelime iki yönde de gelebilir; tek yön seçersen yalnız o yöndeki sorular gelir.":
    "Choose English → Turkish, Turkish → English or mixed directions. Each direction has its own review date and performance record. In mixed mode, the same word may appear in both directions; a single-direction filter shows only that direction.",
  "Önce aynı gün yeniden sorulması gerekenler ve zamanı gelen tekrarlar çalışılır. Aynı tarihte zorlanılan yönler öne çıkar; mümkün olduğunda aynı kelime art arda sorulmaz. Sonra günlük limite göre yeni kelime açılır. Cevabı Kontrol et veya Enter ile gönderir, sonucu gördükten sonra aynı düğmeyle sonraki soruya geçersin.":
    "Same-day retries and due reviews come first. For the same due date, difficult directions take priority; the same word is not repeated immediately when another question is available. New words then open up to your daily limit. Submit with Check answer or Enter, then use the same button to continue after seeing the result.",
  "Bir kelimeyi ilk öğrendiğin gün, ilgili yön yarına planlanır. Sonraki günlerde o yönün ilk denemesinde desteksiz doğru bildiğinde aralık sırasıyla {reviewDays} güne kadar uzar. Son ilk denemelerdeki başarı düşükse bu aralık 1 veya 3 günle sınırlanabilir.":
    "On a word's first learning day, that direction is scheduled for tomorrow. On later days, an unaided correct first attempt advances its interval through {reviewDays} days. Low recent first-attempt performance may cap the interval at 1 or 3 days.",
  "Yanlış veya destekli doğru cevap o yönün serisini ve aşamasını sıfırlar. Kelime yarına planlanır ve genellikle araya 3 cevap girdikten sonra bugün tekrar gelir. Başka soru yoksa bu ilk tekrar öne çekilebilir.":
    "A wrong or assisted answer resets that direction’s streak and stage. The word is scheduled for tomorrow and usually returns today after 3 intervening answers. This first retry can come sooner if no other questions remain.",
  "Akıllı tekrar, ilk çalışma günündeki kelimelerde ve zorluk puanı en az {threshold} olan kelimelerde devreye girer. Yanlış veya destekli cevaptan sonra aynı yönde desteksiz doğru bilirsen araya 10, bir daha bilirsen 25 cevap girdiğinde yeniden sorulur. Yanlış veya destekli cevap aralığı 3’e döndürür. İki yöne kaydedilen ilk yanlış, aralık sayacında tek cevap sayılır. Yeterli soru kalmazsa 10 ve 25 adımları atlanır. Aynı gün tekrarları ilk denemeyi, zorluk puanını veya günlük tekrar aşamasını ilerletmez.":
    "Smart review applies on a word’s first study day and for words with a difficulty of {threshold} or higher. After a miss or an assisted answer, a correct unaided retry in that direction schedules another check after 10 more answers. Another unaided success extends the gap to 25. A miss or assisted answer resets the gap to 3. A first miss recorded in both directions counts as one answer for spacing. If you run out of questions, the 10 and 25 checks are skipped. Same-day retries never replace the first attempt, change difficulty or advance your review stage.",
  "Yanlış cevaptan sonra hafıza çağrışımını kendin yazabilir veya AI ile oluşturabilirsin. AI yalnızca sen istediğinde kelime ve Türkçe anlamlarıyla bir sahne oluşturur. Çağrışım kelimeye kaydedilir ve sonraki yanlışlarında görünür. Düzenleyebilirsin. Kelimeyi veya anlamını değiştirirsen eski çağrışım silinir. Çağrışımı açmak puanını etkilemez.":
    "After a wrong answer, write your own memory hook or ask AI to create one. Only when requested, AI uses the word and its Turkish meanings to suggest a scene. Your saved hook appears after future mistakes. You can edit it. Changing the word or its meaning clears the old hook. Viewing it has no effect on your score.",
  "Hafıza çağrışımı":
    "Memory hook",
  "Kendim yazacağım":
    "Write my own",
  "AI ile çağrışım oluştur":
    "Create with AI",
  "Çağrışım hazırlanıyor…":
    "Creating your memory hook…",
  "Kaydediliyor…":
    "Saving…",
  "Önce bir çağrışım yaz.":
    "Write a memory hook first.",
  "Yaklaşık 3 cevap sonra yeniden deneyeceksin.":
    "Try again after about 3 more answers.",
  "Yeterli soru kalırsa":
    "If there are enough questions left, try again after",
  "cevap sonra yeniden deneyeceksin.":
    "more answers.",
  "Kelime değişti. Sayfayı yenile.":
    "This word changed. Refresh the page.",
  "Çağrışım yanlış cevaptan sonra açılır.":
    "Memory hooks are available after a wrong answer.",
  "1–240 karakterlik bir çağrışım yaz. < ve > kullanma.":
    "Write a memory hook of 1–240 characters without < or >.",
  "Çağrışım oluşturulamadı. Tekrar dene veya kendin yaz.":
    "Could not create a memory hook. Try again or write your own.",
  "Çağrışım kaydedilemedi.":
    "Could not save your memory hook.",
  "Son üç takvim gününde her kelimenin her yöndeki günlük ilk kalıcılık denemesi sayılır. İlk öğrenme günündeki cevaplar bu ölçüme girmez. Desteksiz doğru 1 puan, ipucu veya cümle desteğiyle doğru 0,5 puan, yanlış 0 puandır. Aynı cevapta iki desteği kullanmak puanı ikinci kez düşürmez.":
    "The score uses each word's first daily retention attempt in each direction over the last three calendar days. Answers on the initial learning day are excluded. An unaided correct answer earns 1 point, a supported correct answer earns 0.5 and an incorrect answer earns 0. Using both kinds of support does not reduce the score twice.",
  "Öğrenme puanı = ilk denemelerden kazanılan puan ÷ ölçülen ilk deneme sayısı × 100.":
    "Learning score = points earned on first attempts ÷ measured first attempts × 100.",
  "Günlük sonraki cevaplar genel başarıyı ve çalışma kayıtlarını etkiler; öğrenme puanını değiştirmez.":
    "Later answers on the same day affect overall accuracy and practice records, but not the learning score.",
  "Güne 5 yeni kelime hakkıyla başlarsın. Bir kelimeye ilk karşılaşmanda ipucu veya cümle desteği kullanmadan doğru cevap verirsen o gün bir yeni kelime hakkı daha açılır. İlk 5 kelimenin 3’ünü böyle bilirsen listende kelime olduğu sürece en az 8 farklı kelime görebilirsin. Yanlış veya destekli ilk cevap bir hakkı kullanır. Aynı kelimenin tekrarı ikinci bir hak açmaz. Zamanı gelen tekrarlar önceliklidir. Kalıp ve cümle alıştırmalarının ayrı günlük sınırları 5’tir.":
    "You start each day with 5 new word slots. Answer a word correctly on your first encounter without a hint or sentence support to earn another slot that day. If you already know 3 of the first 5, you can see at least 8 different words, provided your list has enough. An incorrect or assisted first answer uses a slot. Reviewing the same word cannot earn another slot. Due reviews come first. Phrase and sentence practice each have a separate daily limit of 5.",
  "İlk denemede desteksiz bildin. Bugün bir yeni kelime hakkı daha kazandın.":
    "You knew this word on your first try without help. You earned another new word slot today.",
  "İpucu göster, kelimeye kaydedilmiş resmi ve İngilizce örnek cümleyi açar. İkisi de yoksa önce mevcut cevap yanlış olarak kaydedilir, ardından yalnızca o kelimenin düzenleme ekranı açılır. Kaydetmek veya vazgeçmek kaydedilen yanlışı geri almaz; soruya döndüğünde sonraki kelimeye geçebilirsin. Yanlış cevap sonrasında Resim veya cümle ekle bağlantısıyla da yalnızca o kelimeyi düzenleyebilirsin. Düzenleme ekranını açmak aynı cevap için ikinci bir yanlış oluşturmaz. Ek çalışmada yanlış sonucu gösterilir ama kayıtlı istatistikler değişmez.":
    "Show hint reveals the word's saved image and English example sentence. If neither exists, the current answer is first recorded as incorrect, then editing opens for that word only. Saving or cancelling does not undo the incorrect answer; you can continue to the next word when you return. After an incorrect answer, Add image or sentence also lets you edit only that word. Opening the editor does not count a second incorrect answer. Extra practice shows the incorrect result without changing saved statistics.",
  "Görseli dosyadan seçebilir, sürükleyebilir veya panodan yapıştırabilirsin. İngilizce cümle doğrudan yazılabilir. İpucu ile doğru bilmek günlük doğru sayılır ama kalıcılık ilk denemesinde yarım puan getirir ve o yön kısa aralıkla yeniden sorulur.":
    "Choose an image file, drag it in or paste it from the clipboard. You can type an English sentence directly. A supported correct answer counts as correct in daily records, but earns half a point on a first retention attempt and schedules that direction sooner.",
  "İngilizce → Türkçe yönünde en az iki yanlış birikmiş ve o yöndeki ağırlıklı başarı %70'in altındaysa cümle desteği teklif edilir. İki yanlışın art arda olması gerekmez. Teklifi kabul etmeden AI isteği gönderilmez ve cümle sorusu açılmaz.":
    "Sentence support is offered in English → Turkish when that direction has at least two incorrect answers and weighted accuracy below 70%. The incorrect answers need not be consecutive. No AI request or sentence question starts until you accept.",
  "Kayıtlı iki örnek varsa yeniden kullanılır; yoksa AI iki kısa İngilizce örnek üretip kelimeye kaydeder. Farklı anlamlar örneklenebilir. Cümle gerçekten gösterilirse cevap destekli sayılır; teklifi görmek veya AI hatası almak sayılmaz. İki cümle destekli sorunun ardından en az bir cümlesiz soru gelir.":
    "Two saved examples are reused when available; otherwise AI generates and saves two short English examples. They may illustrate different meanings. An answer counts as supported only when a sentence is actually shown; seeing the offer or an AI error does not count. At least one question without a sentence follows two supported questions.",
  "Türkçe karşılıkları virgül veya / ile ayırabilirsin. Örneğin “miss → özlemek / kaçırmak” için kayıtlı karşılıklardan biri yeterlidir. Birden fazla cevap yazarsan yazdıklarının hepsi kayıtlı karşılıklar arasında olmalıdır.":
    "Separate Turkish meanings with commas or /. For example, either saved meaning of “miss → özlemek / kaçırmak” is accepted. If you enter multiple answers, every one must match a saved meaning.",
  "Cümle içinde başka bir anlam gösterilse bile kelimeye kaydedilmiş Türkçe karşılıklardan biri kabul edilir; cevap sonrasında cümledeki anlam ayrıca gösterilir. Kayıtlı olmayan eş anlamlılar ve yazım hataları otomatik doğru sayılmaz.":
    "Any saved Turkish meaning is accepted even if a sentence illustrates another meaning; the sentence's meaning is shown after your answer. Unsaved synonyms and spelling mistakes are not automatically accepted.",
  "Yalnızca İngilizce seslendirilir. İngilizce soru gösterildiğinde kelime okunur; o yönde kayıtlı cümle ipucu açıldığında cümle de okunur. Hoparlör düğmeleriyle tekrar dinleyebilirsin.":
    "Only English is spoken. The word is read when an English question appears, and the saved sentence is read when you open its hint in that direction. Use the speaker buttons to listen again.",
  "Türkçe → İngilizce sorusunda cevap verilmeden önce İngilizce kelime veya cümle seslendirilmez; örnek cümlede hedef kelime gizlenir. Cevaptan sonra İngilizce kelime okunur.":
    "For Turkish → English, the English word and sentence are silent before your answer, and the target word is hidden in the example sentence. The English word is read after you answer.",
  "Günlük çalışma bittikten sonra daha önce cevapladığın kelimelerle serbest pratik yapabilirsin. Kelimeler karıştırılır; tur bitince yeni karışık tur başlar. İstediğin zaman Ek çalışmayı bitir ile çıkabilirsin.":
    "After daily practice, you can freely practise previously answered words. Words are shuffled, and a new shuffled round starts when the current one ends. Leave at any time with Finish extra practice.",
  "Ek çalışma yeni kelime açmaz. Doğru, yanlış ve ipucu cevapları; kayıtlı başarıyı, öğrenme puanını, zorluğu, tekrar tarihlerini veya günlük istatistikleri değiştirmez.":
    "Extra practice introduces no new words. Correct, incorrect and supported answers do not change saved accuracy, learning score, difficulty, review dates or daily statistics.",
  "İstatistik ekranı İngilizce → Türkçe ve Türkçe → İngilizce yönleri için tüm kayıtlı cevapların doğru/yanlış toplamını, genel başarısını ve ilk tekrar sonuçlarını ayrı gösterir. Yönü bilinmeyen eski masaüstü cevapları bu yön toplamına girmez. Günlük tablo her günün yeni kelime, eski tekrar cevabı, doğru, yanlış, başarı ve ipucu sayılarını gösterir. Eski tekrar, cevap sayısıdır; farklı kelime sayısı ayrıca yazılır. Günlük “öğrenilen”, o gün yeni gelenlerden en az bir kez desteksiz doğru bildiklerindir; kalıcı öğrenme garantisi değildir.":
    "Statistics show correct/incorrect totals, overall accuracy and first recall results separately for English → Turkish and Turkish → English. Old desktop answers with an unknown direction are excluded from direction totals. The daily table shows new words, review answers, correct and incorrect answers, accuracy and hints. Reviews count answers; distinct words are shown separately. Daily “learned” counts new words answered correctly unaided at least once that day; it does not guarantee long-term retention.",
  "Kelimelerim'deki yıldızla bir kelimeyi Öğrenildi olarak işaretlersen iki yönü 14 gün sonrasına planlanır; işareti kaldırırsan bugüne alınır. Çalışma sonunda bugünün sonuçları ve yarının tahmini tekrar/yeni kelime sayısı gösterilir. Tahmin gelecekteki cevaplarına göre değişebilir.":
    "Marking a word Learned with the star in My words schedules both directions for 14 days later; removing the mark makes them due today. At the end of practice, you see today's results and tomorrow's estimated reviews and new words. The estimate may change with future answers.",
  "Günlük alıştırmayı iki yönde tamamladıktan sonra kelime ekleyebilir ve düzenleyebilirsin. Günlük çalışmada o gün tanıştığın kelimenin örnek cümlesini ve çevirisini karttan iki yönde de değiştirebilirsin. Cevaplamadan önce örneği görmek veya kaydetmek ipucu sayılır. AI boş alanları önerir. Kaydet ile onaylarsın. Boş bir hesapta önce başlangıç kelimelerini ekleyebilirsin. Yanlış cevapladığın kelimeye, günlük çalışma sürerken de ipucu ekleyebilirsin. İpucusuz kelimeyi İpucu göster ile açarsan cevap önce yanlış kaydedilir. Her iki durumda da yalnızca ilgili kelime düzenlenebilir; ek bir yanlış kaydedilmez. Sonraki soruya geçince bu istisna kapanır. Kelimelerini arayabilir ve silebilirsin. Aynı İngilizce kelime yeniden eklenemez. Kelimelerim tablosunda iki yönün çalışma sonuçları ve sonraki tekrarları ayrı görülebilir. Eski masaüstü cevaplarının bilinmeyen yönleri tahmin edilmez.":
    "Adding and editing words unlocks after completing daily practice in both directions. On the day a word is introduced, you can edit its example and translation on the card in either direction. Viewing or saving an example before answering counts as a hint. AI suggests missing fields. Select Save to confirm. An empty account can add starter words first. You can add a hint to a word you answered incorrectly while daily practice is still in progress. Opening a word without a hint through Show hint records an incorrect answer first. In either case, only that word may be edited, with no additional incorrect answer recorded. This exception ends at the next question. You can search and delete words. Duplicate English words cannot be added. My words shows separate results and review dates for both directions. Unknown directions in old desktop answers are not guessed.",
  "AI ile öner Türkçe anlam ve İngilizce cümle hazırlar; kaydetmeden önce kontrol edebilirsin. Google görsel ara dışarıda arama açar; bulduğun resmi kopyalayıp yapıştırır veya indirip yüklersin. Görsel kaydetmeden önce önizlenir; en fazla 5 MB JPG, PNG veya WebP kabul edilir.":
    "Suggest with AI prepares a Turkish meaning and an English sentence for you to check before saving. Search Google Images opens an external search; copy and paste an image or download and upload it. Images are previewed before saving; JPG, PNG and WebP files up to 5 MB are accepted.",
  "Kelimelerin, görsellerin ve ilerlemen hesabına bağlı veritabanında saklanır. Aynı hesapla başka cihazdan devam edebilirsin. Masaüstü JSON aktarımı yalnızca boş hesaba bir kez yapılır; web uygulamasında günlük yedek indirme akışı yoktur.":
    "Your words, images and progress are stored in a database linked to your account. Sign in on another device to continue. Desktop JSON import is available once for an empty account; the web app has no daily backup download flow.",
});
registerTranslations({
  "11. Zor kelime alıştırması": "11. Hard word practice",
  "Günlük kelime çalışmasını iki yönde tamamladıktan sonra zorluk skoru {threshold} veya daha yüksek olan, daha önce çalışılmış kelimelerle pratik yapabilirsin. Uygun kelimeler karışık gelir. İstediğin zaman bitirebilirsin.":
    "After completing daily word practice in both directions, practise previously studied words with a difficulty score of {threshold} or higher. Eligible words are shuffled. You can finish at any time.",
  "Bu alıştırma ek çalışma gibi çalışır: cevapların öğrenme puanını, zorluk skorunu, tekrar planını ve kayıtlı istatistiklerini değiştirmez. Zorluk skoru için ilk öğrenme günü dahil her gün her yöndeki ilk cevabın sayılır. İki yönden toplam son 20 ilk deneme kullanılır. Yakın tarihli denemeler daha fazla ağırlık taşır. Desteksiz doğru 1, ipucu veya cümle desteğiyle doğru 0,5, yanlış 0 puan kazandırır. Başarı arttıkça zorluk azalır. Aynı gün aynı yöndeki tekrarlar genel başarıya katılır ama zorluk skorunu değiştirmez.":
    "This works like extra practice: answers do not change your learning score, difficulty, review schedule or saved statistics. Difficulty counts your first answer of the day in each direction, including the first day you learn a word. It uses the latest 20 first attempts across both directions and gives more weight to recent days. An unaided correct answer earns 1 point, a correct answer with a hint or sentence support earns 0.5, and a miss earns 0. Higher accuracy lowers difficulty. Same-day retries in the same direction count towards overall accuracy but leave difficulty unchanged.",
  "12. Kalıp alıştırması": "12. Phrase practice",
  "Kalıp alıştırması, günlük kelime çalışmasından bağımsızdır. İngilizce → Türkçe, Türkçe → İngilizce veya karışık çalışabilirsin. Kalıpların kendi günlük planı, yeni kalıp limiti, tekrar tarihleri ve öğrenme puanı vardır; kelimelerle aynı öğrenme kuralları uygulanır.":
    "Phrase practice is independent of daily word practice. Choose English → Turkish, Turkish → English or mixed directions. Phrases have their own daily plan, new phrase limit, review dates and learning score, using the same learning rules as words.",
  "Kalıplar, cevaplar ve ilerleme ayrı veritabanı kayıtlarında tutulur; kelime puanını veya tekrar planını etkilemez. İstatistik sayfasının sağ üstündeki listeden Kelimeler veya Kalıplar seçerek ilgili kayıtları görebilirsin.":
    "Phrases, answers and progress are stored in separate database records and do not affect word scores or review schedules. Select Words or Phrases at the top right of Statistics to view the corresponding records.",
  "13. Arayüz dili": "13. Interface language",
  "Üstteki dil listesinden English veya Türkçe seçebilirsin. Seçimin bu tarayıcıda hatırlanır. Arayüz dili, kelimelerin ve kalıpların kayıtlı anlamlarını veya alıştırmanın çeviri yönünü değiştirmez.":
    "Choose English or Türkçe from the language selector at the top. Your choice is remembered in this browser. The interface language does not change saved word or phrase meanings or your practice direction.",
});
registerTranslations({
  "Başlangıç kataloğunda 255 farklı kalıp vardır. Her yönün günlük ilk kalıcılık denemesi ayrı ölçülür. Cevap kontrolü noktalama, kesme işareti ve yaygın İngilizce kısaltma farklarına tolerans gösterir.":
    "The initial catalog contains 255 distinct phrases. Each direction's first daily retention attempt is measured separately. Answer checking tolerates differences in punctuation, apostrophes and common English contractions.",
  "Zor kelime alıştırması": "Hard word practice",
  "Zor kelime alıştırması tamamlandı.": "Hard word practice complete.",
  "Zor kelime alıştırmasını bitir": "Finish hard word practice",
});
const phraseEntries: Record<string, string> = {};
for (const [source, english] of Object.entries(translations)) {
  if (/kelime|Kelime/.test(source)) {
    const phrase = source
      .replace(/kelimelerin/g, "kalıpların")
      .replace(/kelimelerden/g, "kalıplardan")
      .replace(/kelimeler/g, "kalıplar")
      .replace(/kelime/g, "kalıp")
      .replace(/Kelimeler/g, "Kalıplar")
      .replace(/Kelime/g, "Kalıp");
    phraseEntries[phrase] = english
      .replace(/words/g, "phrases")
      .replace(/Words/g, "Phrases")
      .replace(/word/g, "phrase")
      .replace(/Word/g, "Phrase");
  }
}
registerTranslations(phraseEntries);
registerTranslations({
  "Bir hata oluştu. Tekrar deneyebilirsin.":
    "Something went wrong. Please try again.",
  "KELİME ÇALIŞMAN": "YOUR WORD PRACTICE",
  "Bağlantı kurulamadı": "Unable to connect",
  "Çalışmana hazırlanıyor": "Preparing your practice",
  "Kelimelerin ve tekrar planın yükleniyor…":
    "Loading your words and review schedule…",
  "Yeniden dene": "Try again",
  "Çalışma bilgileri yükleniyor": "Loading practice data",
  "JPG, PNG veya WebP görsel seç.": "Choose a JPG, PNG or WebP image.",
  "Görsel en fazla 5 MB olabilir.": "Images must be 5 MB or smaller.",
  "Görselin önizlemesi açılamadı. Başka bir dosya seç.":
    "Unable to preview this image. Choose another file.",
  " seçildi. Kaydettiğinde yüklenecek.":
    " selected. It will upload when you save.",
  "Görseli kopyala veya indirip yükle.":
    "Copy the image or download and upload it.",
  "Görsel yüklenemedi.": "Unable to load the image.",
  "İpucu için resim veya İngilizce cümle ekle.":
    "Add an image or an English sentence as a hint.",
  "Resim en fazla 5 MB olabilir.": "Images must be 5 MB or smaller.",
  "Kelime kaydedildi.": "Word saved.",
  "Önce İngilizce kelimeyi yaz.": "Enter the English word first.",
  "AI hazırlıyor…": "AI is preparing a suggestion…",
  "AI önerisi eklendi. Kaydetmeden önce kontrol edebilirsin.":
    "AI suggestion added. Review it before saving.",
  "Ek çalışmadan önce günlük alıştırmayı iki yönde tamamla.":
    "Complete daily practice in both directions before extra practice.",
  "Ek çalışma için önce kelime çalışmalısın.":
    "Study some words before starting extra practice.",
  "Bu ek çalışma cevabı yanlış sayıldı. İstatistiklerin değişmedi.":
    "This extra practice answer was marked incorrect. Your statistics have not changed.",
  "İpucu bulunmadığı için cevap yanlış olarak kaydedildi. Şimdi bu kelimeye ipucu ekleyebilirsin.":
    "No hint was available, so the answer was recorded as incorrect. You can now add a hint for this word.",
  "Cümle hazırlanıyor…": "Preparing a sentence…",
  "Günlük alıştırma sürerken yalnızca yanlış cevapladığın kelimeye ipucu ekleyebilirsin.":
    "During daily practice, you can add a hint only to the word you answered incorrectly.",
  "Kelime düzenlemek için önce günlük alıştırmayı iki yönde tamamla.":
    "Complete daily practice in both directions before editing words.",
  "Bu kelimeyi silmek istiyor musun?": "Delete this word?",
  "JSON dosyası en fazla 32 MB olabilir.":
    "The JSON file must be 32 MB or smaller.",
  "Masaüstü verilerin taşınıyor; bu sayfayı açık tut.":
    "Importing your desktop data; keep this page open.",
  "Bu dosya zaten taşınmıştı.": "This file has already been imported.",
  "Taşıma tamamlandı.": "Import complete.",
  "günlük kayıt ve": "daily records and",
  "görsel hesabında.": "images in your account.",
  "Temayı değiştir": "Switch theme",
  "Kelime çalışmana giriş yap": "Sign in to your word practice",
  "Kullanıcı adı veya admin e-postası": "Username",
  "E-posta": "Email",
  Şifre: "Password",
  "Giriş yap": "Sign in",
  "Oturumun sona erdi. Yeniden giriş yap.":
    "Your session has expired. Please sign in again.",
  "Giriş yapılamadı. E-posta ve şifreni kontrol et.":
    "Unable to sign in. Check your email and password.",
  "İstek başarısız (": "Request failed (",
});

registerTranslations({
  "E-posta adresini yaz.": "Enter your email address.",
  "Geçerli bir e-posta adresi yaz.": "Enter a valid email address.",
  "Şifreni yaz.": "Enter your password.",
  "E-posta ve şifre eşleşmedi.": "Email and password do not match.",
  "Giriş yapılıyor…": "Signing in…",
  "Çok fazla deneme yaptın. Biraz bekleyip yeniden dene.":
    "Too many attempts. Please wait before trying again.",
  "Giriş hizmetine şu anda ulaşılamıyor. Biraz sonra tekrar dene.":
    "Sign-in is temporarily unavailable. Please try again later.",
  "Bağlantı kurulamadı. İnternet bağlantını kontrol edip yeniden dene.":
    "Could not connect. Check your internet connection and try again.",
});

registerTranslations({
  "AI önerisi alınamazsa otomatik olarak diğer yapılandırılmış AI servisi denenir. Sonucu kaydetmeden önce kontrol et.":
    "If an AI suggestion fails, the other configured AI service is tried automatically. Review the result before saving.",
});

const sentenceEntries: Record<string, string> = {};
for (const [source, target] of Object.entries(translations)) {
  if (/kelime/i.test(source)) {
    const renamed = source
      .replace(/kelimelerin/g, "cümlelerin")
      .replace(/kelimelerden/g, "cümlelerden")
      .replace(/kelimeler/g, "cümleler")
      .replace(/kelime/g, "cümle")
      .replace(/Kelimeler/g, "Cümleler")
      .replace(/Kelime/g, "Cümle");
    sentenceEntries[renamed] = target
      .replace(/words/g, "sentences")
      .replace(/Words/g, "Sentences")
      .replace(/word/g, "sentence")
      .replace(/Word/g, "Sentence");
  }
}
registerTranslations(sentenceEntries);
registerTranslations({
  "Cümle alıştırması için İngilizce örneğin tam Türkçe çevirisi.":
    "Full Turkish translation of the English example, for sentence practice.",
});

registerTranslations({
  "Yeni kelimenin ilk cevabı yanlış olduğu için iki yön de yanlış kaydedildi.":
    "The first answer to this new word was incorrect, so both directions were recorded as incorrect.",
  "Yeni bir kelimeye verdiğin ilk cevap yanlışsa iki çeviri yönüne de birer yanlış kaydedilir. Her iki yön aynı gün yeniden sorulur ve yarına planlanır. Bu otomatik kayıt yalnızca ilk cevapta uygulanır; eski kelimelerde veya aynı gün sonraki yanlışlarda diğer yön etkilenmez. Aynı gün daha sonra doğru bilmek ilk yanlış kaydını değiştirmez. Günlük ve yön bazındaki toplamlarda iki yanlış görünür; yeni kelime kotasında tek kelime sayılır.":
    "If the first answer to a new word is incorrect, one incorrect answer is recorded in each translation direction. Both directions return that day and are scheduled for tomorrow. This happens only on the first answer; existing words and later incorrect answers do not affect the other direction. Later correct answers do not replace the initial incorrect records. Daily and directional totals show two incorrect answers, while the word uses only one new-word slot.",
  "Yeni cümle açıldığında İngilizcesi otomatik seslendirilir. Dinle düğmesiyle yeniden dinleyebilirsin; İngilizce metin Cevabı göster ile açılır. Seslendirme sorunun bir parçasıdır; Cevabı göster ile yazılı cevabı açmak destekli deneme sayılır.":
    "Each new sentence automatically plays its English audio. Use Listen to replay it; Show answer reveals the English text. Audio is part of the question; revealing the written answer counts as support.",
});

registerTranslations({
  "Küçük bir yazım hatası olabilir. Cevabını kontrol et. Henüz doğru veya yanlış kaydedilmedi.":
    "There may be a small spelling mistake. Check your answer. It has not been marked correct or incorrect yet.",
  "Yazdığım cevabı değerlendir": "Evaluate my answer as written",
  "Kelime alıştırmasında Türkçe cevapları İngilizce klavyeyle yazabilirsin. Örneğin gündem için GUNDEM, yatak odası için yatak odasi doğru sayılır. En az 5 harfli bir Türkçe karşılıkta veya tek kelimelik İngilizce cevapta bir harfi eksik, fazla, farklı ya da yanındakiyle yer değiştirmiş yazarsan küçük yazım hatası uyarısı görürsün. Bu aşamada puanın değişmez. Cevabını düzeltebilir veya Yazdığım cevabı değerlendir ile gönderebilirsin.":
    "In word practice you can type Turkish answers on an English keyboard. For example, GUNDEM counts for gündem and yatak odasi counts for yatak odası. A Turkish meaning or a single English word with at least 5 letters shows a spelling warning if you miss, add or mistype one letter, or swap two adjacent letters. Your score stays the same while you review. Edit your answer or select Evaluate my answer as written.",
});

registerTranslations({
  "Gramer alıştırması": "Grammar practice",
  "16. Gramer alıştırması": "16. Grammar practice",
  "Tur oluşturulurken AI cümleleri hazırladığı için 10–30 saniye veya daha uzun sürebilir; ilerleme ekranı gösterilir. Her bağlantı denemesi en fazla 60 saniye bekler. Bağlantı koparsa veya süre dolarsa aynı tur kimliğiyle yalnızca bir kez otomatik yeniden denenir. AI veya kota hatasında otomatik yeniden deneme yapılmaz; tur ayarların korunur.":
    "Creating a round can take 10–30 seconds or longer while AI prepares the sentences; a progress overlay is shown. Each connection attempt waits up to 60 seconds. On a connection interruption or timeout, the same round ID is retried automatically once. AI or quota errors are not automatically retried; your round settings are preserved.",
  "Gramer alıştırması bağımsız ve isteğe bağlıdır. Başlamadan önce 12 zaman biçiminden istediklerini ve 1–20 cümlelik tur uzunluğunu seçersin. Günlük sınır yoktur; istediğin kadar yeni tur açabilirsin. AI, daha önce çalıştığın kelimelerle Türkçe cümleler hazırlar; sen İngilizcesini yazarsın. Soruda zamanın adı veya İngilizce cevap gösterilmez. Cevabı AI değerlendirir; yanlışta doğru örnek, zaman adı, yapı ve gramer açıklaması gösterilir. AI hatası cevap kaydetmez. Son turun sunucuda saklanır ve yeniden açılabilir; kelime, kalıp ve cümle puanların ile tekrar planların etkilenmez. AI hizmetinin kota ve hız sınırları geçerlidir.":
    "Grammar practice is independent and optional. Before starting, choose from 12 tense/aspect forms and a round length of 1–20 sentences. There is no daily limit; start as many rounds as you like. AI creates Turkish prompts using vocabulary you have already studied; you write English. The target tense and English reference stay hidden before answering. AI assesses the answer; incorrect results show a reference, tense name, structure and grammar explanation. AI failures create no answer record. Your last round is saved on the server and can be resumed. Word, phrase and sentence scores and review plans are unaffected. Provider quotas and rate limits still apply.",
});

registerTranslations({
  "İngilizce cümlenin Türkçe çevirisini yaz…":
    "Write the Turkish translation of the English sentence…",
});

registerTranslations({
  "Tur oluştururken Başlangıç veya Normal seçebilirsin. Her iki modun hedef kelimeleri, en az bir kez cevapladığın kelimelerden seçilir; doğru bilmiş olman gerekmez. Başlangıç modunda AI, bu kelimelerden alınan en fazla 80 aday arasından daha sade olanları seçer ve kısa cümleler kurar. Normal mod mevcut çeşitliliği korur. Cümleyi kurmak için basit yardımcı kelimeler de kullanılabilir. Zaman seçimin değişmez. Gramer kuralı ve AI açıklaması şimdilik arayüz dilinden bağımsız Türkçe verilir; zaman adları ve İngilizce örnekler İngilizce kalır.":
    "Choose Beginner or Normal before creating a round. Both modes use target words you have answered at least once; a correct answer is not required. In Beginner mode, AI chooses simpler words from a sample of up to 80 studied candidates and builds short sentences. Normal preserves the existing variety. Simple supporting vocabulary can also appear in the sentences. Your selected tense still applies. Grammar rules and AI explanations are currently given in Turkish regardless of interface language; tense names and English examples remain English.",
});

registerTranslations({
  "17. Profil ve kayıt onayı": "17. Profile and account approval",
  "Sağ üstteki Profil menüsünden Kelime Ekle, Kelimelerim, İstatistik ve Nasıl çalışır sayfalarına ulaşabilirsin. Avatarını 10 hazır çizgi karakter arasından seçersin; kişisel fotoğraf yüklenmez. Yeni hesap için kullanıcı adı ve şifreyle kayıt isteği gönderilir; e-posta istenmez. Kullanıcı adı 3–32 karakterdir; İngilizce harfle başlar, İngilizce harf, rakam ve alt çizgi içerebilir. Admin hesabı e-postayla girişe devam edebilir. Normal hesaplarda e-posta saklanmaz. Yönetici onayına kadar giriş ve çalışma verilerine erişim kapalıdır. Onay beklediği bilgisi yalnızca doğru şifreyle giriş denenince gösterilir. Yönetici isteği reddederse hesap ve ilişkili uygulama kayıtları silinir. İstersen kayıt sırasında sunulan başlangıç kelimelerini seçebilirsin; yalnızca kelime ve anlamları kopyalanır, skorlar ve çalışma geçmişi sıfırdan başlar. Her hesabın kelimeleri, görselleri, planları ve istatistikleri kendine özeldir. Yalnızca yöneticiler Profil menüsündeki Yönetim panelinden kayıt isteklerini onaylayabilir veya reddedebilir.":
    "Use the Profile menu at the top right for Add word, My words, Statistics and How it works. Choose from 10 provided cartoon avatars; personal photo uploads are unavailable. Submit an account request with a username and password; no email is requested. Usernames have 3–32 characters, start with an English letter and can contain English letters, digits and underscores. The admin account can continue signing in by email. Normal accounts do not store email addresses. Sign-in and practice data access remain blocked until admin approval. The pending-approval notice appears only after entering the correct password. Rejecting a request deletes the account and related application records. You can choose the available starter words during registration; only words and meanings are copied, with fresh scores and study history. Each account has its own words, images, plans and statistics. Only administrators can approve or reject requests through the Admin panel in Profile.",
});

registerTranslations({
  "Yönetim panelinde kayıt istekleri, onaylı kullanıcılar ve adminler ayrı bölümlerde gösterilir. Kullanıcı adıyla arayabilir, sayfa başına en fazla 20 hesap görebilirsin. Yalnızca adminler onaylı hesapların avatarını ve rolünü düzenleyebilir. Değişiklikler önce inceleme ekranında gösterilir; ayrıca onaylayınca kaydedilir. Son adminin yetkisi kaldırılamaz. Aynı hesap bu sırada değişmişse eski ekranın üzerine kaydedilmez; listeyi yenilemen gerekir. Şifreler görüntülenmez veya bu panelden değiştirilmez. Admin rolü kaldırılırsa kayıtlı e-posta temizlenir ve hesap kullanıcı adıyla giriş yapar. E-posta silindiğinde mevcut oturumlar geçersiz olur; kendi hesabını düzenliyorsan yeniden giriş istenir. Uygulama adminliği PocketBase superuser yetkisi vermez.":
    "The Admin panel separates registration requests, approved users and admins. Search by username and view up to 20 accounts per page. Only admins can edit approved accounts' avatars and roles. Changes are reviewed first and saved after a separate confirmation. The last admin cannot be demoted. If the account changes while it is being edited, stale changes are rejected; refresh the list. Passwords are never shown or changed in this panel. Removing the admin role clears any stored email and the account signs in by username. Clearing email invalidates existing sessions; editing your own account can require signing in again. Application admin status does not grant PocketBase superuser privileges.",
});

registerTranslations({
  "Çalışmaya başlanan kelimeler": "Words started",
  "Çalışmaya başlanan kalıplar": "Phrases started",
  "Henüz çalışılmayan kelimeler:": "Words not yet started:",
  "Henüz çalışılmayan kalıplar:": "Phrases not yet started:",
  "En az bir kez cevapladığın kayıtlar sayılır. İki yönde çalışmak aynı kaydı iki kez saymaz; bu sayı öğrenildiği anlamına gelmez.":
    "Counts items answered at least once. Practising both directions counts each item once; started does not mean learned.",
  "Kelime ve kalıp istatistiklerinde çalışmaya başlanan / toplam sayısı gösterilir. En az bir kayıtlı cevabı olan her kelime veya kalıp, doğru ya da yanlış olmasına ve yönüne bakılmadan bir kez sayılır. Henüz cevaplanmayan kayıtlar ayrıca gösterilir. Bu sayı, Öğrenildi işaretinden ve başarı oranından bağımsızdır. Üst çubukta toplam kelime ve genel başarı gösterilir; üç günlük öğrenme puanı istatistiklerde kalır.":
    "Word and phrase statistics show started / total items. Each word or phrase with at least one recorded answer is counted once, regardless of correctness or translation direction. Items not yet answered are shown separately. This count is independent of the Learned marker and accuracy. The top bar shows total words and overall accuracy; the three-day learning score remains in Statistics.",
});
