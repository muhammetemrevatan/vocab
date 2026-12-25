package com.muhammetemrevatan.vocab

import androidx.compose.runtime.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

enum class Mode(val route: String) { Daily("answer"), Extra("extra/answer"), Hard("hard/answer"), Phrase("phrases/answer") }
enum class Voice { Off, Auto }

// Cap back-to-back empty transcriptions if persistent background sounds pass the local gate.
internal fun retrySpeech(automatic: Boolean, stopped: Boolean, answer: String, retries: Int) =
    automatic && !stopped && answer.isBlank() && retries < 2
enum class Direction(val key: String) { Mixed("mixed"), Turkish("en2tr"), English("tr2en") }

fun JSONArray?.objects() = if (this == null) emptyList() else List(length()) { getJSONObject(it) }

class Word(val raw: JSONObject) {
    val id = raw.getString("id")
    val en = raw.getString("en")
    val tr = raw.getString("tr")
    // Construct alongside the parsed record, off the UI thread for loaded libraries.
    private val searchEn = en.searchKey()
    private val searchTr = tr.searchKey()
    internal fun matchesSearch(key: String) = key in searchEn || key in searchTr
    val asked = raw.optInt("asked")
    val correct = raw.optInt("correct")
    val learned = raw.optBoolean("learned")
    val hints = raw.optInt("hintUsed")
    val difficulty = raw.optDouble("difficulty",1.0)
    val lastAsked get() = wordDate(raw.optString("lastAskedDate",""))
    val sentence = raw.optString("sentence")
    val translation = raw.optString("sentenceTr")
    val image = raw.optString("image").isNotBlank()
    val mnemonic = raw.optString("mnemonic")

    // The learned endpoint returns WordState without the image from WordView.
    fun withLearningState(state: JSONObject): Word {
        if (image) state.put("image",raw.getString("image"))
        return Word(state)
    }
}

class Day(row: JSONObject) {
    val date = row.optString("date")
    val correct = row.optInt("correct")
    val wrong = row.optInt("incorrect")
    val total = correct + wrong
    val hints = row.optInt("hints")
    val oldReviews = row.optInt("oldReviews")
    val newWords = row.optJSONArray("newWords").objects().map(::HistoryWord)
    val introduced = newWords.size
    val learnedNew = newWords.count { it.learned }
    private val oldIds = buildSet {
        row.optJSONArray("oldIds")?.let { ids ->
            for (i in 0 until ids.length()) add(ids.getString(i))
        }
    }
    val oldCount = oldIds.size
    val distinct = (oldIds + newWords.map { it.id }.filter { it.isNotBlank() }).size
    val percent = if (total == 0) 0 else (correct * 100 + total / 2) / total
}

class Dashboard(data: JSONObject) {
    private val study = data.getJSONObject("study")
    private val progress = data.getJSONObject("progress")
    val date = study.getString("day")
    // The backend applies the calendar window and the partial credit for supported recalls.
    val learningPercent = study.optDouble("rate").takeIf { it.isFinite() && study.optInt("total") > 0 }
        ?.let { Math.round(it.coerceIn(0.0,1.0) * 100).toInt() }
    val hardThreshold = data.optJSONObject("rules")?.optDouble("hardThreshold")?.takeIf { it.isFinite() && it > 0 }
    val reviewIntervals = data.optJSONObject("rules")?.optJSONArray("reviewIntervals")?.let { days ->
        List(days.length()) { days.optInt(it) }.takeIf { list -> list.all { it > 0 } }
    }.orEmpty()
    val sequence = progress.getInt("sequence")
    var words by mutableStateOf(data.optJSONArray("words").objects().map(::Word))
        private set
    private val mistakeId = progress.optString("hintEditWordId").takeIf { data.canEditMistake(it) }
    fun mayEditMistake(id: String) = id == mistakeId
    fun replaceWord(word: Word) {
        val index = words.indexOfFirst { it.id == word.id }
        words = if (index < 0) listOf(word) + words else words.toMutableList().apply { set(index,word) }
    }
    fun removeWord(id: String) {
        words = words.filterNot { it.id == id }
    }
    val days = data.optJSONArray("dailyStats").objects().map(::Day).sortedByDescending { it.date }
    val totalAnswers = days.sumOf { it.total.toLong() }
    val today = days.find { it.date == date } ?: Day(JSONObject().put("date",date))
    val speech = data.optBoolean("speechEnabled")
    val locked = data.optBoolean("wordEditingLocked",true)
    val studied by derivedStateOf { words.count { it.asked > 0 } }
    val learned by derivedStateOf { words.count { it.learned } }
    internal val byId by derivedStateOf { words.associateBy { it.id } }
    private val practice = data.optJSONObject("practice")
    val daily = DailyProgress.from(data)
    val tomorrow = data.optJSONObject("tomorrow")?.let { Forecast(it.getInt("reviewCount"),it.getInt("newLimit")) }
    val remaining = daily.remaining
    val supportsReview = practice != null
    fun canStart(mode: Mode) = when (mode) {
        Mode.Daily, Mode.Phrase -> true
        Mode.Extra -> practice?.optBoolean("canStartExtra") == true
        Mode.Hard -> practice?.optBoolean("canStartHard") == true
    }
    val turn = progress.optString("turn")
    internal val hasActiveCard = progress.optString("activeDay") == date && progress.optString("activeWordId").isNotBlank()
    fun revealed(id: String) = progress.optString("hintEditWordId") == id
    fun matchesTurn(id: String, expected: String) = expected.isNotBlank() && turn == expected &&
        progress.optString("activeWordId") == id && progress.optString("activeDay") == date
    fun assisted(card: CardData): Boolean {
        val key = "|${card.word.id}/${card.direction.key}|"
        return progress.optString("hintsDay") == date &&
            (progress.optString("hinted").contains(key) || progress.optString("supported").contains(key))
    }
    fun active(card: CardData) = (card.turn.isBlank() || turn == card.turn) && progress.optString("activeWordId") == card.word.id &&
        progress.optString("activeDirection") == card.direction.key &&
        date == card.day && sequence == card.sequence && progress.optString("activeDay") == date
}

