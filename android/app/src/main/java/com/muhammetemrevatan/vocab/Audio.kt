package com.muhammetemrevatan.vocab

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.NoiseSuppressor
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.*

enum class MicPhase { Idle, Preparing, Listening, AwaitingRelease, Transcribing }

class NoVoice : Exception()
class VoiceClip(val pcm: ByteArray, val speechDetectedLocally: Boolean)
class Mic {
    @Volatile private var done = false
    @Volatile private var cancelled = false
    fun finish() { done = true }
    fun cancel() { cancelled = true; done = true }

    val stopped get() = done

    private fun <T> optionalModel(load: () -> T): T? = try { load() }
        catch (e: Exception) { null }
        catch (e: LinkageError) { null }

    fun capture(mode: NoiseMode, automatic: Boolean, model: (String) -> ByteArray,
                stopOnSilence: Boolean = true, onReady: (Boolean) -> Unit): VoiceClip {
        val gate = optionalModel { SpeechGate.open(model("silero_vad.onnx")) }
        val filter = if (mode == NoiseMode.Gtcrn) optionalModel { Gtcrn.open(model("gtcrn.onnx")) } else null
        val fallback = mode == NoiseMode.Gtcrn && filter == null
        return VoicePipeline(filter, gate, automatic, stopOnSilence).use { pipeline ->
            val pcm = record(pipeline, mode == NoiseMode.Standard || fallback) { onReady(fallback) }
            VoiceClip(pcm, gate != null)
        }
    }

    @SuppressLint("MissingPermission")
    private fun record(capture: VoicePipeline, standard: Boolean, onReady: () -> Unit): ByteArray {
        if (done) throw CancellationException()
        val min = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        check(min > 0)
        val recorder = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,
            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(6400,min))
        val frame = ShortArray(SpeechCapture.FRAME)
        var suppressor: NoiseSuppressor? = null
        var ready = false
        val feedback = MicFeedback(MicCue::play)
        try {
            check(recorder.state == AudioRecord.STATE_INITIALIZED)
            if (done) throw CancellationException()
            // Optional per-session effect. Some devices advertise NS but reject this recording source.
            runCatching {
                if (standard && NoiseSuppressor.isAvailable()) {
                    suppressor = NoiseSuppressor.create(recorder.audioSessionId)
                    suppressor?.let { if (!it.enabled) it.enabled = true }
                }
            }
            recorder.startRecording()
            check(recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING)
            while (!done) {
                var read = 0
                while (read < frame.size && !done) {
                    val n = recorder.read(frame,read,frame.size-read,AudioRecord.READ_BLOCKING)
                    check(n > 0)
                    read += n
                }
                if (read != frame.size || done) break
                if (!ready) {
                    ready = true
                    feedback.ready()
                    onReady()
                }
                if (capture.push(frame)) break
            }
        } finally {
            try { if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) recorder.stop() }
            finally {
                runCatching { suppressor?.release() }
                try { recorder.release() } finally { feedback.stopped() }
            }
        }
        if (cancelled) throw CancellationException()
        return capture.recording() ?: throw NoVoice()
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
