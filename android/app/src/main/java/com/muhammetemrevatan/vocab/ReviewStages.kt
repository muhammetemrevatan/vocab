package com.muhammetemrevatan.vocab

import org.json.JSONObject

// reviewStage is a one-based index. The server can shorten the actual wait,
// so always show the supplied date independently of the stage.
internal class ReviewTrack(val direction: Direction?, data: JSONObject, val intervals: List<Int>) {
    val started = data.optInt("asked") > 0
    val stage = data.optInt("reviewStage").coerceIn(0, intervals.size)
    val currentDays = intervals.getOrNull(stage - 1)
    val nextDate = data.optString("nextReviewDate", "").let { value ->
        val parts = value.split("-")
        if (parts.size == 3) parts.asReversed().joinToString(".") else value.ifBlank { "—" }
    }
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
