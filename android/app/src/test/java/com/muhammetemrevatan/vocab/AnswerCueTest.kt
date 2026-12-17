package com.muhammetemrevatan.vocab

import org.junit.Assert.*
import org.junit.Test

class AnswerCueTest {
    @Test fun onlyOneCuePerFinalAnswerAndCanBeMuted() {
        val feedback = AnswerFeedback()
        assertNull(feedback.take())
        for (correct in listOf(true,false)) {
            feedback.answered(correct,true)
            assertEquals(correct,feedback.take())
            assertNull(feedback.take())
            feedback.answered(correct,false)
            assertNull(feedback.take())
        }
    }

    @Test fun shortSoftTonesRiseAndFallBelowTheMicrophonePitch() {
        for (correct in listOf(true,false)) {
            val samples = answerTone(correct)
            assertEquals(190 * CUE_RATE / 1000,samples.size)
            assertEquals(0,samples.first().toInt())
            assertEquals(0,samples.last().toInt())
            assertTrue(samples.all { it.toInt() in -2100..2100 })
            fun crossings(ms: Int): Int {
                val start = ms*CUE_RATE/1000
                return (start until start+CUE_RATE/25).count { samples[it-1]<=0 && samples[it]>0 }
            }
            val first = crossings(10)
            val last = crossings(110)
            assertTrue(first in 13..27 && last in 13..27)
            assertEquals(correct, last > first)
            assertFalse(samples.contentEquals(microphoneTone(correct)))
        }
    }
}
