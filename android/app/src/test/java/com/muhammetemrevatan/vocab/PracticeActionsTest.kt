package com.muhammetemrevatan.vocab

import org.junit.Assert.*
import org.junit.Test

class PracticeActionsTest {
    private fun controls(
        speech: Boolean = true,
        phase: MicPhase = MicPhase.Idle,
        loading: Boolean = false,
        modalOpen: Boolean = false,
        stale: Boolean = false,
        graded: Boolean = false,
        pending: Boolean = false,
        needsConfirmation: Boolean = false,
        hasAnswer: Boolean = false
    ) = practiceActions(speech, phase, loading, modalOpen, stale, graded, pending, needsConfirmation, hasAnswer)

    @Test fun blankAnswerLeavesOnlyTheMicrophoneAvailable() {
        val empty = controls()
        assertEquals(PracticePrimary.Check, empty.primary)
        assertFalse(empty.primaryEnabled)
        assertEquals(MicPhase.Idle, empty.micPhase)
        assertTrue(empty.micEnabled)
        assertTrue(controls(hasAnswer = true).primaryEnabled)
        val typingOnly = controls(speech = false, hasAnswer = true)
        assertTrue(typingOnly.primaryEnabled)
        assertNull(typingOnly.micPhase)
    }

    @Test fun recordingAndTranscriptionBlockSubmission() {
        for (phase in listOf(MicPhase.Preparing, MicPhase.Listening, MicPhase.Transcribing)) {
            val actions = controls(phase = phase, hasAnswer = true)
            assertEquals(phase, actions.micPhase)
            assertFalse(actions.primaryEnabled)
            assertEquals(phase == MicPhase.Listening, actions.micEnabled)
        }
    }

    @Test fun existingAnswerCanBeConfirmedAndNextNeedsNoText() {
        val confirm = controls(needsConfirmation = true, hasAnswer = true)
        assertEquals(PracticePrimary.Confirm, confirm.primary)
        assertTrue(confirm.primaryEnabled)
        assertTrue(confirm.micEnabled)
        val next = controls(graded = true)
        assertEquals(PracticePrimary.Next, next.primary)
        assertTrue(next.primaryEnabled)
        assertNull(next.micPhase)
    }

    @Test fun failedRequestOffersRetryWithoutRestartingRecording() {
        val pending = controls(pending = true, hasAnswer = true)
        assertEquals(PracticePrimary.Retry, pending.primary)
        assertTrue(pending.primaryEnabled)
        assertNull(pending.micPhase)

        val waiting = controls(pending = true, hasAnswer = true, loading = true)
        assertEquals(PracticePrimary.Checking, waiting.primary)
        assertFalse(waiting.primaryEnabled)
        assertFalse(waiting.micEnabled)
    }

    @Test fun staleCardReloadsAndOpenEditorsBlockBothActions() {
        val stale = controls(stale = true, graded = true)
        assertEquals(PracticePrimary.Reload, stale.primary)
        assertTrue(stale.primaryEnabled)
        assertNull(stale.micPhase)

        val editing = controls(modalOpen = true, hasAnswer = true)
        assertFalse(editing.primaryEnabled)
        assertFalse(editing.micEnabled)
    }

    @Test fun compactWidthKeepsTheMicrophoneIconAndRoomForTheMainLabel() {
        assertFalse(showMicButtonText(290f, 1f))
        assertFalse(showMicButtonText(360f, 1.4f))
        assertTrue(showMicButtonText(360f, 1f))
        assertFalse(showMicButtonText(620f, 2f))
    }
}
