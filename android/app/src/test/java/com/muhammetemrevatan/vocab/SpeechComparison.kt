package com.muhammetemrevatan.vocab

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Test

// Optional local evaluation. No recordings or user data are bundled with tests.
class SpeechComparison {
    @Test fun compare() {
        val path = System.getenv("VOCAB_SPEECH_PAIRS")
        org.junit.Assume.assumeTrue("Local speech fixtures required", !path.isNullOrBlank())
        val root = File(requireNotNull(path))
        val model = File("src/main/assets/silero_vad.onnx").readBytes()
        root.resolve("capture.tsv").bufferedWriter().use { log ->
            root.resolve("index.tsv").forEachLine { line ->
                val key = line.substringBefore('\t')
                require(key.matches(Regex("[0-9]{4}")))
                val data = root.resolve("$key.pcm").readBytes()
                val frame = ShortArray(SpeechCapture.FRAME)
                for (mode in listOf("old", "gate")) {
                    val samples = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                    val start = System.nanoTime()
                    val result = VoicePipeline(null, if (mode == "gate") SpeechGate.open(model) else null, mode == "gate").use { pipeline ->
                        while (samples.hasRemaining()) {
                            samples.get(frame)
                            if (pipeline.push(frame)) break
                        }
                        pipeline.recording()
                    }
                    val elapsed = System.nanoTime() - start
                    root.resolve("$key-$mode.pcm").writeBytes(result ?: byteArrayOf())
                    log.appendLine("$line\t$mode\t${samples.position()}\t${result?.size ?: 0}\t$elapsed")
                    log.flush()
                }
            }
        }
    }
}
