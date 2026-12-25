package com.muhammetemrevatan.vocab

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class WordSortTest {
    private fun word(id: String, name: String, meaning: String = "oda", asked: Int = 1,
                     last: String = "", review: String = "", score: Double = 1.0): Word =
        Word(JSONObject().put("id", id).put("en", name).put("tr", meaning).put("asked", asked)
            .put("lastAskedDate", last).put("nextReviewDate", review).put("difficulty", score))

    private fun List<Word>.sortedIds(sort: WordSort) = libraryOrder(sort).map { it.id }

    @Test fun alphabeticOrderUsesEnglishNamesAndStableTies() {
        val items = listOf(word("z", "Zebra"), word("b2", "bank"), word("a", "apple"),
            word("b1", "Bank"), word("c", "café"))
        assertEquals(listOf("a", "b1", "b2", "c", "z"), items.sortedIds(WordSort.Alphabetical))
        assertEquals(listOf("z", "b2", "a", "b1", "c"), items.map { it.id })
    }

    @Test fun lastStudiedUsesNewestValidDatesFirstAndNamesForTies() {
        val items = listOf(word("new", "Apple", asked = 0), word("wrong", "Box", last = "yesterday"),
            word("a", "Room", last = "2026-12-27"), word("b", "Door", last = "2026-12-27"),
            word("old", "Chair", last = "2026-12-26"))
        assertEquals(listOf("b", "a", "old", "new", "wrong"), items.sortedIds(WordSort.LastStudied))
    }

    @Test fun nextReviewUsesEarliestDirectionAndPlacesUnstudiedAndMissingDatesLast() {
        val mixed = word("mixed", "Door", review = "2027-01-09").let {
            Word(it.raw.put("directionReview", JSONObject("""{
                "en2tr":{"nextReviewDate":"2027-01-09"},"tr2en":{"nextReviewDate":"2026-12-29"}
            }""")))
        }
        val items = listOf(word("invalid", "Oak", review = "2026-02-30"),
            word("new", "Apple", asked = 0, review = "2026-12-01"), mixed,
            word("later", "Book", review = "2027-01-01"),
            word("old", "Room", review = "2026-12-27"))
        assertEquals(listOf("old", "mixed", "later", "new", "invalid"), items.sortedIds(WordSort.NextReview))
    }

    @Test fun searchAndMultipleFiltersKeepTheRequestedDifficultyOrder() {
        val rows = listOf(word("easy", "Armchair", score = 1.0),
            word("higher", "Desk", meaning = "Oda masası", score = 4.7),
            word("tied", "Bookcase", score = 4.7), word("new", "Shelf", asked = 0, score = 5.0),
            word("irrelevant", "Bridge", meaning = "köprü", score = 4.9))
        val data = Dashboard(JSONObject("""{
            "study":{"day":"2026-12-27","introduced":0,"newLimit":5},
            "progress":{"sequence":0},"rules":{"hardThreshold":2.3}
        }""").put("words", JSONArray(rows.map { it.raw })))
        val ordered = data.words.libraryOrder(WordSort.Difficulty)
        val selected = data.matchingWords("  ODA ", setOf(WordFilter.Hard, WordFilter.NoImage), ordered)
        assertEquals(listOf("tied", "higher"), selected.map { it.id })
        assertSame(ordered, data.matchingWords("", emptySet(), ordered))
    }

    @Test fun returnKeepsVisibleWordAndOffsetEvenWhenAnEditMovesIt() {
        val anchor = LibraryScrollAnchor("a", 2, 19)
        val original = listOf(word("b", "Box"), word("a", "Door"), word("c", "Room"))
        assertEquals(2 to 19, anchor.restore(original))
        val reordered = original.map { if (it.id == "a") word("a", "Zoo") else it }
            .libraryOrder(WordSort.Alphabetical)
        assertEquals(3 to 19, anchor.restore(reordered))
        assertEquals(1 to 0, anchor.restore(listOf(original.first())))
        assertEquals(0 to 0, anchor.restore(emptyList()))
        assertEquals(0 to 10, LibraryScrollAnchor(null, 0, 10).restore(original))
    }
}
