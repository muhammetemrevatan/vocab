package com.muhammetemrevatan.vocab

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable internal fun PracticeCardLayout(
    card: CardData,
    controls: @Composable () -> Unit,
    content: @Composable ColumnScope.() -> Unit
) {
    // The outer Scaffold already handles keyboard and system bar insets.
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
            key(card) { Page(content) }
        }
        controls()
    }
}

@Composable internal fun PracticeActionBar(
    vm: Practice,
    current: CardData,
    actions: PracticeActions,
    onPrimary: () -> Unit,
    onMic: () -> Unit,
    onHold: () -> ((Boolean) -> Unit)?
) = with(vm) {
    val colors = MaterialTheme.colorScheme
    val phase = actions.micPhase
    val hold = micControl == MicControl.Hold && voice == Voice.Off
    val status = when {
        phase == MicPhase.Listening && !hold -> listeningLabel
        phase != null && phase != MicPhase.Idle -> audioStatus
        phase == MicPhase.Idle && retryNotice -> t("Ses net değil. Tekrar konuşmak için mikrofona dokun.",
            "Audio unclear. Tap the microphone to speak again.")
        phase == MicPhase.Idle && hold -> t("Konuşmak için mikrofona basılı tut.", "Hold the microphone to talk.")
        else -> ""
    }
    val primaryText = when (actions.primary) {
        PracticePrimary.Reload -> t("Soruyu yenile", "Reload question")
        PracticePrimary.Next -> if (mode == Mode.Phrase) t("Sonraki kalıp", "Next phrase")
            else t("Sonraki kelime", "Next word")
        PracticePrimary.Checking -> t("Kontrol ediliyor…", "Checking…")
        PracticePrimary.Retry -> t("Tekrar dene", "Retry")
        PracticePrimary.Confirm -> t("Cevabı onayla", "Confirm answer")
        PracticePrimary.Check -> t("Kontrol et", "Check answer")
    }
    Surface(Modifier.fillMaxWidth(), color = colors.surface, tonalElevation = 3.dp) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            HorizontalDivider()
            BoxWithConstraints(Modifier.widthIn(max = 680.dp).fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp)) {
                val showMicText = showMicButtonText(maxWidth.value, LocalDensity.current.fontScale)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (status.isNotEmpty()) Text(status, style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    if (phase != null && noiseFallback) Text(
                        t("GTCRN açılamadı. Standart mod kullanılıyor.", "GTCRN unavailable. Using Standard mode."),
                        style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Button(onClick = onPrimary, enabled = actions.primaryEnabled, shape = Small,
                            modifier = Modifier.weight(1f).heightIn(min = 52.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)) {
                            Text(primaryText, fontWeight = FontWeight.SemiBold)
                        }
                        if (phase != null) PracticeMicButton(vm, current, phase, actions.micEnabled, showMicText, hold, onMic, onHold)
                    }
                }
            }
        }
    }
}

@Composable private fun PracticeMicButton(
    vm: Practice,
    current: CardData,
    phase: MicPhase,
    enabled: Boolean,
    showText: Boolean,
    hold: Boolean,
    onClick: () -> Unit,
    onHold: () -> ((Boolean) -> Unit)?
) = with(vm) {
    val listening = phase == MicPhase.Listening
    val label = when (phase) {
        MicPhase.Listening -> if (hold) audioStatus else t("Kaydı durdur", "Stop recording")
        MicPhase.Preparing, MicPhase.AwaitingRelease, MicPhase.Transcribing -> audioStatus
        MicPhase.Idle -> when {
            hold && current.englishAnswer -> t("İngilizce konuşmak için basılı tut", "Hold to speak English")
            hold -> t("Türkçe konuşmak için basılı tut", "Hold to speak Turkish")
            current.englishAnswer -> t("İngilizce söyle", "Speak English")
            else -> t("Türkçe söyle", "Speak Turkish")
        }
    }
    val colors = MaterialTheme.colorScheme
    val buttonColors = if (listening) ButtonDefaults.filledTonalButtonColors(
        containerColor = colors.errorContainer, contentColor = colors.onErrorContainer
    ) else ButtonDefaults.filledTonalButtonColors()

    FilledTonalButton(onClick = onClick, enabled = enabled, shape = Small, colors = buttonColors,
        modifier = Modifier.sizeIn(minWidth = 56.dp, minHeight = 52.dp)
            .semantics { contentDescription = label }
            .holdToRecord(hold, enabled, onHold),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)) {
        val ink = LocalContentColor.current
        PracticeMicIcon(ink, listening)
        if (showText) {
            Spacer(Modifier.width(6.dp))
            Text(when {
                hold -> t("Basılı tut", "Hold")
                listening -> t("Durdur", "Stop")
                else -> t("Konuş", "Speak")
            })
        }
    }
}

@Composable private fun PracticeMicIcon(ink: Color, stop: Boolean) {
    Canvas(Modifier.size(24.dp)) {
        if (stop) {
            drawRoundRect(ink, Offset(5.dp.toPx(), 5.dp.toPx()), Size(14.dp.toPx(), 14.dp.toPx()),
                CornerRadius(2.dp.toPx()))
        } else {
            drawRoundRect(ink, Offset(8.dp.toPx(), 1.dp.toPx()), Size(8.dp.toPx(), 13.dp.toPx()),
                CornerRadius(4.dp.toPx()))
            drawArc(ink, 0f, 180f, false, Offset(4.dp.toPx(), 3.dp.toPx()), Size(16.dp.toPx(), 16.dp.toPx()),
                style = Stroke(2.dp.toPx()))
            drawLine(ink, Offset(center.x, 19.dp.toPx()), Offset(center.x, 23.dp.toPx()), 2.dp.toPx())
        }
    }
}
