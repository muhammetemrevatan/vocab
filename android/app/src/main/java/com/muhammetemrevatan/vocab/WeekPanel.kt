package com.muhammetemrevatan.vocab

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable internal fun WeekPanel(vm: Practice, data: Dashboard) = with(vm) {
    val week = remember(data) { data.recentWeek() }
    if (week.isEmpty()) return@with
    val colors = MaterialTheme.colorScheme
    val locale = if (tr) Locale.forLanguageTag("tr") else Locale.ENGLISH
    val label = remember(locale) { DateTimeFormatter.ofPattern("EEEEE",locale) }
    val full = remember(locale) { DateTimeFormatter.ofPattern("d MMMM EEEE",locale) }
    Panel {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Text(t("Son 7 gün","Last 7 days"),Modifier.weight(1f),fontWeight=FontWeight.SemiBold)
            data.daily.streak?.let {
                Text(t("Seri · $it gün","Streak · $it days"),color=colors.primary)
            }
        }
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
            week.forEach { day ->
                val state = when {
                    day.active -> t("Çalışıldı", "Studied")
                    day.frozen -> t("Donduruldu", "Frozen")
                    else -> t("Çalışılmadı", "No practice")
                }
                val description = day.date.format(full) + " · " + state
                val background = when {
                    day.active -> colors.primary
                    day.frozen -> colors.secondaryContainer
                    else -> colors.surfaceVariant
                }
                val foreground = when {
                    day.active -> colors.onPrimary
                    day.frozen -> colors.onSecondaryContainer
                    else -> colors.onSurfaceVariant
                }
                Column(Modifier.weight(1f).clearAndSetSemantics { contentDescription=description },
                    horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(6.dp)) {
                    Text(day.date.format(label),style=MaterialTheme.typography.labelMedium,color=colors.onSurfaceVariant)
                    Box(Modifier.size(32.dp).background(background, CircleShape), contentAlignment=Alignment.Center) {
                        Text(if (day.frozen) "❄" else day.date.dayOfMonth.toString(),
                            style=MaterialTheme.typography.labelLarge, color=foreground)
                    }
                }
            }
        }
        if (week.any { it.frozen }) Note(t("❄ Donduruldu", "❄ Frozen"))
    }
}
