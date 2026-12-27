package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.util.Locale

@Composable internal fun Home(vm: Practice, data: Dashboard) = with(vm) {
    val draft = resumeCourse
    val status = data.todayStatus(draft)
    val locale = if (tr) Locale.forLanguageTag("tr") else Locale.ENGLISH
    val date = remember(data.date, locale) { todayDateLabel(data.date, locale) }
    var confirmDiscard by remember(draft) { mutableStateOf(false) }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Box(Modifier.widthIn(max = 680.dp).fillMaxSize()) {
            Page {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Note(date)
                    Text(t("Günlük çalışma", "Daily practice"), style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.SemiBold, modifier = Modifier.semantics { heading() })
                }
                if (data.daily.yesterdayWasFrozen) Surface(
                    color = MaterialTheme.colorScheme.secondaryContainer, shape = Small,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(t("❄ Dünkü serin donduruldu.", "❄ Your streak was frozen yesterday."),
                        Modifier.padding(14.dp), color = MaterialTheme.colorScheme.onSecondaryContainer)
                }
                TodayCard(vm, data, status, draft)
                when (status) {
                    TodayStatus.ResumeDraft -> {
                        TextButton(onClick = { confirmDiscard = true }, enabled = !loading) {
                            Text(t("Taslağı sil", "Discard draft"))
                        }
                    }
                    else -> {
                        if (status == TodayStatus.Completed || status == TodayStatus.NoDue) {
                            if (data.canStart(Mode.Extra) || data.canStart(Mode.Hard)) {
                                Text(t("Serbest çalışma", "Free practice"), style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.SemiBold, modifier = Modifier.semantics { heading() })
                                FreePracticeButtons(vm, data)
                            }
                        }
                        if (status == TodayStatus.Start || status == TodayStatus.Continue) Panel {
                            val directions = listOf(t("Karışık", "Mixed"), "EN → TR", "TR → EN")
                            Choice(t("Soru yönü", "Direction"), directions[direction.ordinal], directions) {
                                if (!loading) direction = Direction.entries[it]
                            }
                            if (data.today.total > 0) {
                                HorizontalDivider()
                                TodayMetrics(listOf(
                                    t("Doğru", "Correct") to data.today.correct.toString(),
                                    t("Yanlış", "Incorrect") to data.today.wrong.toString(),
                                    t("Başarı", "Accuracy") to AnswerRate(data.today.correct, data.today.total).percent
                                ), MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        if (status != TodayStatus.Empty) WeekPanel(vm, data)
                    }
                }
            }
        }
    }
    if (confirmDiscard && draft != null) AlertDialog(
        onDismissRequest = { confirmDiscard = false },
        title = { Text(t("Taslağı sil?", "Discard draft?")) },
        text = { Text(t("Bu cihazdaki gönderilmemiş cevabın silinir. Kaydedilen cevapların korunur.",
            "The unsent answer on this device will be removed. Saved answers are kept.")) },
        confirmButton = {
            TextButton(onClick = { confirmDiscard = false; discardSaved() }, enabled = !loading) {
                Text(t("Taslağı sil", "Discard draft"))
            }
        },
        dismissButton = {
            TextButton(onClick = { confirmDiscard = false }) { Text(t("Vazgeç", "Cancel")) }
        }
    )
}
