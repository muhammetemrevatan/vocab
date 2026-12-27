package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

internal fun guideSections(data: Dashboard, turkish: Boolean): List<Pair<String,String>> {
    fun t(tr: String,en: String) = if (turkish) tr else en
    val intervals = data.reviewIntervals.joinToString(", ")
    val days = if (intervals.isEmpty()) "" else t(" Aralıklar gün olarak $intervals.", " Review intervals in days are $intervals.")
    val threshold = data.hardThreshold?.toString()?.let {
        t(" Zor kelimelerin zorluk puanı en az ${it.replace('.',',')} olmalı.", " Hard words have a difficulty score of at least $it.")
    }.orEmpty()
    return listOf(
        t("Ara verme ve bağlantı","Pauses and connection") to t(
            "Ara vermek için uygulamayı arka plana al. Cevap taslağın bu cihazda şifreli saklanır. Yeniden açtığında aynı soru hâlâ geçerliyse devam edebilirsin. Bitir veya çıkış yap taslağı siler. İpucu soru tekrar açılınca da sayılır. Bağlantı koparsa aynı cevabı yeniden gönder.",
            "Put the app in the background to pause. An encrypted draft stays on this device for the same question. Finish or sign out to clear it. Hints still count after reopening. If interrupted, retry the same answer."),
        t("Çalışma seçimi","Choosing practice") to t(
            "Bugün ve İstatistik ekranlarının üstünden çalışma türüne dokun. Sekme değiştirirken kelime araman, filtrelerin ve liste konumun korunur. Cümlelerde onay bekleyen çevirileri filtreleyebilirsin.",
            "Tap a practice type at the top of Today or Stats. The word list keeps your search, filters and position between tabs. In Sentences, filter translations awaiting approval."),
        t("Bugünkü çalışma","Today's practice") to t(
            "Önce zamanı gelen tekrarları yaparsın. Karışık mod, seçenek varsa soru yönünü değiştirir ve aynı kelimenin iki yönünü aralar. Yeni bir kelimeyi ilk seferde yardımsız bilirsen o gün bir yeni kelime hakkı daha açılır. Çalışırken yön seçimini değiştirebilirsin. Seçimin sonraki karttan itibaren geçerli olur.",
            "Due reviews come first. Mixed mode varies the direction and spaces out reviews of the same word when other cards are available. Get a new word right on the very first try without help to unlock another new word today. Change direction during practice to apply it from the next card."),
        t("Kalıplar","Phrases") to t(
            "Bugün sekmesinden Kalıplar seç. İpucu çeviriyi gösterir ve yardım olarak kaydedilir. Sesli eşleşmeyen cevaplar onayını bekler. Tekrar planı ve istatistikler kelimelerden ayrıdır.",
            "Choose Phrases under Today. A hint reveals the translation and counts as help. Unmatched speech waits for confirmation. Reviews and statistics are separate from words."),
        t("Cümleler","Sentences") to t(
            "Çalıştığın kelimelerin örneklerine Türkçe çeviriler ekleyip onayla. Cümleyi dinle ve İngilizcesini yaz veya söyle. Cevabı göstermek yardım sayılır. Eşleşmeyen çevirini düzeltebilir, AI ile değerlendirebilir veya yanlış kaydedebilirsin.",
            "Approve translations of examples from studied words. Listen and type or dictate the English sentence. Revealing the answer counts as help. Edit a non-match, ask AI to evaluate it or mark it incorrect."),
        t("Gramer","Grammar") to t(
            "Zamanları, zorluğu ve soru sayısını seç. AI çalıştığın kelimelerle Türkçe sorular üretir. İngilizce cevabından sonra zaman, doğru örnek ve açıklama görünür. Son turuna dönebilirsin. Diğer çalışma puanların etkilenmez.",
            "Choose tenses, difficulty and round size. AI creates Turkish prompts using studied words. Answer in English to reveal the tense, reference and explanation. Resume the latest round at any time. Other scores are unaffected."),
        t("Tekrar aşamaları","Review stages") to t(
            "Her çeviri yönü ayrı ilerler. İlk günden sonra günün ilk denemesinde yardımsız doğru cevap aralığı uzatabilir. Yanlış veya destekli cevap o yönü başa alır. Kelimeler → Tekrar aşamaları bölümünde iki yönün tarihlerini görebilirsin.",
            "Each direction progresses separately. After day one, a correct first try without help can extend the interval. A wrong or assisted answer resets that direction. See both dates under Words → Review stages.") + days,
        t("Akıllı tekrar ve zorluk","Smart reviews and difficulty") to t(
            "Yanlış veya destekli cevaptan sonra genellikle araya 3 cevap girer. Yeni veya zor kelimeleri ardından yardımsız doğru bilirsen yeterli soru kaldığında 10 ve 25 cevap sonra tekrar görebilirsin. Aynı günkü tekrarlar zorluk puanını düşürmez.",
            "A wrong or assisted answer usually returns after 3 other answers. For new or hard words, subsequent unaided successes can trigger reviews after 10 and 25 answers if enough questions remain. Same-day repeats do not lower difficulty.") + threshold,
        t("Günlük çalışma hatırlatıcısı","Daily practice reminder") to t(
            "Ayarlar’dan hatırlatıcıyı açıp saatini seçebilirsin. Bildirimden önce bugünkü kelime çalışması hesabından kontrol edilir. Web’de veya telefonda tamamladıysan bildirim gelmez.",
            "Enable the reminder in Settings and pick a time. The app checks today’s word practice on your account before notifying you. Finishing on web or Android skips the reminder."),
        t("Seri dondurma","Streak freeze") to t(
            "Günlük kelime çalışmasında bir cevabın kaydedilmesi seriyi ilerletir. Bir günü kaçırırsan seri otomatik dondurulabilir. İki dondurma arasında en az 7 gün geçer. Dondurulan gün takvimde görünür ve çalışma günü sayılmaz. Art arda iki gün kaçırırsan seri kesilir.",
            "One recorded daily word answer advances your streak. A missed day can be frozen automatically. Freezes are at least 7 days apart. A frozen day appears in the calendar and is excluded from study day totals. Missing two days in a row breaks the streak."),
        t("Günlük başarı","Daily accuracy") to t(
            "Günlük başarı tüm cevapları kapsar. İstatistikler İngilizce → Türkçe ve Türkçe → İngilizce yönlerindeki ilk deneme sonuçlarını ayrıca gösterir.",
            "Daily accuracy includes every daily answer. Stats show first-try results separately for English → Turkish and Turkish → English."),
        t("İpuçları ve hafıza çağrışımı","Hints and memory cues") to t(
            "İpucu düğmesi kayıtlı resim veya örnek varsa görünür. Cevap öncesi mevcut örneği açmak veya yeni bir örnek kaydetmek ipucu sayılır. Yanlış cevap sonrası kısa bir çağrışım yazabilir veya yapay zekâdan öneri alabilirsin.",
            "The hint button appears when a picture or example is available. Viewing an existing example or saving a new one before answering counts as help. After a mistake, write a memory cue or ask AI for one."),
        t("Konuşma modu","Speaking mode") to t(
            "Mikrofon ve cevap düğmesi ekranın altında durur. Ayarlar → Sesli çalışma bölümünde dokunarak başlat/durdur veya basılı tutarak konuş seçebilirsin. Basılı tut modunda düğmeyi bırakınca Cloudflare kaydı yazıya çevirir. Dinleme dili kartta istenen cevap dilidir. Yükselen ses kaydın başladığını, alçalan ses bittiğini bildirir. Otomatik Konuşma modu doğru cevapta ilerler. Diğer cevapları düzenleyip onaylayabilirsin.",
            "Find the microphone and answer button at the bottom of the screen. Choose Tap to start/stop or Hold to talk in Settings → Voice practice. In Hold to talk, release the button and Cloudflare transcribes the clip. The microphone listens in the card's answer language. Rising and falling tones mark the start and end of recording. Automatic Speaking mode advances on correct answers and lets you edit or confirm other answers."),
        t("Serbest çalışma","Free practice") to t(
            "Günlük soruları iki yönde de bitirince çalıştığın kelimelerden ek çalışma veya zor kelime turu açabilirsin. Turdaki cevapların günlük puanını ve tekrar tarihlerini değiştirmez.",
            "Finish both daily directions to start an extra or hard round with words you have studied. These answers leave your daily score and review dates unchanged."),
        t("Kelime görselleri","Word images") to t(
            "Kelime düzenleyicisinden Google Görsel Ara'yı aç. Tarayıcıda resmi paylaşırken Vocab'ı seç. Düzenleyicide Paylaşılan görseli kullan'a dokun ve önizlemeyi kontrol edip kaydet. Düzenleyici açık değilse önce bir kelime seç. Dosyadan görsel de seçebilirsin.",
            "Open Search Google Images from the word editor. Share the image from your browser to Vocab. Tap Use shared image in the editor, check the preview and save. If the editor is closed, choose a word first. You can still pick a file."),
        t("Kelime detayı","Word details") to t(
            "Kelimelerim ekranında bir kelimeye veya Detaylar düğmesine dokun. Telaffuzu, anlamı, örnek cümleyi, varsa görseli ve tekrar aşamalarını aynı ekranda görürsün. Günlük çalışmayı iki yönde bitirdiğinde Düzenle düğmesi açılır.",
            "Tap a word or Details in My words to see pronunciation, meaning, an example, any image and review stages together. Finish today's practice in both directions to unlock Edit."),
        t("Kelime filtreleri ve yıldız","Word filters and the star") to t(
            "Kelimeler ekranında arama ve filtreleri A–Z, son çalışılanlar, tekrar tarihi veya zorluk sırasıyla kullan. Detaydan dönünce liste konumun korunur. Örneğin yalnızca resmi olmayan zor kelimeleri bulabilirsin. Filtreler planını değiştirmez. Yıldız, kelimeyi öğrenildi olarak işaretleyip iki yönü de 14 gün sonraya taşır. Yıldızı kaldırınca iki yön de bugün sorulabilir.",
            "Use search and filters with A–Z, last studied, next review or difficulty in Words. Returning from word details restores your place. For example, filter for hard words without images. Filters leave your schedule unchanged. The star marks a word as learned and moves both reviews out 14 days. Removing it makes both directions due today.")
    )
}

