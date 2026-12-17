package com.muhammetemrevatan.vocab

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.*
import org.junit.Test

class SpeechGateTest {
    private val silence = ShortArray(SpeechCapture.FRAME)
    private val model = File("src/main/assets/silero_vad.onnx").readBytes()

    @Test fun silenceCanSpanManyRecordingLimitsAndKeepTheNextOnset() {
        val capture = SpeechCapture(waitForSpeech = true)
        repeat(10 * SpeechCapture.MAX_FRAMES) { assertFalse(capture.push(silence,false)) }
        assertNull(capture.recording())
        // Model arrives late, but the first syllable must still be kept.
        val onset = ShortArray(320) { if (it == 100) 2000 else 0 }
        repeat(6) { assertFalse(capture.push(onset,false)) }
        repeat(4) { assertFalse(capture.push(onset,true)) }
        repeat(44) { assertFalse(capture.push(silence,false)) }
        assertTrue(capture.push(silence,false))
        val bytes = capture.recording()!!
        assertTrue(bytes.size in 6400..64000)
        assertTrue(ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).getShort((15*320+100)*2) > 1000)
    }

    @Test fun retryOnlyAfterEmptyAutomaticTranscriptionAndNeverOverTypedText() {
        assertTrue(retrySpeech(true,false,"",0))
        assertTrue(retrySpeech(true,false,"",1))
        assertFalse(retrySpeech(true,false,"",2))
        assertFalse(retrySpeech(false,false,"",0))
        assertFalse(retrySpeech(true,true,"",0))
        assertFalse(retrySpeech(true,false,"annoy",0))
    }

    @Test fun gateIgnoresSilenceAndMicChimeEvenWithFiltering() {
        for (filter in listOf(false,true)) {
            val gt = if (filter) Gtcrn.open(File("src/main/assets/gtcrn.onnx").readBytes()) else null
            VoicePipeline(gt,SpeechGate.open(model),true).use { pipe ->
                val cue = microphoneTone(true)
                repeat(100) { block ->
                    val frame = ShortArray(320) { (cue.getOrNull((block*320+it)*3/2) ?: 0).toShort() }
                    assertFalse(pipe.push(frame))
                }
                if (!filter) repeat(800) { assertFalse(pipe.push(silence)) }
                assertNull(pipe.recording())
            }
        }
    }

    @Test fun fallbackWaitsInAutomaticModeButSingleTapStillTimesOut() {
        for (auto in listOf(true,false)) {
            VoicePipeline(null, null, auto).use { pipeline ->
                repeat(SpeechCapture.MAX_FRAMES - 1) { assertFalse(pipeline.push(silence)) }
                assertEquals(!auto, pipeline.push(silence))
                assertNull(pipeline.recording())
            }
        }
    }

    @Test fun speechStillHasABoundedUploadEvenAfterWaiting() {
        val capture = SpeechCapture(waitForSpeech = true)
        repeat(1000) { assertFalse(capture.push(silence,false)) }
        var blocks = 0
        do { blocks++ } while (!capture.push(ShortArray(320) { 500 }, true))
        assertTrue(blocks in 600..750)
        assertTrue(capture.recording()!!.size <= 480000)
    }
}
