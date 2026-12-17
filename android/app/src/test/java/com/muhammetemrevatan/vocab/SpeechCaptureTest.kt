package com.muhammetemrevatan.vocab

import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin
import kotlin.random.Random

class SpeechCaptureTest {
    private val quiet = ShortArray(SpeechCapture.FRAME)
    private val random = Random(23)
    private fun noise(amplitude: Int) = ShortArray(320) { random.nextInt(-amplitude,amplitude+1).toShort() }
    private fun vowel(i: Int, amplitude: Int = 1000) = ShortArray(320) {
        val phase = 2*PI*175*(i*320+it)/16000
        (amplitude * (sin(phase) + 0.33*sin(phase*3))).toInt().toShort()
    }

    @Test fun silenceAndIsolatedBurstsNeverAddUp() {
        val capture = SpeechCapture()
        repeat(749) {
            assertFalse(capture.push(if (it%32 < 3) vowel(it) else quiet))
        }
        assertTrue(capture.push(quiet))
        assertFalse(capture.heard)
        assertNull(capture.recording())
    }

    @Test fun chimeAndDelayedEchoDoNotStopListening() {
        val capture = SpeechCapture()
        val tone = microphoneTone(true)
        val echo = ShortArray(320*7) { (tone.getOrNull(it*3/2) ?: 0).toShort() }
        repeat(2) {
            repeat(7) { i -> assertFalse(capture.push(echo.copyOfRange(i*320,i*320+320))) }
            repeat(6) { assertFalse(capture.push(quiet)) }
        }
        repeat(110) { assertFalse(capture.push(quiet)) }
        assertFalse(capture.heard)
        repeat(10) { assertFalse(capture.push(vowel(it))) }
        repeat(44) { assertFalse(capture.push(quiet)) }
        assertTrue(capture.push(quiet))
        assertTrue(capture.heard)
    }

    @Test fun waitsForShortAnswerButManualStopIsImmediate() {
        val capture = SpeechCapture()
        repeat(5) { assertFalse(capture.push(vowel(it))) }
        assertNotNull(capture.recording())
        repeat(74) { assertFalse(capture.push(quiet)) }
        assertTrue(capture.push(quiet))
    }

    @Test fun quietSpeechInBackgroundNoiseGetsBoundedGainAndLeadIn() {
        val capture = SpeechCapture()
        repeat(160) { assertFalse(capture.push(noise(65))) }
        assertFalse(capture.heard)
        repeat(12) { i ->
            val voice = vowel(i,160)
            val room = noise(65)
            assertFalse(capture.push(ShortArray(320) { (voice[it]+room[it]).toShort() }))
        }
        assertTrue(capture.heard)
        repeat(44) { assertFalse(capture.push(noise(65))) }
        assertTrue(capture.push(noise(65)))
        val clip = capture.recording()!!
        assertTrue(clip.size in 640*45..640*55)
        val pcm = ByteBuffer.wrap(clip).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val peak = (0 until pcm.limit()).maxOf { abs(pcm[it].toInt()) }
        assertTrue(peak in 500..1800)
    }

    @Test fun constantRoomNoiseAndHandlingClicksAreNotWords() {
        val capture = SpeechCapture()
        repeat(300) { i ->
            val room = noise(800)
            if (i % 43 == 0) room[40] = Short.MAX_VALUE
            assertFalse(capture.push(room))
        }
        assertFalse(capture.heard)
        assertNull(capture.recording())
    }

    @Test fun lowHumDoesNotTriggerSpeechOrKeepTheMicOpen() {
        val capture = SpeechCapture()
        fun hum() = ShortArray(320) { (700 * sin(2*PI*100*it/16000)).toInt().toShort() }
        repeat(120) { assertFalse(capture.push(hum())) }
        assertFalse(capture.heard)
        repeat(12) { assertFalse(capture.push(vowel(it,1800))) }
        repeat(44) { assertFalse(capture.push(hum())) }
        assertTrue(capture.push(hum()))
    }

    @Test fun shortVowelWithFricativeInEitherOrderIsEnough() {
        for (startsWithVowel in listOf(true,false)) {
            val capture = SpeechCapture()
            repeat(80) { assertFalse(capture.push(quiet)) }
            fun vowelPart() = repeat(2) { assertFalse(capture.push(vowel(it,160))) }
            if (startsWithVowel) vowelPart()
            repeat(4) { assertFalse(capture.push(noise(200))) }
            if (!startsWithVowel) vowelPart()
            assertTrue(capture.heard)
            assertNotNull(capture.recording())
        }
    }

    @Test fun naturalPauseDoesNotSplitAnAnswer() {
        val capture = SpeechCapture()
        repeat(80) { assertFalse(capture.push(quiet)) }
        repeat(12) { assertFalse(capture.push(vowel(it))) }
        repeat(38) { assertFalse(capture.push(quiet)) }
        repeat(12) { assertFalse(capture.push(vowel(it))) }
        repeat(44) { assertFalse(capture.push(quiet)) }
        assertTrue(capture.push(quiet))
    }

    @Test fun longSpeechIsBoundedByServerLimit() {
        val capture = SpeechCapture()
        repeat(749) { assertFalse(capture.push(vowel(it,23000))) }
        assertTrue(capture.push(vowel(749,23000)))
        assertEquals(480000,capture.recording()!!.size)
    }
}
