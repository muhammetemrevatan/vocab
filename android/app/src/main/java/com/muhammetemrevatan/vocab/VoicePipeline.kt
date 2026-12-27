package com.muhammetemrevatan.vocab

enum class NoiseMode { Off, Standard, Gtcrn }

internal class VoicePipeline(
    private val filter: Gtcrn?,
    private val gate: SpeechGate? = null,
    private val waitForSpeech: Boolean = false,
    stopOnSilence: Boolean = true
) : AutoCloseable {
    private val detector = SpeechCapture(waitForSpeech, stopOnSilence)
    // GTCRN can delay output by a few frames. Classify the original microphone
    // signal, then pair each decision with the corresponding filtered frame.
    private val decisions = ArrayDeque<Boolean>()
    private val emit: (ShortArray) -> Boolean = {
        detector.push(it, if (gate != null) decisions.removeFirst() else null)
    }
    private var ended = false
    private var frames = 0

    fun push(frame: ShortArray): Boolean {
        check(!ended)
        require(frame.size == SpeechCapture.FRAME)
        if (gate != null) decisions.addLast(gate.push(frame))
        ended = filter?.push(frame, emit) ?: emit(frame)
        return ended || (!waitForSpeech && ++frames == SpeechCapture.MAX_FRAMES)
    }

    fun recording(): ByteArray? {
        if (!ended) filter?.flush(emit)
        ended = true
        return detector.recording()
    }

    override fun close() {
        try { filter?.close() } finally { gate?.close() }
    }
}
