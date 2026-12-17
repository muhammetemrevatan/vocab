package com.muhammetemrevatan.vocab

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import kotlin.math.PI
import kotlin.math.roundToInt
import kotlin.math.sin

internal const val CUE_RATE = 24000

// Match the 130 ms two-note cue in web/src/mic-cue.ts.
internal fun microphoneTone(start: Boolean): ShortArray = ShortArray(CUE_RATE * 130 / 1000) { index ->
    val t = index.toDouble() / CUE_RATE
    val second = t >= 0.055
    val local = if (second) t - 0.055 else t
    val duration = if (second) 0.075 else 0.055
    val hz = if (start == second) 1109 else 740
    val envelope = minOf(1.0, local / 0.005, (duration - local) / 0.025)
    (32767 * 0.105 * envelope * sin(2 * PI * hz * local)).roundToInt().toShort()
}

// Short round tones, with a soft attack and a longer decay. Quieter and lower
// than the microphone cues, which mark the beginning and end of a recording.
internal const val ANSWER_CUE_MS = 190
internal fun answerTone(correct: Boolean): ShortArray {
    val low = if (correct) 523.25 else 349.23
    val high = if (correct) 659.25 else 440.0
    fun note(t: Double, hz: Double, duration: Double): Double {
        if (t <= 0 || t >= duration) return 0.0
        val attack = minOf(t / 0.011, 1.0)
        val decay = (duration - t) / duration
        val phase = 2 * PI * hz * t
        return attack * decay * decay * (sin(phase) + 0.08 * sin(2 * phase))
    }
    return ShortArray(CUE_RATE * ANSWER_CUE_MS / 1000) { i ->
        val t = i.toDouble() / CUE_RATE
        val first = note(t, if (correct) low else high, 0.110)
        val second = note(t - 0.065, if (correct) high else low, 0.125)
        ((first + second) * 1950).roundToInt().toShort()
    }
}

internal class AnswerFeedback {
    private var pending: Boolean? = null
    fun answered(correct: Boolean, enabled: Boolean) { pending = correct.takeIf { enabled } }
    fun take(): Boolean? = pending.also { pending = null }
}

internal object AnswerCue {
    private val positive by lazy { answerTone(true) }
    private val negative by lazy { answerTone(false) }
    fun play(correct: Boolean) = CueOutput.play(if (correct) positive else negative)
}

internal object MicCue {
    private val opening by lazy { microphoneTone(true) }
    private val closing by lazy { microphoneTone(false) }
    fun play(start: Boolean) = CueOutput.play(if (start) opening else closing)
}

private object CueOutput {
    private var current: AudioTrack? = null

    // IO thread only. A new microphone cue takes over if the user moves on early.
    @Synchronized
    fun play(samples: ShortArray): Boolean {
        var track: AudioTrack? = null
        return try {
            current?.release()
            current = null
            val output = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(AudioFormat.Builder().setSampleRate(CUE_RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(samples.size * 2)
                .build()
            track = output
            check(output.write(samples, 0, samples.size) == samples.size)
            output.play()
            current = output
            Handler(Looper.getMainLooper()).postDelayed({
                synchronized(this) {
                    if (current === output) {
                        current = null
                        output.release()
                    }
                }
            }, 400)
            true
        } catch (_: RuntimeException) {
            // Dictation must still work if the audio output is unavailable.
            track?.release()
            false
        }
    }
}

// One pair per recording, including a cancelled or interrupted recording.
internal class MicFeedback(private val play: (Boolean) -> Boolean) {
    private var listening = false

    fun ready() {
        if (listening) return
        listening = true
        play(true)
    }

    fun stopped() {
        if (!listening) return
        listening = false
        play(false)
    }
}
