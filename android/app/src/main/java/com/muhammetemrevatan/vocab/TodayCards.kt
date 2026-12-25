package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable internal fun TodayCard(vm: Practice, data: Dashboard, status: TodayStatus, draft: Course?) = with(vm) {
    val complete = status == TodayStatus.Completed || status == TodayStatus.NoDue
    val background = if (complete) Color(if (dark) 0xff193831 else 0xffe0f4e9) else Color(0xff253373)
    val ink = if (complete) Color(if (dark) 0xffdef8ec else 0xff174739) else Color.White
    val secondaryInk = if (complete) ink.copy(alpha = .86f) else Color(0xffdce5ff)
    val accuracy = AnswerRate(data.today.correct, data.today.total)
    Surface(color = background, contentColor = ink, shape = RoundedCornerShape(24.dp),
        modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            when (status) {
                TodayStatus.ResumeDraft -> {
                    Text(draft?.let { t(it.turkish, it.english) }.orEmpty(), color = secondaryInk,
                        style = MaterialTheme.typography.labelLarge)
                    Title(t("Yarım kalan çalışma", "Unfinished practice"), 25)
                    Text(t("Kaydettiğin karta ve cevap taslağına dön.", "Go back to your saved card and answer."),
                        color = secondaryInk)
                    TodayAction(t("Kaldığın yerden devam et", "Resume practice"), !loading) { resumeSaved() }
                }
                TodayStatus.Start, TodayStatus.Continue -> {
                    val remaining = data.remaining
                    if (remaining != null) {
                        Text(t("Kalan kelime", "Words left"), color = secondaryInk,
                            style = MaterialTheme.typography.labelLarge)
                        Text(remaining.toString(), style = MaterialTheme.typography.displayMedium,
                            fontWeight = FontWeight.Bold)
                    } else Title(t("Bugünkü kelimelerin hazır", "Today's words are ready"), 25)
                    if (data.today.total > 0) Text(t("Bugün ${data.today.total} cevap verdin.",
                        "You answered ${data.today.total} times today."), color = secondaryInk)
                    val label = if (status == TodayStatus.Start) t("Günlük çalışmaya başla", "Start daily practice")
                        else t("Çalışmaya devam et", "Continue practice")
                    TodayAction(label, !loading) { start(Mode.Daily) }
                }
                TodayStatus.Completed, TodayStatus.NoDue -> {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(Icons.Default.Check, contentDescription = null)
                        Title(if (status == TodayStatus.Completed) t("Bugünlük tamam!", "Done for today!")
                            else t("Bugün bekleyen soru yok", "No reviews due today"), 24)
                    }
                    if (status == TodayStatus.Completed) {
                        Text(t("${data.today.distinct} kelime çalıştın.", "You studied ${data.today.distinct} words."), color = secondaryInk)
                        TodayMetrics(listOf(
                            t("Doğru", "Correct") to data.today.correct.toString(),
                            t("Yanlış", "Incorrect") to data.today.wrong.toString(),
                            t("Başarı", "Accuracy") to accuracy.percent
                        ), secondaryInk)
                    }
                    data.tomorrow?.let {
                        Text(t("Yarın · ${it.reviews} tekrar, tahmini ${it.newWords} yeni kelime",
                            "Tomorrow · ${it.reviews} reviews, about ${it.newWords} new words"), color = secondaryInk)
                    }
                    OutlinedButton(onClick = { tab = 2 }, enabled = !loading,
                        modifier = Modifier.heightIn(min = 48.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = ink),
                        shape = Small) { Text(t("İstatistikleri gör", "View statistics")) }
                }
                TodayStatus.Empty -> {
                    Title(t("İlk kelimeni ekle", "Add your first word"), 25)
                    Text(t("Eklediğin kelimelerle günlük çalışmaya başlayabilirsin.",
                        "Add a word to get started with daily practice."), color = secondaryInk)
                    Button(onClick = { tab = 1; if (!data.locked) addWord() }, enabled = !loading,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp), shape = Small,
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xff253373))) {
                        Text(t("Kelime ekle", "Add word"), fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable private fun TodayAction(label: String, enabled: Boolean, run: () -> Unit) {
    Button(onClick = run, enabled = enabled, shape = Small, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xff253373))) {
        Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
        Text(label, fontWeight = FontWeight.SemiBold)
    }
}

@Composable internal fun TodayMetrics(items: List<Pair<String, String>>, secondaryInk: Color) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        if (todaySingleColumn(maxWidth.value, LocalDensity.current.fontScale)) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items.forEach { (label, value) ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Text(label, Modifier.weight(1f), color = secondaryInk)
                        Text(value, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                items.forEach { (label, value) ->
                    Column(Modifier.weight(1f)) {
                        Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                        Text(label, color = secondaryInk, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable internal fun FreePracticeButtons(vm: Practice, data: Dashboard) = with(vm) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        if (todaySingleColumn(maxWidth.value, LocalDensity.current.fontScale)) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FreePracticeButton(vm, data, Mode.Extra, Modifier.fillMaxWidth())
                FreePracticeButton(vm, data, Mode.Hard, Modifier.fillMaxWidth())
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FreePracticeButton(vm, data, Mode.Extra, Modifier.weight(1f))
                FreePracticeButton(vm, data, Mode.Hard, Modifier.weight(1f))
            }
        }
    }
}

@Composable private fun FreePracticeButton(vm: Practice, data: Dashboard, mode: Mode, modifier: Modifier) = with(vm) {
    val label = if (mode == Mode.Extra) t("Ek çalışma", "Extra practice") else t("Zor kelimeler", "Hard words")
    OutlinedButton(onClick = { start(mode) }, enabled = !loading && data.canStart(mode),
        modifier = modifier.heightIn(min = 52.dp), shape = Small) { Text(label) }
}
