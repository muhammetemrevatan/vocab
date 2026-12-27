package com.muhammetemrevatan.vocab

import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class MicControlTest {
    @Test fun existingAndUnknownPreferencesKeepTapControl() {
        assertEquals(MicControl.Tap, MicControl.stored(null))
        assertEquals(MicControl.Tap, MicControl.stored("unexpected"))
        MicControl.entries.forEach { assertEquals(it, MicControl.stored(it.name)) }
    }

    @Test fun pauseOnlyStopsTapAndAutomaticCapture() {
        val silence = ShortArray(SpeechCapture.FRAME)
        val syllable = ShortArray(SpeechCapture.FRAME) { if (it % 50 < 25) 500 else -500 }
        for (waitForSpeech in listOf(false, true)) {
            val detector = SpeechCapture(waitForSpeech)
            repeat(30) { assertFalse(detector.push(syllable, true)) }
            repeat(49) { assertFalse(detector.push(silence, false)) }
            assertTrue(detector.push(silence, false))
        }

        val held = SpeechCapture(stopOnSilence = false)
        repeat(30) { assertFalse(held.push(syllable, true)) }
        repeat(100) { assertFalse(held.push(silence, false)) }
        repeat(12) { assertFalse(held.push(syllable, true)) }
        assertTrue(held.recording()!!.size > 100 * SpeechCapture.FRAME * 2)
    }

    @Test fun holdingKeepsTheExistingAudioLimit() {
        val silence = ShortArray(SpeechCapture.FRAME)
        VoicePipeline(null, stopOnSilence = false).use { pipeline ->
            repeat(SpeechCapture.MAX_FRAMES - 1) { assertFalse(pipeline.push(silence)) }
            assertTrue(pipeline.push(silence))
            assertNull(pipeline.recording())
        }
    }

    @Test fun recordingAtTheLimitWaitsForReleaseAndCanBeDiscarded() = runBlocking {
        val held = MicHold()
        var sent = false
        val upload = launch(start = CoroutineStart.UNDISPATCHED) {
            held.awaitRelease()
            sent = true
        }
        assertFalse(held.released)
        assertFalse(sent)
        held.finish()
        upload.join()
        assertTrue(sent)
        assertTrue(held.released)

        val abandoned = MicHold()
        val cancelledUpload = launch(start = CoroutineStart.UNDISPATCHED) {
            abandoned.awaitRelease()
            fail("Cancelled recording must never transcribe")
        }
        cancelledUpload.cancelAndJoin()
        assertFalse(abandoned.released)
    }
}
