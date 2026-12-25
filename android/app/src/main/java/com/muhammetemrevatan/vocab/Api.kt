package com.muhammetemrevatan.vocab

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.time.LocalDate
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
    private val alias = "vocab_session_v1"
    private fun key(): SecretKey {
        val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keys.getKey(alias,null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance("AES","AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }
    @Synchronized fun clear() = prefs.edit().clear().apply()
    @Synchronized fun save(token: String) {
        prefs.edit().remove("draft").putString("auth",encrypt(token,null)).apply()
    }
    private fun encrypt(token: String, binding: String?): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key())
        if (binding != null) cipher.updateAAD(binding.toByteArray())
        val bytes = cipher.iv + cipher.doFinal(token.toByteArray())
        return Base64.encodeToString(bytes,Base64.NO_WRAP)
    }
    fun read(clearInvalid: Boolean = true): String? = decrypt("auth",null,clearInvalid)
    fun binding() = prefs.getString("auth",null)
    fun draft(): String? = binding()?.let { decrypt("draft",it) }
    @Synchronized fun storeDraft(binding: String,text: String?) {
        if (binding != this.binding()) return
        val value = text?.let { encrypt(it,binding) }
        check(prefs.edit().putString("draft",value).commit())
    }
    private fun decrypt(name: String,binding: String?,clearInvalid: Boolean = true): String? {
        val value = prefs.getString(name,null) ?: return null
        return runCatching {
            val bytes = Base64.decode(value,Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE,key(), GCMParameterSpec(128,bytes,0,12))
            if (binding != null) cipher.updateAAD(binding.toByteArray())
            String(cipher.doFinal(bytes,12,bytes.size-12),Charsets.UTF_8)
        }.getOrElse {
            if (clearInvalid) {
                if (name == "auth") clear() else prefs.edit().remove(name).apply()
            }
            null
        }
    }
}

