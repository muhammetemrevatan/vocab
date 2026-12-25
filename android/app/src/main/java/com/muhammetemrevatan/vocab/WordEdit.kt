package com.muhammetemrevatan.vocab

import android.graphics.Bitmap
import androidx.compose.runtime.*
import org.json.JSONObject
import java.io.InputStream

enum class LibraryAction { ToggleLearned, Delete }

class WordEditor(word: Word? = null, val mistake: Boolean = false) {
    var saved by mutableStateOf(word)
    var draft by mutableStateOf(word?.let(::WordDraft) ?: WordDraft("","","",""))
    val creating get() = saved == null
    val textChanged get() = saved?.let { WordDraft(it) != draft } ?: true

    fun conflictsWith(data: Dashboard): Boolean {
        val original = saved ?: return data.locked
        if (if (mistake) !data.mayEditMistake(original.id) else data.locked) return true
        val latest = data.words.firstOrNull { it.id == original.id } ?: return true
        return WordDraft(latest) != WordDraft(original)
    }

    fun acceptSavedWord(word: Word) {
        saved = word
        draft = WordDraft(word)
    }

    var proposal by mutableStateOf<WordDraft?>(null)
    var originalPicture by mutableStateOf<Bitmap?>(null)
    var image by mutableStateOf<WordImage?>(null)
    var preview by mutableStateOf<Bitmap?>(null)
    var readingImage by mutableStateOf(false)
    var conflict by mutableStateOf(false)
    var error by mutableStateOf("")
    internal fun usePicture(picture: WordImagePreview) {
        image = picture.image
        preview = picture.bitmap
        error = ""
    }

    val needsHint get() = mistake && draft.sentence.isBlank() && saved?.image != true && image == null
    val canSave get() = draft.valid && !needsHint && !readingImage && !conflict && proposal == null &&
        (textChanged || image != null)
}

data class WordDraft(val en: String, val tr: String, val sentence: String, val translation: String) {
    constructor(word: Word) : this(word.en, word.tr, word.sentence, word.translation)

    fun body() = JSONObject().put("en", en.trim()).put("tr", tr.trim())
        .put("sentence", sentence.trim()).put("sentenceTr", translation.trim())

    val valid get() = en.isNotBlank() && tr.isNotBlank() &&
        en.trim().toByteArray().size <= 100 && tr.trim().toByteArray().size <= 800 &&
        sentence.trim().toByteArray().size <= 800 && translation.trim().toByteArray().size <= 2000

    fun suggestionBody(id: String?) = JSONObject().put("word",en.trim()).apply {
        if (id != null) put("wordId",id)
    }

    fun suggested(response: JSONObject): WordDraft {
        val meanings = response.getJSONArray("meanings")
        return copy(tr = (0 until meanings.length()).joinToString(" / ") { meanings.getString(it) },
            sentence = response.getString("sentence"), translation = response.getString("sentenceTr"))
    }
}

fun canEditAnsweredWord(mode: Mode, result: Boolean?, mistakeGranted: Boolean, locked: Boolean) =
    when (mode) {
        Mode.Phrase -> false
        Mode.Daily -> result == false && mistakeGranted
        else -> result != null && !locked
    }

// Only the server's exception for this particular wrong answer unlocks a card.
fun JSONObject.canEditMistake(id: String): Boolean {
    val progress = optJSONObject("progress") ?: return false
    return id.isNotBlank() && progress.optString("hintEditWordId") == id &&
        progress.has("sequence") && progress.optInt("hintEditSequence",-1) == progress.getInt("sequence") &&
        progress.optString("hintEditDay").isNotBlank() &&
        progress.optString("hintEditDay") == optJSONObject("study")?.optString("day")
}

internal data class WordImagePreview(val image: WordImage, val bitmap: Bitmap)

class WordImage(val bytes: ByteArray, val mime: String) {
    companion object {
        const val LIMIT = 5 * 1024 * 1024
        fun read(stream: InputStream): ByteArray {
            val out = java.io.ByteArrayOutputStream()
            val buf = ByteArray(16384)
            while (true) {
                val n = stream.read(buf)
                if (n < 0) break
                require(out.size() + n <= LIMIT)
                out.write(buf, 0, n)
            }
            return out.toByteArray()
        }
    }
    init { require(bytes.size in 1..LIMIT && mime in setOf("image/jpeg","image/png","image/webp")) }
    fun multipart(boundary: String): ByteArray {
        val extension = mime.substringAfter('/')
        val head = "--$boundary\r\nContent-Disposition: form-data; name=\"image\"; filename=\"word.$extension\"\r\nContent-Type: $mime\r\n\r\n"
        return head.toByteArray() + bytes + "\r\n--$boundary--\r\n".toByteArray()
    }
}
