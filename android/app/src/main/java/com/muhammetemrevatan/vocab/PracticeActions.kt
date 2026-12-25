package com.muhammetemrevatan.vocab

internal enum class PracticePrimary { Reload, Next, Checking, Retry, Confirm, Check }

internal data class PracticeActions(
    val primary: PracticePrimary,
    val primaryEnabled: Boolean,
    val micPhase: MicPhase?,
    val micEnabled: Boolean
)

internal fun practiceActions(
    speech: Boolean,
    phase: MicPhase,
    loading: Boolean,
    modalOpen: Boolean,
    stale: Boolean,
    graded: Boolean,
    pending: Boolean,
    needsConfirmation: Boolean,
    hasAnswer: Boolean
): PracticeActions {
    val primary = when {
        stale -> PracticePrimary.Reload
        graded -> PracticePrimary.Next
        pending && loading -> PracticePrimary.Checking
        pending -> PracticePrimary.Retry
        needsConfirmation -> PracticePrimary.Confirm
        else -> PracticePrimary.Check
    }
    val enabled = !loading && !modalOpen
    val mic = phase.takeIf { speech && !graded && !stale && !pending }
    return PracticeActions(
        primary = primary,
        primaryEnabled = enabled && phase == MicPhase.Idle && (stale || graded || hasAnswer),
        micPhase = mic,
        micEnabled = enabled && (mic == MicPhase.Idle || mic == MicPhase.Listening)
    )
}

internal fun showMicButtonText(widthDp: Float, fontScale: Float) = widthDp / fontScale >= 340f
