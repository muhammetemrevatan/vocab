package com.muhammetemrevatan.vocab

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.*

class NoVoice : Exception()
class Mic {
    @Volatile private var done = false
    @Volatile private var cancelled = false
    fun finish() { done = true }
    fun cancel() { cancelled = true; done = true }

    @SuppressLint("MissingPermission")
    fun capture(onReady: () -> Unit): ByteArray {
        val min = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        check(min > 0)
        val recorder = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,
            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(6400,min))
        val output = ByteBuffer.allocate(16000*2*15).order(ByteOrder.LITTLE_ENDIAN)
        val frame = ShortArray(320)
        val detector = SilenceDetector()
        val feedback = MicFeedback(MicCue::play)
        try {
            check(recorder.state == AudioRecord.STATE_INITIALIZED)
            if (done) throw CancellationException()
            recorder.startRecording()
            check(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            while (!done && output.remaining() >= 640) {
                var read = 0
                while (read < frame.size && !done) {
                    val n = recorder.read(frame,read,frame.size-read,AudioRecord.READ_BLOCKING)
                    check(n > 0)
                    read += n
                }
                if (read != frame.size || done) break
                if (output.position() == 0) {
                    feedback.ready()
                    onReady()
                }
                // Keep early syllables. Only gate detection while the cue may echo.
                for (sample in frame) output.putShort(sample)
                if (feedback.detectFrame() && detector.push(frame)) break
            }
        } finally {
            try { if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) recorder.stop() }
            finally {
                try { recorder.release() } finally { feedback.stopped() }
            }
        }
        if (cancelled) throw CancellationException()
        if (!detector.heard || output.position() < 3200) throw NoVoice()
        return output.array().copyOf(output.position())
    }
}

class Pronunciation(context: Context) {
    private val ready = CompletableDeferred<Boolean>()
    private val tts = TextToSpeech(context.applicationContext) { ready.complete(it == TextToSpeech.SUCCESS) }
    private var pending: CompletableDeferred<Unit>? = null
    fun stop() {
        pending?.cancel()
        pending = null
        tts.stop()
    }
    fun close() { stop(); tts.shutdown() }
    suspend fun say(word: String) {
        stop()
        if (withTimeoutOrNull(1800) { ready.await() } != true || tts.setLanguage(Locale.US) < 0) return
        val id = UUID.randomUUID().toString()
        val end = CompletableDeferred<Unit>()
        pending = end
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onError(utteranceId: String?) = onDone(utteranceId)
            override fun onDone(utteranceId: String?) { if (utteranceId == id) end.complete(Unit) }
        })
        try {
            if (tts.speak(word,TextToSpeech.QUEUE_FLUSH,null,id) == TextToSpeech.SUCCESS)
                withTimeoutOrNull(5000) { end.await() }
        } finally { if (pending === end) stop() }
    }
}
