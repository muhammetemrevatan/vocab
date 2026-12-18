package com.muhammetemrevatan.vocab

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class StatisticsTest {
    private val state = JSONObject("""{
        "study":{"day":"2026-12-18","newLimit":8,"introduced":7,"rate":0.625,"total":4},
        "progress":{"sequence":27},
        "dailyStats":[{"date":"2026-12-18","correct":19,"incorrect":1,"hints":2,"oldReviews":12,
           "oldIds":["past","past","other"],"newWords":[
             {"id":"a","en":"bridge","tr":"köprü","learned":true},
             {"id":"b","en":"cloud","tr":"bulut","learned":false}
           ]}],
        "words":[
            {"id":"a","en":"bridge","tr":"köprü / köprü kurmak","learned":false,"asked":11,
             "directionReview":{"en2tr":{"asked":10,"correct":8,"incorrect":2,"recallAsked":4,"recallCorrect":1,"recallSupported":2},
                                "tr2en":{"asked":1,"correct":0,"incorrect":1,"recallAsked":1,"recallCorrect":0}}},
            {"id":"c","en":"cloud","tr":"bulut","asked":2,
             "directionReview":{"en2tr":{"asked":2,"correct":1,"incorrect":1,"recallAsked":1,"recallCorrect":1}}},
            {"id":"old","en":"pen","tr":"kalem","asked":8,"correct":8}
        ]
    }""")

    @Test fun learningUsesServerRateIndependentlyOfDailyAnswers() {
        val data = Dashboard(state)
        assertEquals(63,data.learningPercent)
        assertEquals(95,data.today.percent)
        assertEquals(20L,data.totalAnswers)
        assertEquals(7,data.daily.introduced)
        assertEquals(8,data.daily.limit)
        assertEquals(2,data.today.introduced)
    }

    @Test fun totalsAreWeightedByAttemptsAndExcludeUndirectedLegacyWords() {
        val data = Dashboard(state)
        val forward = directionSummary(data.words,Direction.Turkish)
        assertEquals(AnswerRate(9,12),forward.answers)
        assertEquals("75%",forward.answers.percent)
        assertEquals(3,forward.incorrect)
        assertEquals(AnswerRate(2,5),forward.recall)
        assertEquals(2,forward.supported)
        assertEquals(1,forward.recallWrong)
        val reverse = directionSummary(data.words,Direction.English)
        assertEquals(AnswerRate(0,1),reverse.answers)
        assertEquals("0%",reverse.recall.percent)
        assertEquals(1,reverse.recallWrong)
    }

    @Test fun dailyCountsKeepFirstLearningSeparateFromManualStars() {
        val day = Dashboard(state).today
        assertEquals(2,day.hints)
        assertEquals(12,day.oldReviews)
        assertEquals(2,day.oldCount)
        assertEquals(4,day.distinct)
        assertEquals(1,day.learnedNew)
        assertTrue(day.newWords.first().learned)
    }

    @Test fun editsFollowOnlyTheOriginalIdAndDeletionPreservesTheSnapshot() {
        val d = Dashboard(state)
        val (bridge,cloud) = d.today.newWords
        fun lookup() = d.words.associateBy { it.id }
        assertEquals("köprü / köprü kurmak",bridge.live(lookup())?.tr)
        assertNull(cloud.live(lookup()))
        d.replaceWord(Word(JSONObject("""{"id":"a","en":"bridge","tr":"bağ"}""")))
        assertEquals("bağ",bridge.live(lookup())?.tr)
        d.removeWord("a")
        assertNull(bridge.live(lookup()))
        assertEquals("köprü",bridge.tr)
        assertEquals(2,d.today.introduced)
        assertEquals(20L,d.totalAnswers)
    }

    @Test fun historyIsUnboundedAndChartUsesLastSevenStudyDays() {
        val history = JSONArray()
        for (i in 1..18) history.put(JSONObject().put("date","2026-12-"+i.toString().padStart(2,'0')).put("correct",i))
        val d = Dashboard(state.put("dailyStats",history))
        assertEquals(18,d.days.size)
        assertEquals("2026-12-01",d.days.last().date)
        assertEquals(171L,d.totalAnswers)
        assertEquals((12..18).toList(),d.chartDays().map { it.correct })
    }

    @Test fun noDataIsDifferentFromZeroAccuracy() {
        state.getJSONObject("study").put("total",0).put("rate",0)
        val d = Dashboard(state.put("dailyStats",JSONArray()).put("words",JSONArray()))
        assertNull(d.learningPercent)
        assertTrue(d.chartDays().isEmpty())
        assertEquals(0L,d.totalAnswers)
        assertEquals("—",directionSummary(d.words,Direction.Turkish).recall.percent)
        state.getJSONObject("study").put("total",2)
        assertEquals(0,Dashboard(state).learningPercent)
    }
}