class HttpFailure(val status: Int) : Exception()
class Api(private val token: String? = null) {
    private fun call(path: String, body: ByteArray? = null,
                     contentType: String = "application/json", method: String = if (body == null) "GET" else "POST"): ByteArray {
        val conn = URL("https://vocab.muhammetemrevatan.com/api/" + path).openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.useCaches = false
            conn.connectTimeout = 12000
            conn.readTimeout = if (path.startsWith("wordbox/sentences/") || path.startsWith("wordbox/grammar/")) 60000 else 30000
            token?.let { conn.setRequestProperty("Authorization", it) }
            conn.requestMethod = method
            if (body != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type",contentType)
                conn.setFixedLengthStreamingMode(body.size)
                conn.outputStream.use { it.write(body) }
            }
            if (conn.responseCode !in 200..299) throw HttpFailure(conn.responseCode)
            return conn.inputStream.use { it.readBytes() }
        } finally { conn.disconnect() }
    }

    private fun json(path: String, input: JSONObject? = null) =
        JSONObject(String(call(path,input?.toString()?.toByteArray()),Charsets.UTF_8))

    companion object {
        internal fun publicAccounts() = AccountRequests(Api()::json)
    }

    fun login(identity: String, password: String): String =
        json("collections/users/auth-with-password",JSONObject().put("identity",identity).put("password",password))
            .getString("token").also { require(it.isNotBlank()) }

    fun profile() = Profile(json("wordbox/account"))
    fun saveAvatar(avatar: Avatar) = Profile(JSONObject(String(
        call("wordbox/account/avatar",avatar.body().toString().toByteArray(),method = "PATCH"),Charsets.UTF_8)))
    fun changePassword(current: String, next: String) {
        val result = json("wordbox/account/password",passwordBody(current,next))
        if (!result.optBoolean("ok")) throw HttpFailure(502)
    }

    fun state() = Dashboard(json("wordbox/state"))
    internal fun reminderStatus() = json("wordbox/reminder-status").let {
        ReminderStatus(LocalDate.parse(it.getString("day")), it.getBoolean("pending"))
    }
    fun next(direction: Direction) = json("wordbox/next",JSONObject().put("direction",direction.key))
    internal fun grammar(action: String, body: JSONObject? = null) = json("wordbox/grammar/$action",body)
    internal fun sentences(action: String, body: JSONObject? = null) = json("wordbox/sentences/$action",body)
    fun phrases() = Dashboard(json("wordbox/phrases/state"))
    fun phraseNext(direction: Direction) = json("wordbox/phrases/next",JSONObject().put("direction",direction.key))
    fun markHint(mode: Mode, card: CardData,context: Boolean = false) {
        if (card.turn.isBlank() || mode !in listOf(Mode.Daily,Mode.Phrase)) return
        val path = if (mode == Mode.Phrase) "phrases/hint" else "hint"
        json("wordbox/$path",card.hintBody(context))
    }
    fun grade(mode: Mode, attempt: Attempt) = json("wordbox/"+mode.route,attempt.body(mode))
    fun extraIds(): Set<String> {
        val ids = json("wordbox/extra/words").getJSONArray("ids")
        return (0 until ids.length()).map { ids.getString(it) }.toSet()
    }
    fun hard() = json("wordbox/hard/words").optJSONArray("words").objects().map(::Word)
    private fun wordPath(id: String): String {
        require(id.matches(Regex("[a-zA-Z0-9_-]+")))
        return "wordbox/words/$id"
    }
    fun saveWord(id: String?, draft: WordDraft): Word {
        require(draft.valid)
        if (id == null) return Word(json("wordbox/words", draft.body()))
        val response = call(wordPath(id), draft.body().toString().toByteArray(), method = "PATCH")
        return Word(JSONObject(String(response, Charsets.UTF_8)))
    }

    fun deleteWord(id: String) {
        val response = call(wordPath(id), method = "DELETE")
        if (!JSONObject(String(response, Charsets.UTF_8)).optBoolean("deleted")) throw HttpFailure(502)
    }

    fun setLearned(word: Word, learned: Boolean): Word {
        val state = json(wordPath(word.id) + "/learned", JSONObject().put("learned", learned))
        if (state.getString("id") != word.id || state.getBoolean("learned") != learned) throw HttpFailure(502)
        return word.withLearningState(state)
    }

    fun suggestWord(id: String?, draft: WordDraft) = draft.suggested(json("wordbox/ai/word",
        draft.suggestionBody(id)))
    fun uploadImage(id: String, image: WordImage): String {
        val boundary = java.util.UUID.randomUUID().toString()
        val response = call(wordPath(id)+"/image",image.multipart(boundary),"multipart/form-data; boundary=$boundary")
        return JSONObject(String(response, Charsets.UTF_8)).getString("image")
    }
    fun image(id: String) = call(wordPath(id)+"/image")
    fun example(word: Word, sequence: Int, draft: ExampleDraft, suggest: Boolean): ExampleDraft {
        val response = json(wordPath(word.id)+"/example", draft.body(word, sequence, suggest))
        return ExampleDraft(response.getString("sentence"), response.getString("sentenceTr"))
    }
    fun context(word: Word) = SentenceSupport.choose(json(wordPath(word.id)+"/context",JSONObject()),word.en)
    fun mnemonic(word: Word, text: String?) =
        json(wordPath(word.id)+"/mnemonic",word.mnemonicBody(text)).getString("mnemonic")
    fun transcribe(card: CardData?, clip: VoiceClip): String {
        val path = "wordbox/transcribe?" + (if (card == null) "mode=sentence&language=en" else "mode=word&language=" + card.language) +
            if (clip.speechDetectedLocally) "&capture=local-vad" else ""
        return JSONObject(String(call(path, clip.pcm, "application/octet-stream"), Charsets.UTF_8)).getString("text")
    }
}
