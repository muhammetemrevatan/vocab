package com.muhammetemrevatan.vocab

import org.json.JSONObject

internal class WordDetail(val word: Word, val canEdit: Boolean, val intervals: List<Int>) {
    val example = word.sentence.trim().takeIf { it.isNotEmpty() }
    val translation = word.translation.trim().takeIf { example != null && it.isNotEmpty() }
    val imageKey = word.raw.optString("image").takeIf { it.isNotBlank() }

    // Show both directions for a fresh word. Keep only overall progress when
    // imported history has answers but their directions were never recorded.
    val tracks = word.reviewTracks(intervals).ifEmpty {
        listOf(ReviewTrack(Direction.Turkish, JSONObject(), intervals),
            ReviewTrack(Direction.English, JSONObject(), intervals))
    }
    val hasUndirectedHistory = tracks.any { it.direction == null }
}

internal fun Dashboard.wordDetail(id: String): WordDetail? =
    byId[id]?.let { WordDetail(it, canEdit = !locked, intervals = reviewIntervals) }
