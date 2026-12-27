package com.muhammetemrevatan.vocab

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.isOutOfBounds
import androidx.compose.ui.input.pointer.pointerInput

@Composable
internal fun Modifier.holdToRecord(
    hold: Boolean,
    enabled: Boolean,
    onHold: () -> ((Boolean) -> Unit)?
): Modifier {
    if (!hold) return this
    val canPress by rememberUpdatedState(enabled)
    val begin by rememberUpdatedState(onHold)
    // Keep the pointer handler through Preparing/Listening. The Button still
    // supplies keyboard and accessibility click actions for tap control.
    return pointerInput(Unit) {
        awaitEachGesture {
            val down = awaitFirstDown(pass = PointerEventPass.Initial)
            if (!canPress) return@awaitEachGesture
            down.consume()
            val finish = begin() ?: return@awaitEachGesture
            var released = false
            try {
                while (true) {
                    val event = awaitPointerEvent(PointerEventPass.Initial)
                    val finger = event.changes.firstOrNull { it.id == down.id } ?: break
                    if (finger.isConsumed || finger.isOutOfBounds(size, extendedTouchPadding) ||
                        event.changes.any { it.id != down.id && it.pressed }) break
                    if (!finger.pressed) {
                        finger.consume()
                        released = true
                        break
                    }
                }
            } finally {
                finish(released)
            }
        }
    }
}