data class CardData(val word: Word, val direction: Direction, val day: String, val sequence: Int,
                    val contextEligible: Boolean = false, val canEditExample: Boolean = false,
                    val turn: String = "") {
    fun hintBody(context: Boolean) = JSONObject().put("wordId",word.id).put("direction",direction.key)
        .put("turn",turn).put("context",context)
    val englishAnswer get() = direction == Direction.English
    val supportsContext get() = contextEligible && direction == Direction.Turkish
    fun visibleSentence(hint: Boolean, answered: Boolean, support: SentenceSupport?): String = when {
        support != null -> support.sentence
        answered -> word.sentence
        hint -> example
        else -> ""
    }
    val prompt get() = if (englishAnswer) word.tr else word.en
    val answer get() = if (englishAnswer) word.en else word.tr
    val language get() = if (englishAnswer) "en" else "tr"
    val example get() = if (englishAnswer) Regex(Regex.escape(word.en), RegexOption.IGNORE_CASE)
        .replace(word.sentence, "____") else word.sentence
}

data class ExampleDraft(val en: String, val tr: String) {
    fun json() = JSONObject().put("sentence", en).put("sentenceTr", tr)
    fun body(word: Word, sequence: Int, suggest: Boolean) = JSONObject()
        .put("sequence", sequence).put("suggest", suggest)
        .put("original", ExampleDraft(word.sentence, word.translation).json())
        .put("example", json())
    fun applyTo(word: Word) = Word(JSONObject(word.raw.toString()).put("sentence", en).put("sentenceTr", tr))
}

data class Attempt(val card: CardData, val text: String, val hint: Boolean, val automatic: Boolean,
                   val checkSpelling: Boolean = !automatic,
                   val id: String = UUID.randomUUID().toString(),
                   val support: SentenceSupport? = null) {
    fun body(mode: Mode) = JSONObject().apply {
        put("requestId", id)
        put("wordId", card.word.id)
        put("direction", card.direction.key)
        put("given", text)
        put("hint", hint)
        if (card.turn.isNotBlank() && (mode == Mode.Daily || mode == Mode.Phrase)) put("turn",card.turn)
        if (mode == Mode.Phrase) {
            if (automatic) put("onlyIfCorrect",true)
            return@apply
        }
        val context = support?.takeIf { mode == Mode.Daily && card.supportsContext }
        put("context", context != null)
        put("contextIndex", context?.index ?: 0)
        if (mode == Mode.Daily && automatic) put("onlyIfCorrect", true)
        if (!automatic && checkSpelling) put("checkSpelling", true)
    }

    fun reviewReason(result: JSONObject): ReviewReason? = when {
        result.optBoolean("spellingWarning") -> ReviewReason.Spelling
        result.optBoolean("needsConfirmation") || (automatic && !result.getBoolean("correct")) -> ReviewReason.Speech
        else -> null
    }
}

enum class ReviewReason { Speech, Spelling }
