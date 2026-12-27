package com.muhammetemrevatan.vocab

import org.json.JSONObject

class HistoryWord(row: JSONObject) {
    val id = row.optString("id","")
    val en = row.optString("en","")
    val tr = row.optString("tr","")
    val learned = row.optBoolean("learned")

    // A later word with the same spelling is a different record.
    fun live(library: Map<String,Word>): Word? = if (id.isBlank()) null else library[id]
}

internal data class DirectionSummary(
    val direction: Direction,
    val answers: AnswerRate,
    val incorrect: Int,
    val recall: AnswerRate,
    val supported: Int
) {
    val recallWrong get() = (recall.total - recall.correct - supported).coerceAtLeast(0)
}

internal fun directionSummary(words: List<Word>, direction: Direction): DirectionSummary {
    var asked = 0
    var correct = 0
    var incorrect = 0
    var recalled = 0
    var unassisted = 0
    var supported = 0
    for (word in words) {
        val track = word.raw.optJSONObject("directionReview")?.optJSONObject(direction.key) ?: continue
        asked += track.optInt("asked")
        correct += track.optInt("correct")
        incorrect += track.optInt("incorrect")
        recalled += track.optInt("recallAsked")
        unassisted += track.optInt("recallCorrect")
        supported += track.optInt("recallSupported")
    }
    return DirectionSummary(direction,AnswerRate(correct,asked),incorrect,AnswerRate(unassisted,recalled),supported)
}

// The history list stays newest first. The chart reads left to right in time order.
internal fun Dashboard.chartDays() = days.asSequence().filter { it.total > 0 }.take(7).toList().asReversed()
