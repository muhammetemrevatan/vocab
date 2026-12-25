package com.muhammetemrevatan.vocab

internal enum class WordFilter(val tr: String, val en: String) {
    Learned("Öğrenildi", "Learned"),
    Hard("Zor kelimeler", "Hard words"),
    Studied("Çalışılanlar", "Studied"),
    Unseen("Çalışılmayanlar", "Not studied"),
    NoImage("Resmi olmayanlar", "No image"),
    NoSentence("Örnek cümlesi olmayanlar", "No example sentence");

    fun matches(word: Word, threshold: Double?) = when (this) {
        Learned -> word.learned
        Hard -> threshold != null && word.asked > 0 && word.difficulty >= threshold
        Studied -> word.asked > 0
        Unseen -> word.asked == 0
        NoImage -> !word.image
        NoSentence -> word.sentence.isBlank()
    }
}

internal fun Set<WordFilter>.toggleFilter(choice: WordFilter): Set<WordFilter> {
    if (choice in this) return this - choice
    val keep = when (choice) {
        WordFilter.Unseen -> this - WordFilter.Studied - WordFilter.Hard
        WordFilter.Studied, WordFilter.Hard -> this - WordFilter.Unseen
        else -> this
    }
    return keep + choice
}

internal fun String.searchKey() = lowercase().replace('ı','i').replace("\u0307","")

internal fun Dashboard.matchingWords(query: String, filters: Set<WordFilter>, source: List<Word> = words): List<Word> {
    val text = query.trim().searchKey()
    if (filters.isEmpty() && text.isEmpty()) return source
    return source.filter { word ->
        filters.all { it.matches(word,hardThreshold) } &&
            (text.isEmpty() || word.matchesSearch(text))
    }
}
