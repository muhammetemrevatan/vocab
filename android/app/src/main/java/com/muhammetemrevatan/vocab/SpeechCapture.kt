package com.muhammetemrevatan.vocab

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sqrt

// 16 kHz mono PCM, one 20 ms frame at a time. Used for both manual and automatic dictation.
internal class SpeechCapture(
    private val waitForSpeech: Boolean = false,
    private val stopOnSilence: Boolean = true
) {
    companion object {
        const val FRAME = 320
        const val MAX_FRAMES = 750
        private const val MIN_LISTEN = 80     // 1.6 s before automatic stop, never blocks a manual stop
        private const val END_PAUSE = 45      // 900 ms
        private const val PRE_ROLL = 15       // preserve quiet consonants before the first vowel
        private const val TAIL = 22
        private val cueCoefficients = doubleArrayOf(740.0,1109.0).map { 2 * cos(2 * PI * it / 16000) }
    }

    private val audio = ShortArray(FRAME * MAX_FRAMES)
    private var frames = 0
    private var noise = 24.0
    private var recent = 0
    private var fricatives = 0
    private var first = -1
    private var last = -1
    private var low = 0.0
    val heard get() = first >= 0

    fun push(frame: ShortArray, speech: Boolean? = null): Boolean {
        // Discard idle audio locally. Keep only a short lead-in across boundaries,
        // including the detector's warm-up, without stopping the microphone.
        if (waitForSpeech && !heard && frames >= 150) {
            audio.copyInto(audio, 0, (frames - MIN_LISTEN) * FRAME, frames * FRAME)
            frames = MIN_LISTEN
        }
        require(frame.size == FRAME && frames < MAX_FRAMES)
        val offset = frames * FRAME
        var energy = 0.0
        var changeEnergy = 0.0
        for (i in frame.indices) {
            // One-pole high pass near 80 Hz removes DC and reduces handling rumble.
            low += 0.031 * (frame[i] - low)
            val sample = (frame[i] - low).roundToInt().coerceIn(-32768,32767)
            audio[offset+i] = sample.toShort()
            energy += sample.toDouble() * sample
            if (i > 0) {
                val change = sample.toDouble() - audio[offset+i-1]
                changeEnergy += change * change
            }
        }
        val rms = sqrt(energy / FRAME)
        // Bluetooth and speaker latency vary. Reject actual chime tones, not all early speech.
        val cue = frames < 35 && rms > 20 && cueCoefficients.any { isCue(offset,energy,it) }
        if (cue) audio.fill(0,offset,offset+FRAME)
        if (speech != null) {
            if (speech && !cue) {
                // Cover the model's two-window onset delay as well as soft consonants.
                if (!heard) first = maxOf(0, frames - 6)
                last = frames
            }
        } else {
            detectByEnergy(offset, energy, changeEnergy, rms, cue)
        }
        frames++
        return frames == MAX_FRAMES ||
            (stopOnSilence && heard && frames >= MIN_LISTEN && frames - 1 - last >= END_PAUSE && recent == 0)
    }

    // Fallback for devices unable to load the native model.
    private fun detectByEnergy(offset: Int, energy: Double, changeEnergy: Double, rms: Double, cue: Boolean) {
        // Reject steady low-frequency hum without discarding the harmonics of lower voices.
        val active = !cue && rms >= maxOf(38.0,noise * 1.2)
        val voiced = active && changeEnergy > energy * 0.004 && periodic(offset)
        val hiss = active && !voiced && changeEnergy > energy * 1.2
        if (!cue && !voiced) {
            // A single loud click must not make a subsequent soft word inaudible.
            noise += (minOf(rms,noise * 2 + 20) - noise) * (if (rms < noise) 0.3 else 0.09)
        }

        // Short words like "iş" and "su" can have only 40 ms of voiced sound.
        // Count fricatives only beside a vowel, never as speech on their own.
        recent = ((recent shl 1) or if (voiced) 1 else 0) and 0xfff
        fricatives = ((fricatives shl 1) or if (hiss) 1 else 0) and 0xfff
        val vowel = voiced && (recent and 63).countOneBits() >= 4
        val adjacentVoiced = (recent and (recent shr 1)) != 0
        val shortWord = (voiced || hiss) && adjacentVoiced && fricatives.countOneBits() >= 3
        if (vowel || shortWord) {
            if (!heard) {
                val evidence = if (shortWord) recent or fricatives else recent and 63
                first = frames - (31 - evidence.countLeadingZeroBits())
            }
            last = frames
        }
    }

    // Goertzel power at a microphone cue frequency relative to the complete frame.
    private fun isCue(offset: Int, energy: Double, coefficient: Double): Boolean {
        var a = 0.0
        var b = 0.0
        for (i in offset until offset + FRAME) {
            val next = audio[i] + coefficient * a - b
            b = a
            a = next
        }
        return 2 * (a*a + b*b - coefficient*a*b) > 0.45 * FRAME * energy
    }

    // Look for a repeating waveform at voice pitch, rather than accepting volume alone.
    private fun periodic(offset: Int): Boolean {
        for (lag in 40..200 step 2) {
            var cross = 0.0
            var left = 0.0
            var right = 0.0
            for (i in offset until offset + FRAME - lag step 2) {
                val a = (audio[i] + audio[i+1]).toDouble()
                val b = (audio[i+lag] + audio[i+lag+1]).toDouble()
                cross += a*b
                left += a*a
                right += b*b
            }
            if (cross > 0 && cross*cross > 0.25 * left * right) return true
        }
        return false
    }

    fun recording(): ByteArray? {
        if (!heard || frames < 5) return null
        val from = maxOf(0,first - PRE_ROLL) * FRAME
        val end = minOf(frames,last + 1 + TAIL) * FRAME
        var peak = 1
        for (i in from until end) peak = maxOf(peak,abs(audio[i].toInt()))
        val gain = (12000.0 / peak).coerceIn(1.0,5.0)
        val result = ByteBuffer.allocate((end - from)*2).order(ByteOrder.LITTLE_ENDIAN)
        for (i in from until end) result.putShort((audio[i]*gain).roundToInt().toShort())
        return result.array()
    }
}
