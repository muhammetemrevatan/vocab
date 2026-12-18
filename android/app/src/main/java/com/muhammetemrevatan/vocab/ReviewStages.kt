package com.muhammetemrevatan.vocab

import org.json.JSONObject

// reviewStage is a one-based index. The server can shorten the actual wait,
// so always show the supplied date independently of the stage.
internal class ReviewTrack(val direction: Direction?, data: JSONObject, val intervals: List<Int>) {
    val overall = AnswerRate(data.optInt("correct"),data.optInt("asked"))
    val recall = AnswerRate(data.optInt("recallCorrect"),data.optInt("recallAsked"))
    val started = overall.total > 0
    val stage = data.optInt("reviewStage").coerceIn(0, intervals.size)
    val currentDays = intervals.getOrNull(stage - 1)
    val nextDate = wordDate(data.optString("nextReviewDate",""))
}

internal fun wordDate(value: String): String {
    val parts = value.split("-")
    return if (parts.size == 3) parts.asReversed().joinToString(".") else value.ifBlank { "—" }
}

internal data class AnswerRate(val correct: Int, val total: Int) {
    val percent get() = if (total > 0) ((correct * 100L + total / 2) / total).toString() + "%" else "—"
    val display get() = if (total > 0) "$percent  ($correct/$total)" else percent
}

internal fun Word.reviewTracks(intervals: List<Int>): List<ReviewTrack> {
    val directions = raw.optJSONObject("directionReview")
    if (directions != null) {
        return listOf(Direction.Turkish, Direction.English).map { direction ->
            ReviewTrack(direction, directions.optJSONObject(direction.key) ?: JSONObject(), intervals)
        }
    }
    return if (asked > 0) listOf(ReviewTrack(null,raw,intervals)) else emptyList()
}
