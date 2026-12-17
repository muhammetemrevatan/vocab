package com.muhammetemrevatan.vocab

import java.io.File
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.*
import org.junit.Test

class GtcrnTest {
    private val model = File("src/main/assets/gtcrn.onnx").readBytes()

    @Test fun streamingMatchesNumpyReferenceIncludingFinalPartialHop() {
        // Independent NumPy rfft/irfft + ONNX Runtime 1.32 reference, sampled every 193 samples.
        val expected = intArrayOf(807,702,-1810,1966,-1806,1623,-1395,967,-390,137,-86,11,2,-15,24,-37,31,-37,30)
        val actual = mutableListOf<Short>()
        val emit = { frame: ShortArray -> actual.addAll(frame.asList()); false }
        Gtcrn.open(model).use { stream ->
            repeat(11) { block ->
                val samples = ShortArray(SpeechCapture.FRAME) {
                    val i = block * SpeechCapture.FRAME + it
                    (4000*sin(0.08*i) + 2500*cos(0.22*i)).toInt().toShort()
                }
                assertFalse(stream.push(samples,emit))
            }
            stream.flush(emit)
            stream.flush(emit)
        }
        assertEquals(11 * SpeechCapture.FRAME,actual.size)
        expected.forEachIndexed { i, x -> assertTrue("sample $i", abs(actual[i*193] - x) <= 3) }
        assertTrue(abs(actual.last() + 38) <= 3)
    }

    @Test fun silenceStopsAtInputLimitAndDoesNotSendAudio() {
        VoicePipeline(Gtcrn.open(model)).use { pipeline ->
            val silence = ShortArray(SpeechCapture.FRAME)
            repeat(SpeechCapture.MAX_FRAMES - 1) { assertFalse(pipeline.push(silence)) }
            assertTrue(pipeline.push(silence))
            assertNull(pipeline.recording())
        }
    }

    @Test fun standardPreservesThePreviousDetectorAndRecordingExactly() {
        val original = SpeechCapture()
        VoicePipeline(null).use { pipeline ->
            for (block in 0 until 150) {
                val frame = ShortArray(SpeechCapture.FRAME) {
                    if (block in 25..55) (3000*sin(0.09*it)).toInt().toShort() else 0
                }
                val stop = original.push(frame)
                assertEquals(stop,pipeline.push(frame))
                if (stop) break
            }
            assertTrue(original.heard)
            assertArrayEquals(original.recording(), pipeline.recording())
        }
    }
}