@Composable internal fun GuideDialog(vm: Practice, data: Dashboard, close: () -> Unit) = with(vm) {
    val sections = remember(data,tr) { guideSections(data,tr) }
    var opened by remember { mutableIntStateOf(0) }
    Dialog(onDismissRequest=close,properties=DialogProperties(usePlatformDefaultWidth=false)) {
        Surface(shape=Small,modifier=Modifier.padding(16.dp).widthIn(max=500.dp).fillMaxWidth()) {
            Column(Modifier.padding(18.dp)) {
                Row(verticalAlignment=Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) { Title(t("Nasıl çalışır?","How it works"),24) }
                    IconButton(onClick=close) { Icon(Icons.Default.Close,t("Kapat","Close")) }
                }
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    sections.forEachIndexed { i,(title,body) ->
                        val expanded = opened == i
                        val state = if (expanded) t("Açık","Expanded") else t("Kapalı","Collapsed")
                        HorizontalDivider()
                        TextButton(onClick={ opened=if (expanded) -1 else i },
                            modifier=Modifier.fillMaxWidth().heightIn(min=50.dp).semantics { stateDescription=state }) {
                            Text(title,Modifier.weight(1f))
                            Text(if (expanded) "−" else "+")
                        }
                        if (expanded) Text(body,Modifier.padding(10.dp,0.dp,10.dp,16.dp),
                            style=MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}
