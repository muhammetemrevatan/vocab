package com.muhammetemrevatan.vocab

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class WordDetailTest {
    private val day = "2026-12-25"
    private val word = JSONObject("""{
        "id":"w1","en":"bridge","tr":"köprü / bağ","asked":5,
        "sentence":"Cross the bridge.","sentenceTr":"Köprüyü geç.","image":"old.png",
        "directionReview":{
            "en2tr":{"asked":4,"correct":3,"reviewStage":4,"nextReviewDate":"2027-01-01"},
            "tr2en":{"asked":1,"correct":1,"reviewStage":2,"nextReviewDate":"2026-12-27"}
        }
    }""")

    private fun dashboard(locked: Boolean, data: JSONObject = word) = Dashboard(JSONObject()
        .put("study", JSONObject().put("day", day).put("introduced", 0).put("newLimit", 5))
        .put("progress", JSONObject().put("sequence", 0))
        .put("rules", JSONObject().put("reviewIntervals", JSONArray(listOf(1, 2, 3, 7, 14, 30))))
        .put("words", JSONArray().put(data)).put("wordEditingLocked", locked))

    @Test fun detailKeepsMeaningExampleImageAndIndependentReviewDates() {
        val d = dashboard(true)
        val detail = requireNotNull(d.wordDetail("w1"))
        assertEquals("bridge", detail.word.en)
        assertEquals("köprü / bağ", detail.word.tr)
        assertEquals("Cross the bridge.", detail.example)
        assertEquals("Köprüyü geç.", detail.translation)
        assertEquals("old.png", detail.imageKey)
        val (turkish, english) = detail.tracks
        assertEquals(Direction.Turkish, turkish.direction)
        assertEquals(7, turkish.currentDays)
        assertEquals("01.01.2027", turkish.nextDate)
        assertEquals(Direction.English, english.direction)
        assertEquals(2, english.currentDays)
        assertEquals("27.12.2026", english.nextDate)
    }

    @Test fun readingWorksWhileEditingIsLocked() {
        assertFalse(requireNotNull(dashboard(true).wordDetail("w1")).canEdit)
        assertTrue(requireNotNull(dashboard(false).wordDetail("w1")).canEdit)
    }

    @Test fun selectedIdGetsTheLatestSavedWordAndFallsBackWhenRemoved() {
        val d = dashboard(false)
        assertEquals("old.png", d.wordDetail("w1")?.imageKey)
        d.replaceWord(Word(JSONObject(word.toString()).put("tr", "köprü").put("image", "new.png")))
        assertEquals("köprü", d.wordDetail("w1")?.word?.tr)
        assertEquals("new.png", d.wordDetail("w1")?.imageKey)
        d.removeWord("w1")
        assertNull(d.wordDetail("w1"))
        assertNull(d.wordDetail("missing"))
    }

    @Test fun optionalContentAndFreshDirectionsAreSafeToDisplay() {
        val row = JSONObject("""{"id":"w1","en":"bread","tr":"ekmek","sentence":"  ","sentenceTr":"orphan"}""")
        val detail = requireNotNull(dashboard(false, row).wordDetail("w1"))
        assertNull(detail.imageKey)
        assertNull(detail.example)
        assertNull(detail.translation)
        assertEquals(listOf(Direction.Turkish, Direction.English), detail.tracks.map { it.direction })
        assertTrue(detail.tracks.all { !it.started && it.currentDays == null })
    }

    @Test fun oldUndirectedHistoryDoesNotInventTwoDirectionalStages() {
        val row = JSONObject("""{"id":"w1","en":"bread","tr":"ekmek","asked":3,"reviewStage":2}""")
        val detail = requireNotNull(dashboard(false, row).wordDetail("w1"))
        assertTrue(detail.hasUndirectedHistory)
        assertEquals(2, detail.tracks.single().currentDays)
        assertNull(detail.tracks.single().direction)
    }
}
