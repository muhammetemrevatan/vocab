package com.muhammetemrevatan.vocab

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable internal fun Stats(vm: Practice, d: Dashboard) = with(vm) {
    var history by rememberSaveable { mutableStateOf(false) }
    var date by rememberSaveable { mutableStateOf<String?>(null) }
    val overviewState = rememberLazyListState()
    val historyState = rememberLazyListState()
    val daysByDate = remember(d) { d.days.associateBy(Day::date) }
    val historyDates = remember(d) { (daysByDate.keys + d.daily.frozenDays).sortedDescending() }
    val selected = date?.let(daysByDate::get)
    if (selected != null) {
        DayDetails(vm,d,selected) { date = null }
        return@with
    }
    Column(Modifier.fillMaxSize().padding(horizontal=18.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Title(t("İstatistikler","Statistics"),27)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            listOf(t("Genel bakış","Overview"),t("Geçmiş","History")).forEachIndexed { index,label ->
                SegmentedButton(selected=history == (index == 1),onClick={ history = index == 1 },
                    shape=SegmentedButtonDefaults.itemShape(index,2)) { Text(label) }
            }
        }
        LazyColumn(state=if (history) historyState else overviewState,
            contentPadding=PaddingValues(bottom=24.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
            if (history) {
                item { Note(t("Yeni kelimeleri görmek için bir gün seç.","Choose a day to see its new words.")) }
                if (d.days.isEmpty()) item { Note(t("Henüz çalışma kaydı yok.","No study history yet.")) }
                items(historyDates, key = { it }) { day ->
                    if (day in d.daily.frozenDays) Panel {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(wordDate(day), Modifier.weight(1f), fontWeight = FontWeight.Bold)
                            Text(t("❄ Donduruldu", "❄ Frozen"), color = MaterialTheme.colorScheme.primary)
                        }
                    } else daysByDate[day]?.let { HistoryRow(vm, it) { date = day } }
                }
            } else {
                item { Overview(vm,d) }
                item { WeekPanel(vm,d) }
                if (d.totalAnswers > 0) item { AccuracyChart(vm,d) { date = it.date } }
                item { Coverage(vm,d) }
                item { DirectionPanel(vm,d) }
            }
        }
    }
}

@Composable private fun StatValue(label: String, value: String) {
    Column(verticalArrangement=Arrangement.spacedBy(2.dp)) {
        Note(label)
        Text(value,fontSize=21.sp,fontWeight=FontWeight.Bold)
    }
}

@Composable private fun Overview(vm: Practice,d: Dashboard) = with(vm) {
    Panel {
        Eyebrow(t("Çalışma özeti","Practice overview"))
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f)) { StatValue(t("Çalışma günü","Study days"),d.days.count { it.total > 0 }.toString()) }
            Box(Modifier.weight(1f)) { StatValue(t("Toplam cevap","Total answers"),d.totalAnswers.toString()) }
        }
    }
}

@Composable private fun Coverage(vm: Practice,d: Dashboard) = with(vm) {
    val studied = remember(d.words) { d.studied }
    val learned = remember(d.words) { d.learned }
    Panel {
        Eyebrow(t("Kelimelerim","My words"))
        RateBar(t("Çalışmaya başlanan","Words studied"),AnswerRate(studied,d.words.size))
        Note(t("Henüz çalışılmadı · ","Not studied · ")+(d.words.size-studied)+t("   Öğrenildi · ","   Learned · ")+learned)
        HorizontalDivider()
        RateBar(t("Bugünkü yeni kelime sınırı","Today’s new word limit"),AnswerRate(d.daily.introduced,d.daily.limit))
    }
}

@Composable private fun RateBar(label: String,rate: AnswerRate) {
    Column(verticalArrangement=Arrangement.spacedBy(6.dp)) {
        Text(label,fontWeight=FontWeight.Medium)
        Text(if (rate.total == 0) "—" else rate.display, color=MaterialTheme.colorScheme.primary,fontWeight=FontWeight.Bold)
        LinearProgressIndicator(progress={ (rate.correct.toFloat()/rate.total.coerceAtLeast(1)).coerceIn(0f,1f) },
            modifier=Modifier.fillMaxWidth().height(7.dp).clip(RoundedCornerShape(5.dp)))
    }
}

@Composable internal fun DirectionPanel(vm: Practice,d: Dashboard) = with(vm) {
    val summaries = remember(d.words) {
        listOf(Direction.Turkish,Direction.English).map { directionSummary(d.words,it) }
    }
    Panel {
        Title(t("Çeviri yönleri","Translation directions"),22)
        Note(t("İlk deneme, öğrenme gününden sonraki her günün ilk cevabıdır. Ek çalışma ve yönü bilinmeyen cevaplar hariçtir.",
            "First tries are the first answers each day after the initial study day. Extra practice and answers without a direction are excluded."))
        summaries.forEach { summary ->
            HorizontalDivider()
            Eyebrow(if (summary.direction == Direction.Turkish) t("İngilizce → Türkçe","English → Turkish")
                else t("Türkçe → İngilizce","Turkish → English"))
            RateBar(t("Genel başarı","Overall accuracy"),summary.answers)
            Note("${summary.answers.correct}" + t(" doğru · "," correct · ") + summary.incorrect + t(" yanlış"," incorrect"))
            RateBar(t("İlk denemede desteksiz başarı","Unassisted first tries"),summary.recall)
            Note(t("${summary.recall.correct} desteksiz · ${summary.supported} destekli · ${summary.recallWrong} yanlış",
                "${summary.recall.correct} unassisted · ${summary.supported} assisted · ${summary.recallWrong} incorrect"))
        }
    }
}

