package com.muhammetemrevatan.vocab

enum class NoiseMode { Off, Standard, Gtcrn }

// Limit the microphone input even when a spectral frame is still buffered.
internal class VoicePipeline(private val filter: Gtcrn?) : AutoCloseable {
    private val detector = SpeechCapture()
    private val emit = detector::push
    private var ended = false
    private var frames = 0

    fun push(frame: ShortArray): Boolean {
        check(!ended && frames < SpeechCapture.MAX_FRAMES)
        require(frame.size == SpeechCapture.FRAME)
        frames++
        ended = filter?.push(frame, emit) ?: emit(frame)
        return ended || frames == SpeechCapture.MAX_FRAMES
    }

    fun recording(): ByteArray? {
        if (!ended) filter?.flush(emit)
        ended = true
        return detector.recording()
    }

    override fun close() { filter?.close() }
}
