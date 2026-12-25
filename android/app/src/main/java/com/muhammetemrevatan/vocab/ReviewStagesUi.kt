package com.muhammetemrevatan.vocab

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable internal fun ReviewStageRow(vm: Practice, track: ReviewTrack) = with(vm) {
    val colors = MaterialTheme.colorScheme
    val green = if (dark) Color(0xff75dfaa) else Color(0xff14754c)
    val label = when (track.direction) {
        Direction.Turkish -> t("İngilizce → Türkçe","English → Turkish")
        Direction.English -> t("Türkçe → İngilizce","Turkish → English")
        else -> t("Genel ilerleme","Overall progress")
    }
    val status = track.currentDays?.let { t("$it günlük aşama","$it-day stage") }
        ?: if (track.started) t("Öğrenme aşaması","Learning") else t("Henüz başlanmadı","Not started")
    Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Text(label,fontWeight=FontWeight.Bold)
        Text(status,color=if (track.stage > 0) green else colors.onSurfaceVariant)
        if (track.intervals.isNotEmpty()) {
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                // Wrap at larger text sizes so two-digit intervals remain legible.
                val minCell = 34.dp * LocalDensity.current.fontScale.coerceAtLeast(1f)
                val count = track.intervals.size
                val capacity = ((maxWidth + 6.dp) / (minCell + 6.dp)).toInt().coerceAtLeast(1)
                val rows = (count + capacity - 1) / capacity
                val columns = (count + rows - 1) / rows
                val height = ((maxWidth - 6.dp * (columns - 1)) / columns).coerceAtMost(64.dp.coerceAtLeast(minCell))
                Column(verticalArrangement=Arrangement.spacedBy(6.dp)) {
                    track.intervals.chunked(columns).forEachIndexed { row, days ->
                        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                            days.forEachIndexed { index, day ->
                                val step = row * columns + index + 1
                                val current = step == track.stage
                                val reached = step < track.stage
                                val state = when {
                                    current -> t("Güncel aşama","Current stage")
                                    reached -> t("Geçildi","Reached")
                                    else -> t("Henüz ulaşılmadı","Not reached")
                                }
                                Surface(
                                    modifier=Modifier.weight(1f).height(height)
                                        .semantics { stateDescription = state },
                                    shape=RoundedCornerShape(10.dp),
                                    color=when {
                                        current -> green
                                        reached -> green.copy(alpha=0.14f)
                                        else -> colors.surfaceVariant
                                    },
                                    contentColor=when {
                                        current -> if (dark) Color(0xff073420) else Color.White
                                        reached -> green
                                        else -> colors.onSurfaceVariant
                                    },
                                    border=if (reached) BorderStroke(1.dp,green.copy(alpha=0.45f)) else null
                                ) {
                                    Box(contentAlignment=Alignment.Center) { Text(day.toString(),fontWeight=FontWeight.Bold) }
                                }
                            }
                            repeat(columns-days.size) { Spacer(Modifier.weight(1f)) }
                        }
                    }
                }
            }
        }
        Note(t("Sonraki tekrar · ","Next review · ")+track.nextDate)
        if (track.direction != null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) {
                    Note(t("Genel başarı","Overall accuracy"))
                    Text(track.overall.display,fontWeight=FontWeight.SemiBold)
                }
                Column(Modifier.weight(1f)) {
                    Note(t("İlk deneme","First try"))
                    Text(track.recall.display,fontWeight=FontWeight.SemiBold)
                }
            }
        }
    }
}
