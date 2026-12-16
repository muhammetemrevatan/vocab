package com.muhammetemrevatan.vocab

import org.json.JSONObject
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest
import java.security.PublicKey
import java.security.Signature
import java.util.Base64

internal const val RELEASE_ID = "com.muhammetemrevatan.vocab"
internal const val MAX_APK = 64L * 1024 * 1024

internal data class Release(
    val code: Long, val name: String, val bytes: Long, val sha256: String,
    val turkish: String, val english: String
) {
    fun checkArchive(id: String, version: Long, versionName: String?, sameSigner: Boolean) {
        require(id == RELEASE_ID && version == code && versionName == name && sameSigner)
    }
}

// Only the locally installed certificate is trusted, never a key from the server.
internal fun verifiedRelease(envelope: String, key: PublicKey, installed: Long): Release? {
    require(envelope.length <= 16384)
    val json = JSONObject(envelope)
    val payload = Base64.getDecoder().decode(json.getString("payload"))
    val signature = Base64.getDecoder().decode(json.getString("signature"))
    require(Signature.getInstance("SHA256withRSA").run {
        initVerify(key)
        update(payload)
        verify(signature)
    })
    val data = JSONObject(payload.toString(Charsets.UTF_8))
    require(data.getString("app") == RELEASE_ID && data.getInt("schema") == 1)
    val code = data.getLong("code")
    require(code in 1L..2100000000L)
    if (code <= installed) return null
    val result = Release(code, data.getString("version"), data.getLong("bytes"),
        data.getString("sha256"), data.getString("tr"), data.getString("en"))
    require(result.name.matches(Regex("""\d{1,5}\.\d{1,5}\.\d{1,5}""")))
    require(result.bytes in 1..MAX_APK && result.sha256.matches(Regex("[a-f0-9]{64}")))
    require(result.english.length in 1..500 && result.turkish.length in 1..500)
    return result
}

internal fun copyAndVerify(input: InputStream, out: OutputStream, release: Release, progress: (Int) -> Unit) {
    val digest = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(64 * 1024)
    var total = 0L
    while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        total += read
        require(total <= release.bytes)
        digest.update(buffer, 0, read)
        out.write(buffer, 0, read)
        progress((total * 100 / release.bytes).toInt())
    }
    require(total == release.bytes && digest.digest().hex() == release.sha256)
}

internal fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
