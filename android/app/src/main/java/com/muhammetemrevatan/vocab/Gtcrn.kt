package com.muhammetemrevatan.vocab

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

// One streaming state per utterance. 16 kHz, sqrt periodic Hann, 50% overlap.
// The model consumes one complex spectrum every 16 ms. The microphone supplies 20 ms blocks.
internal class Gtcrn private constructor(private val session: OrtSession) : AutoCloseable {
    companion object {
        private const val N = 512
        private const val HOP = N / 2
        private val window = DoubleArray(N) { sin(PI * it / N) }
        private val cosine = DoubleArray(HOP) { cos(2 * PI * it / N) }
        private val sine = DoubleArray(HOP) { sin(2 * PI * it / N) }

        fun open(bytes: ByteArray): Gtcrn {
            val env = OrtEnvironment.getEnvironment()
            val session = OrtSession.SessionOptions().use { options ->
                options.setIntraOpNumThreads(1)
                options.setInterOpNumThreads(1)
                env.createSession(bytes,options)
            }
            val stream = Gtcrn(session)
            try {
                stream.bind(env)
                return stream
            } catch (e: Throwable) {
                stream.close()
                throw e
            }
        }
    }

    // Direct buffers and alternating state banks avoid allocating a new cache every hop.
    private val tensors = mutableListOf<OnnxTensor>()
    private val inputs = Array(2) { mutableMapOf<String,OnnxTensor>() }
    private val outputs = Array(2) { mutableMapOf<String,OnnxTensor>() }
    private var bank = 0
    private fun bind(env: OrtEnvironment) {
        fun tensor(vararg shape: Long): OnnxTensor {
            val size = shape.reduce(Long::times).toInt()
            val data = ByteBuffer.allocateDirect(size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
            return OnnxTensor.createTensor(env,data,shape).also { tensors.add(it) }
        }
        fun cache(name: String, vararg shape: Long) {
            for (i in 0..1) {
                val value = tensor(*shape)
                inputs[i][name] = value
                outputs[1-i][name + "_out"] = value
            }
        }
        val mix = tensor(1,257,1,2)
        val enhanced = tensor(1,257,1,2)
        for (i in 0..1) {
            inputs[i]["mix"] = mix
            outputs[i]["enh"] = enhanced
        }
        cache("conv_cache",2,1,16,16,33)
        cache("tra_cache",2,3,1,1,16)
        cache("inter_cache",2,1,33,16)
    }

    private val real = DoubleArray(N)
    private val imaginary = DoubleArray(N)
    private val history = DoubleArray(N)
    private val overlap = DoubleArray(HOP)
    private var buffered = 0
    private var primed = false
    private val frame = ShortArray(SpeechCapture.FRAME)
    private var used = 0
    private var pending = 0

    // Returns true when the downstream endpoint detector asks us to stop.
    fun push(samples: ShortArray, emit: (ShortArray) -> Boolean): Boolean {
        pending += samples.size
        for (sample in samples) {
            history[HOP + buffered++] = sample / 32768.0
            if (buffered == HOP && process(emit)) return true
        }
        return false
    }

    fun flush(emit: (ShortArray) -> Boolean) {
        while (pending > 0) {
            history.fill(0.0,HOP + buffered)
            if (process(emit)) break
        }
    }

    private fun process(emit: (ShortArray) -> Boolean): Boolean {
        buffered = 0
        for (i in 0 until N) real[i] = history[i] * window[i]
        history.copyInto(history,0,HOP,N)
        imaginary.fill(0.0)
        fft(false)
        val mix = inputs[bank].getValue("mix").bufferRef.get() as java.nio.FloatBuffer
        for (i in 0..HOP) {
            mix.put(2*i,real[i].toFloat())
            mix.put(2*i+1,imaginary[i].toFloat())
        }
        val enhanced = outputs[bank].getValue("enh").bufferRef.get() as java.nio.FloatBuffer
        session.run(inputs[bank],outputs[bank]).use { }
        bank = 1 - bank
        for (i in 0..HOP) {
            real[i] = enhanced.get(2*i).toDouble()
            imaginary[i] = enhanced.get(2*i+1).toDouble()
            if (i in 1 until HOP) {
                real[N-i] = real[i]
                imaginary[N-i] = -imaginary[i]
            }
        }
        fft(true)
        for (i in 0 until HOP) {
            if (primed && pending > 0) {
                val sample = (overlap[i] + real[i]*window[i]) * (32768.0 / N)
                frame[used++] = sample.roundToInt().coerceIn(-32768,32767).toShort()
                pending--
                if (used == frame.size) {
                    used = 0
                    if (emit(frame)) return true
                }
            }
            overlap[i] = real[i+HOP] * window[i+HOP]
        }
        primed = true
        return false
    }

    // In-place radix-2 transform. Inverse scaling is folded into overlap-add.
    private fun fft(inverse: Boolean) {
        for (i in 0 until N) {
            val j = Integer.reverse(i) ushr (N.countLeadingZeroBits() + 1)
            if (i < j) {
                val r = real[i]
                val im = imaginary[i]
                real[i] = real[j]
                imaginary[i] = imaginary[j]
                real[j] = r
                imaginary[j] = im
            }
        }
        var span = 2
        while (span <= N) {
            val half = span / 2
            for (k in 0 until half) {
                val index = k * (N / span)
                val c = cosine[index]
                val s = if (inverse) sine[index] else -sine[index]
                for (i in k until N step span) {
                    val j = i + half
                    val r = real[j]*c - imaginary[j]*s
                    val im = real[j]*s + imaginary[j]*c
                    real[j] = real[i] - r
                    imaginary[j] = imaginary[i] - im
                    real[i] += r
                    imaginary[i] += im
                }
            }
            span *= 2
        }
    }

    override fun close() {
        try { tensors.forEach { it.close() } } finally { session.close() }
    }
}
