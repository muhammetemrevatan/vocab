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

internal object MicCue {
    private val opening by lazy { microphoneTone(true) }
    private val closing by lazy { microphoneTone(false) }
    private var current: AudioTrack? = null

    // Runs on the recorder's IO thread. No audio focus or device volume changes.
    @Synchronized
    fun play(start: Boolean): Boolean {
        var track: AudioTrack? = null
        return try {
            val samples = if (start) opening else closing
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
    private var echoFrames = 0

    fun ready() {
        if (listening) return
        listening = true
        if (play(true)) echoFrames = 9
    }

    fun detectFrame(): Boolean {
        if (echoFrames == 0) return true
        echoFrames--
        return false
    }

    fun stopped() {
        if (!listening) return
        listening = false
        play(false)
    }
}
