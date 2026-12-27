package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable internal fun DailyVictory(vm: Practice,day: Day) = with(vm) {
    val ink = Color(if(dark) 0xffadf3d0 else 0xff105737)
    Surface(color=Color(if(dark) 0xff15382f else 0xffd9f7e7),shape=RoundedCornerShape(24.dp),
        modifier=Modifier.fillMaxWidth(),contentColor=ink) {
        Column(Modifier.padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                Icon(Icons.Default.Check,null,Modifier.size(32.dp))
                Spacer(Modifier.width(10.dp))
                Text(t("GÜNLÜK HEDEF","DAILY GOAL"),fontWeight=FontWeight.Bold)
            }
            Title(t("Bugünlük tamam!","Done for today!"),28)
            Text(t("${day.distinct} kelime çalıştın. ${day.correct} cevabın doğru.",
                "You studied ${day.distinct} words and got ${day.correct} answers right."))
            LinearProgressIndicator(progress={1f},modifier=Modifier.fillMaxWidth(),color=ink)
        }
    }
}

@Composable internal fun ReleaseNotes(vm: Practice) = with(vm) {
    var visible by remember { mutableStateOf(false) }
    TextButton(onClick={visible=true}) { Text(t("Sürüm geçmişi","Version history")) }
    if (visible) {
        val versions = listOf(
            "1.8.0" to t("Ayarlar’dan mikrofonu dokunarak veya basılı tutarak kullanmayı seç. Basılı tut modunda bırakınca cevabın yazıya çevrilir.",
                "Choose how to use the microphone in Settings. In Hold to talk, release the button to transcribe your answer."),
            "1.7.0" to t("Bir günü kaçırdığında seri otomatik dondurulabilir. Dondurulan günü Bugün ekranında ve İstatistik geçmişinde gör.",
                "A missed day can be frozen automatically. See frozen days on Today and in your practice history."),
            "1.6.0" to t("Ayarlardan günlük çalışma hatırlatıcısını açıp saatini seç. Günlük kelime çalışmasını web’de veya telefonda tamamladıysan bildirim gelmez.",
                "Enable the daily reminder in Settings and choose a time. Finishing your daily words on web or Android skips the notification."),
            "1.5.0" to t("Kelimelerini dört farklı sırada göster. Arama ve filtreler detaydan dönünce liste konumuyla birlikte korunur.",
                "Sort your words four ways. Returning from details preserves the search, filters and list position."),
            "1.4.0" to t("Kelime detayında telaffuzu dinle, anlamı, örneği, görseli ve iki yönün tekrar aşamalarını gör. Aynı ekrandan düzenle.",
                "Open a word to hear it, see its meaning, example, image and review stages, and edit it from the same screen."),
            "1.3.0" to t("Mikrofon ve cevap düğmesi kartın altında. Klavye açıkken ve uzun ipuçlarında da düğmelere ulaş.",
                "The microphone and answer button stay below the card. Reach them while the keyboard or long hints are open."),
            "1.2.0" to t("Yenilenen açılış ve Bugün ekranı. Kaldığın çalışmaya ana karttan dön, günlük sonuçları ve serbest çalışmayı aynı yerde gör.",
                "A refreshed launch and Today screen. Resume from the main card and find daily results and free practice together."),
            "1.1.0" to t("Kelime düzenleyicisinden Google'da görsel ara. Android'in Paylaş menüsünden Vocab'a gelen resmi önizleyip kaydet.",
                "Search Google Images from the word editor. Preview and save images shared to Vocab from Android."),
            "1.0.0" to t("Şifreli taslaklar, cihazlar arası cevap kontrolü, kalıcı ipuçları ve yeni günlük özet.",
                "Encrypted drafts, cross-device answer checks, persistent hints and a new daily recap."),
            "0.9.0" to t("Hızlı arama ve çalışma sekmeleri.","Faster search and practice tabs."),
            "0.8.0" to t("Gramer turları ve açıklamalar.","Grammar rounds and feedback."),
            "0.7.0" to t("Cümle çevirisi ve değerlendirme.","Sentence translation and assessment."),
            "0.6.0" to t("İki yönlü kalıp çalışması.","Two-way phrase practice."),
            "0.5.0" to t("Üyelik ve şifre yenileme talepleri.","Registration and recovery requests."),
            "0.4.x" to t("Ses, kelime yönetimi ve istatistikler.","Speech, word management and statistics."),
            "0.3.0" to t("İmzalı güncellemeler.","Signed updates."))
        AlertDialog(onDismissRequest={visible=false},title={Text(t("Sürüm geçmişi","Version history"))},
            text={Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(9.dp)) {
                versions.forEach { (version,notes) ->
                    Text(version,color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)
                    Text(notes)
                    HorizontalDivider()
                }
            }},confirmButton={TextButton(onClick={visible=false}){Text(t("Kapat","Close"))}})
    }
}
