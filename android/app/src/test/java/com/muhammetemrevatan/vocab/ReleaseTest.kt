package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Signature
import java.util.Base64

class ReleaseTest {
    companion object {
        private val generator = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }
        private val signer = generator.generateKeyPair()
    }
    private val bytes = "test-package".toByteArray()
    private val hash = MessageDigest.getInstance("SHA-256").digest(bytes).hex()
    private fun metadata() = JSONObject().put("app", RELEASE_ID).put("schema", 1).put("code", 4)
        .put("version", "0.4.0").put("bytes", bytes.size).put("sha256", hash)
        .put("tr", "Test").put("en", "Test")
    private fun signed(data: JSONObject = metadata()): String {
        val raw = data.toString().toByteArray()
        val sig = Signature.getInstance("SHA256withRSA").run {
            initSign(signer.private); update(raw); sign()
        }
        return JSONObject().put("payload", Base64.getEncoder().encodeToString(raw))
            .put("signature", Base64.getEncoder().encodeToString(sig)).toString()
    }
    private fun parse(json: String, code: Long = 3) = verifiedRelease(json, signer.public, code)
    @Test fun publishedEnvelopeAndPackageVerifyWithOriginalCertificate() {
        val root = java.io.File("../../android-release")
        val text = root.resolve("latest.json").readText()
        val certBytes = Base64.getDecoder().decode(JSONObject(text).getString("certificate"))
        assertEquals("9a438c201636f1b0b55c006ef85f7e85d18d30b9d37b1c9383a63d2df077e007",
            MessageDigest.getInstance("SHA-256").digest(certBytes).hex())
        val key = java.security.cert.CertificateFactory.getInstance("X.509")
            .generateCertificate(certBytes.inputStream()).publicKey
        val item = verifiedRelease(text, key, 2)!!
        assertNull(verifiedRelease(text, key, item.code))
        root.resolve("Vocab.apk").inputStream().use { stream ->
            copyAndVerify(stream, ByteArrayOutputStream(), item) {}
        }
    }
    @Test fun onlyNewerVersions() {
        val doc = signed()
        assertEquals("0.4.0", parse(doc)!!.name)
        assertNull(parse(doc, 4))
        assertNull(parse(doc, 5))
    }
    @Test fun forgedOrCorruptManifest() {
        val doc = signed()
        val wrong = generator.generateKeyPair().public
        assertThrows(IllegalArgumentException::class.java) { verifiedRelease(doc, wrong, 3) }
        val tampered = JSONObject(doc).put("payload", Base64.getEncoder().encodeToString("{}".toByteArray()))
        assertThrows(IllegalArgumentException::class.java) { parse(tampered.toString()) }
        assertThrows(IllegalArgumentException::class.java) { parse("x".repeat(16385)) }
    }
    @Test fun invalidMetadata() {
        for ((key, value) in listOf("schema" to 0, "app" to "other", "bytes" to 0, "bytes" to MAX_APK+1,
            "sha256" to "bad", "version" to "../1", "tr" to "")) {
            assertThrows(IllegalArgumentException::class.java) { parse(signed(metadata().put(key, value))) }
        }
    }
    @Test fun validatesApkDuringCopy() {
        val release = parse(signed())!!
        val out = ByteArrayOutputStream()
        var done = 0
        copyAndVerify(bytes.inputStream(), out, release) { done = it }
        assertEquals(100, done)
        assertArrayEquals(bytes, out.toByteArray())
        for (bad in listOf(bytes + 0.toByte(), bytes.copyOf(3), bytes.reversedArray())) {
            assertThrows(IllegalArgumentException::class.java) {
                copyAndVerify(bad.inputStream(), ByteArrayOutputStream(), release) {}
            }
        }
    }
    @Test fun checksPackageNameVersionAndSigner() {
        val release = parse(signed())!!
        release.checkArchive(RELEASE_ID, 4, "0.4.0", true)
        assertThrows(IllegalArgumentException::class.java) { release.checkArchive("other", 4, "0.4.0", true) }
        assertThrows(IllegalArgumentException::class.java) { release.checkArchive(RELEASE_ID, 3, "0.4.0", true) }
        assertThrows(IllegalArgumentException::class.java) { release.checkArchive(RELEASE_ID, 4, "0.5.0", true) }
        assertThrows(IllegalArgumentException::class.java) { release.checkArchive(RELEASE_ID, 4, "0.4.0", false) }
    }
}
