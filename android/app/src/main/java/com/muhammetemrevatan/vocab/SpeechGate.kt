package com.muhammetemrevatan.vocab

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.LongBuffer

// Silero 16 kHz streaming interface. Each decision uses a fresh 32 ms block,
// the previous 4 ms of audio and recurrent state local to this microphone session.
internal class SpeechGate private constructor(private val session: OrtSession) : AutoCloseable {
    companion object {
        private const val CONTEXT = 64
        private const val BLOCK = 512
        fun open(model: ByteArray): SpeechGate {
            val env = OrtEnvironment.getEnvironment()
            val gate = OrtSession.SessionOptions().use {
                it.setIntraOpNumThreads(1)
                it.setInterOpNumThreads(1)
                SpeechGate(env.createSession(model, it))
            }
            try {
                gate.bind(env)
                return gate
            } catch (t: Throwable) {
                gate.close()
                throw t
            }
        }
    }

    private fun floats(count: Int) = ByteBuffer.allocateDirect(4 * count)
        .order(ByteOrder.nativeOrder()).asFloatBuffer()
    private val input = floats(CONTEXT + BLOCK)
    private val state = floats(256)
    private val tensors = mutableMapOf<String, OnnxTensor>()
    private var used = 0
    private var previous = 0f
    private var active = false
    private var warmup = 7
    private var sustained = 0

    private fun bind(env: OrtEnvironment) {
        tensors["input"] = OnnxTensor.createTensor(env, input, longArrayOf(1, (CONTEXT + BLOCK).toLong()))
        tensors["state"] = OnnxTensor.createTensor(env, state, longArrayOf(2, 1, 128))
        tensors["sr"] = OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(16000)), longArrayOf())
    }

    fun push(samples: ShortArray): Boolean {
        for (sample in samples) {
            input.put(CONTEXT + used++, sample / 32768f)
            if (used < BLOCK) continue
            session.run(tensors).use { output ->
                val probability = (output[0] as OnnxTensor).floatBuffer.get(0)
                // At startup, reject the chime and sudden noise while the recurrent state settles.
                // Keep the pre-roll, so even an immediate answer can start in this window.
                sustained = if (warmup == 0 && probability >= 0.25f) minOf(4, sustained + 1) else 0
                val threshold = if (warmup > 0) 0.85f else 0.50f
                active = if (active) probability >= 0.20f
                    else (previous >= threshold && probability >= threshold) || sustained >= 4
                if (warmup > 0) warmup--
                previous = probability
                state.clear()
                state.put((output[1] as OnnxTensor).floatBuffer)
                state.rewind()
            }
            for (i in 0 until CONTEXT) input.put(i, input.get(BLOCK + i))
            used = 0
        }
        return active
    }

    override fun close() {
        try { tensors.values.forEach { it.close() } } finally { session.close() }
    }
}
