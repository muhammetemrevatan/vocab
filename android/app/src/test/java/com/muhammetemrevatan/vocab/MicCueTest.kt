package com.muhammetemrevatan.vocab

import org.junit.Assert.*
import org.junit.Test

class MicCueTest {
    @Test fun directionAndVolume() {
        for (start in listOf(true, false)) {
            val samples = microphoneTone(start)
            assertEquals(CUE_RATE * 130 / 1000, samples.size)
            assertEquals(0, samples.first().toInt())
            assertTrue(kotlin.math.abs(samples.last().toInt()) < 20)
            assertTrue(samples.all { it.toInt() in -3500..3500 })
            fun crossings(at: Int) = (at+1 until at+CUE_RATE/20).count {
                samples[it-1] <= 0 && samples[it] > 0
            }
            assertEquals(start, crossings(samples.size - CUE_RATE/20) > crossings(0))
        }
    }

    @Test fun noInputNoSoundsThenExactlyOnePair() {
        val cues = mutableListOf<Boolean>()
        val feedback = MicFeedback { cues.add(it) }
        feedback.stopped()
        assertTrue(cues.isEmpty())
        feedback.ready()
        feedback.ready()
        feedback.stopped()
        feedback.stopped()
        assertEquals(listOf(true, false), cues)
    }

    @Test fun chimeEchoDoesNotTriggerEndOfSpeech() {
        val feedback = MicFeedback { true }
        val detector = SilenceDetector()
        feedback.ready()
        val loud = ShortArray(320) { 2300 }
        val quiet = ShortArray(320)
        repeat(9) { if (feedback.detectFrame()) detector.push(loud) }
        repeat(42) { assertFalse(detector.push(quiet)) }
        assertFalse(detector.heard)
        repeat(3) { assertTrue(feedback.detectFrame()); detector.push(loud) }
        repeat(39) { assertFalse(detector.push(quiet)) }
        assertTrue(detector.push(quiet))
    }

    @Test fun unavailableOutputKeepsDetectionActive() {
        val feedback = MicFeedback { false }
        feedback.ready()
        assertTrue(feedback.detectFrame())
        feedback.stopped()
    }
}
