package com.muhammetemrevatan.vocab

import java.text.Collator
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.Locale

internal enum class WordSort(val tr: String, val en: String) {
    Alphabetical("A–Z", "A–Z"),
    LastStudied("Son çalışılanlar", "Last studied"),
    NextReview("Tekrar tarihi", "Next review"),
    Difficulty("Zorluk", "Difficulty")
}

internal fun List<Word>.libraryOrder(sort: WordSort): List<Word> {
    if (size < 2) return this
    val collator = Collator.getInstance(Locale.ENGLISH).apply { strength = Collator.PRIMARY }
    val names = associate { it.id to collator.getCollationKey(it.en.trim()) }
    val alphabetical = compareBy<Word> { names.getValue(it.id) }.thenBy { it.id }

    fun byDate(comparator: Comparator<LocalDate?>, date: (Word) -> LocalDate?): Comparator<Word> {
        val dates = associate { it.id to date(it) }
        return compareBy(comparator) { word: Word -> dates[word.id] }.then(alphabetical)
    }

    return sortedWith(when (sort) {
        WordSort.Alphabetical -> alphabetical
        WordSort.LastStudied -> byDate(nullsLast(reverseOrder())) { word ->
            dayForSort(word.raw.optString("lastAskedDate"))
        }
        WordSort.NextReview -> byDate(nullsLast(naturalOrder()), Word::libraryReviewDate)
        WordSort.Difficulty -> compareByDescending<Word> { it.difficulty }.then(alphabetical)
    })
}

private fun dayForSort(value: String): LocalDate? {
    if (value.isBlank()) return null
    return try { LocalDate.parse(value) } catch (_: DateTimeParseException) { null }
}

internal fun Word.libraryReviewDate(): LocalDate? {
    if (asked == 0) return null
    val directions = raw.optJSONObject("directionReview")
    return listOfNotNull(
        directions?.optJSONObject("en2tr")?.optString("nextReviewDate")?.let(::dayForSort),
        directions?.optJSONObject("tr2en")?.optString("nextReviewDate")?.let(::dayForSort)
    ).minOrNull() ?: dayForSort(raw.optString("nextReviewDate"))
}

internal data class LibraryScrollAnchor(val wordId: String?, val index: Int, val offset: Int) {
    fun restore(words: List<Word>): Pair<Int, Int> {
        if (index <= 0) return 0 to offset
        val currentIndex = wordId?.let { id -> words.indexOfFirst { it.id == id } } ?: -1
        return if (currentIndex >= 0) (currentIndex + 1) to offset
        else index.coerceIn(0, words.size) to 0
    }
}