@Composable internal fun AccuracyChart(vm: Practice,d: Dashboard,open: (Day)->Unit) = with(vm) {
    val days = remember(d) { d.chartDays() }
    val colors = MaterialTheme.colorScheme
    Panel {
        Title(t("Günlük başarı","Daily accuracy"),22)
        Note(t("Son 7 çalışma günü · Tüm normal cevaplar","Last 7 study days · All regular answers"))
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val scroll = rememberScrollState()
            val width = (maxWidth / 7).coerceAtLeast(37.dp * LocalDensity.current.fontScale)
            LaunchedEffect(scroll.maxValue) { scroll.scrollTo(scroll.maxValue) }
            Row(Modifier.fillMaxWidth().horizontalScroll(scroll)) {
                days.forEach { day ->
                    val score = if (day.total > 0) "${day.percent}%" else "—"
                    val date = wordDate(day.date)
                    Column(Modifier.width(width).clip(Small).clickable(role=Role.Button) { open(day) }
                        .padding(vertical=6.dp).clearAndSetSemantics { contentDescription = "$date · $score" },
                        horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(6.dp)) {
                        Text(score,fontSize=12.sp,fontWeight=FontWeight.Bold)
                        Box(Modifier.size(24.dp,78.dp).clip(RoundedCornerShape(7.dp)).background(colors.surfaceVariant),
                            contentAlignment=Alignment.BottomCenter) {
                            Box(Modifier.fillMaxWidth().fillMaxHeight((day.percent/100f).coerceIn(0f,1f))
                                .clip(RoundedCornerShape(7.dp)).background(colors.primary))
                        }
                        Text(date.take(5),fontSize=12.sp)
                    }
                }
            }
        }
        Note(t("Günün kelimeleri için bir sütuna dokun.","Tap a bar to see that day’s words."))
    }
}

@Composable private fun HistoryRow(vm: Practice,day: Day,open: ()->Unit) = with(vm) {
    Surface(onClick=open,shape=Small,modifier=Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                Text(wordDate(day.date),Modifier.weight(1f),fontWeight=FontWeight.Bold)
                Text(if (day.total>0) "${day.percent}%" else "—",color=MaterialTheme.colorScheme.primary,
                    fontWeight=FontWeight.Bold)
                Icon(Icons.Default.KeyboardArrowRight,null)
            }
            Note(t("${day.correct} doğru · ${day.wrong} yanlış · ${day.hints} ipucu",
                "${day.correct} correct · ${day.wrong} incorrect · ${day.hints} hints"))
            Note(t("${day.oldReviews} tekrar · ${day.oldCount} farklı eski kelime",
                "${day.oldReviews} reviews · ${day.oldCount} distinct old words"))
            Text(t("${day.introduced} yeni kelime · ${day.learnedNew} öğrenilen",
                "${day.introduced} new words · ${day.learnedNew} learned"),color=MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable private fun DayDetails(vm: Practice,d: Dashboard,day: Day,close: ()->Unit) = with(vm) {
    val library = d.byId
    var deleting by remember(day.date,d.words,d.locked) { mutableStateOf<Word?>(null) }
    val editable = !d.locked && !loading
    BackHandler(enabled=editor == null && deleting == null,onBack=close)
    deleting?.let { word ->
        LibraryConfirmation(vm,word,LibraryAction.Delete) { deleting=null }
    }
    Column(Modifier.fillMaxSize().padding(horizontal=18.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            TextButton(onClick=close) { Text(t("Geri","Back")) }
            Spacer(Modifier.width(8.dp))
            Title(wordDate(day.date),23)
        }
        LazyColumn(Modifier.fillMaxWidth(),contentPadding=PaddingValues(top=8.dp,bottom=20.dp),
            verticalArrangement=Arrangement.spacedBy(10.dp)) {
            item {
                Panel {
                    Eyebrow(t("Yeni kelimeler","New words"))
                    Title("${day.learnedNew} / ${day.introduced}",25)
                    Note(if (day.introduced == 0) t("O gün yeni kelime çalışmadın.","No new words that day.")
                        else t("İşaretli kelimeleri o gün en az bir kez ipucusuz doğru bildin. Tekrarları devam eder.",
                            "You answered checked words correctly without a hint at least once that day. Reviews continue."))
                    if (d.locked && day.introduced > 0) Note(t(
                        "Buradan düzenlemek veya silmek için bugünkü çalışmayı iki yönde tamamla.",
                        "Finish today’s practice in both directions to edit or delete here."))
                }
            }
            items(day.newWords) { entry ->
                val live = entry.live(library)
                Panel {
                    Row(verticalAlignment=Alignment.CenterVertically) {
                        Text(live?.en ?: entry.en,Modifier.weight(1f),fontSize=19.sp,fontWeight=FontWeight.Bold)
                        if (entry.learned) Icon(Icons.Default.Check,t("İpucusuz doğru","Correct without help"),
                            tint=MaterialTheme.colorScheme.primary)
                    }
                    Text(live?.tr ?: entry.tr)
                    if (live == null) Note(t("Listede yok","No longer in your list"))
                    else Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(onClick={ openWord(live) },enabled=editable,shape=Small,modifier=Modifier.weight(1f),
                            contentPadding=PaddingValues(6.dp,8.dp)) {
                            Icon(if (d.locked) Icons.Default.Lock else Icons.Default.Edit,null,Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(t("Düzenle","Edit"))
                        }
                        TextButton(onClick={ deleting=live },enabled=editable,
                            colors=ButtonDefaults.textButtonColors(contentColor=MaterialTheme.colorScheme.error)) {
                            Icon(Icons.Default.Delete,null,Modifier.size(18.dp))
                            Spacer(Modifier.width(5.dp))
                            Text(t("Sil","Delete"))
                        }
                    }
                }
            }
        }
    }
}
