package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ReviewStagesTest {
    private fun dashboard(word: String, rules: String = """{"reviewIntervals":[1,2,3,7,14,30]}""") =
        Dashboard(JSONObject("""{
            "study":{"day":"2026-12-18","introduced":0,"newLimit":5},
            "progress":{"sequence":0},"wordEditingLocked":true,
            "rules":$rules,"words":[{"id":"a","en":"bridge","tr":"köprü",$word}]
        }"""))

    private fun Dashboard.tracks() = words.single().reviewTracks(reviewIntervals)

    @Test fun directionsAreIndependentEvenWhenEditingIsLocked() {
        val data = dashboard(""""asked":25,"reviewStage":2,"directionReview":{
            "en2tr":{"asked":15,"reviewStage":4,"nextReviewDate":"2026-12-19"},
            "tr2en":{"asked":10,"reviewStage":2,"nextReviewDate":"2026-12-20"}
        }""")
        val before = data.words.single().raw.toString()
        assertTrue(data.locked)
        val tracks = data.tracks()
        assertEquals(2,tracks.size)
        val (tr,en) = tracks
        assertEquals(Direction.Turkish,tr.direction)
        assertEquals(listOf(1,2,3,7),tr.intervals.take(tr.stage))
        assertEquals(7,tr.currentDays)
        assertEquals("19.12.2026",tr.nextDate)
        assertEquals(Direction.English,en.direction)
        assertEquals(2,en.currentDays)
        assertEquals("20.12.2026",en.nextDate)
        assertEquals(before,data.words.single().raw.toString())
    }

    @Test fun learningAndNotStartedAreDifferent() {
        val data = dashboard(""""asked":1,"directionReview":{
            "en2tr":{"asked":1,"reviewStage":0,"nextReviewDate":"2026-12-19"},
            "tr2en":{"asked":0,"reviewStage":0}
        }""")
        val (learning,unseen) = data.tracks()
        assertTrue(learning.started)
        assertNull(learning.currentDays)
        assertEquals("19.12.2026",learning.nextDate)
        assertFalse(unseen.started)
        assertNull(unseen.currentDays)
        assertEquals("—",unseen.nextDate)
    }

    @Test fun unstudiedWordHasNoInventedProgress() {
        assertTrue(dashboard(""""asked":0,"directionReview":null""").tracks().isEmpty())
    }

    @Test fun legacyWordUsesOverallStageAndServerIntervals() {
        val track = dashboard(""""asked":9,"reviewStage":2,"nextReviewDate":"2027-01-02"""",
            """{"reviewIntervals":[1,5,10]}""").tracks().single()
        assertNull(track.direction)
        assertEquals(5,track.currentDays)
        assertEquals("02.01.2027",track.nextDate)
    }

    @Test fun outOfRangeStagesAndUnavailableRulesAreSafe() {
        val high = dashboard(""""asked":9,"reviewStage":99""").tracks().single()
        assertEquals(30,high.currentDays)
        assertEquals(6,high.stage)
        val low = dashboard(""""asked":2,"reviewStage":-1""").tracks().single()
        assertEquals(0,low.stage)
        assertNull(low.currentDays)
        val missing = dashboard(""""asked":9,"reviewStage":2""","null").tracks().single()
        assertTrue(missing.intervals.isEmpty())
        assertNull(missing.currentDays)
    }
}
