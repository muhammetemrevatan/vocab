package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class DailyTest {
    private val word = Word(JSONObject("""{"id":"xyz","en":"bridge","tr":"köprü","sentence":"Cross the bridge."}"""))
    private val card = CardData(word,Direction.Turkish,"2026-12-17",8,true)
    private val snapshot = JSONObject("""{
        "study":{"day":"2026-12-17","introduced":3,"newLimit":5},
        "practice":{"remaining":17},"learningStreak":19,"progress":{"sequence":8}
    }""")

    @Test fun partialUpdatesPreserveOnlySameDayStreak() {
        val first = Dashboard(snapshot).daily
        val update = JSONObject("""{"study":{"day":"2026-12-17","introduced":4,"newLimit":6},"practice":{"remaining":16}}""")
        val next = DailyProgress.from(update,first)
        assertEquals(19,next.streak)
        assertEquals(16,next.remaining)
        assertEquals(4,next.introduced)
        assertEquals(6,next.limit)
        assertEquals(20,DailyProgress.from(update.put("learningStreak",20),next).streak)
        update.remove("learningStreak")
        update.getJSONObject("study").put("day","2026-12-18")
        assertNull(DailyProgress.from(update,next).streak)
    }

    @Test fun feedbackUsesServerSignals() {
        val bonus = JSONObject("""{"word":{"asked":1,"knownOnFirstAnswer":true}}""")
        assertTrue(DailyFeedback(bonus).bonus)
        bonus.getJSONObject("word").put("asked",2)
        assertFalse(DailyFeedback(bonus).bonus)
        val retry = DailyFeedback(JSONObject("""{"pairedWrong":true,"smartGap":7}"""))
        assertTrue(retry.pairedWrong)
        assertEquals(7,retry.retryAfter)
        assertFalse(retry.bonus)
        assertNull(DailyFeedback(JSONObject()).retryAfter)
    }

    @Test fun cueRequestSeparatesAiFromUserText() {
        val ai = word.mnemonicBody(null)
        assertEquals("bridge",ai.getString("en"))
        assertEquals("köprü",ai.getString("tr"))
        assertFalse(ai.has("text"))
        assertEquals("İki kıyı",word.mnemonicBody("  İki kıyı ").getString("text"))
        assertThrows(IllegalArgumentException::class.java) { word.mnemonicBody("  ") }
    }

    @Test fun examplesDoNotGiveAwayAnEnglishAnswer() {
        val reverse = card.copy(direction = Direction.English)
        assertFalse(reverse.supportsContext)
        assertEquals("",reverse.visibleSentence(false,false,null))
        assertEquals("Cross the ____.",reverse.visibleSentence(true,false,null))
        assertEquals(word.sentence,reverse.visibleSentence(false,true,null))
        assertEquals(word.sentence,reverse.visibleSentence(true,true,null))
        assertFalse(Attempt(reverse,"bridge",false,false).body(Mode.Daily).getBoolean("hint"))
    }

    @Test fun contextIndexIsStableAcrossRetriesAndSpeechConfirmation() {
        val support = SentenceSupport(1,"I see a bridge.","köprü")
        val attempt = Attempt(card,"köprü",false,true,support = support)
        val body = attempt.body(Mode.Daily)
        assertTrue(body.getBoolean("context"))
        assertTrue(body.getBoolean("onlyIfCorrect"))
        assertFalse(body.getBoolean("hint"))
        assertEquals(1,body.getInt("contextIndex"))
        assertEquals(1,attempt.body(Mode.Daily).getInt("contextIndex"))
        assertEquals(body.getString("requestId"),attempt.body(Mode.Daily).getString("requestId"))
        assertEquals(ReviewReason.Speech,attempt.reviewReason(JSONObject("""{"needsConfirmation":true}""")))
        assertEquals(support.sentence,card.visibleSentence(false,false,support))
        assertFalse(attempt.copy(card=card.copy(contextEligible=false)).body(Mode.Daily).getBoolean("context"))
        for (mode in listOf(Mode.Extra,Mode.Hard)) assertFalse(attempt.body(mode).getBoolean("context"))
    }

    @Test fun chosenSentenceKeepsOriginalMeaningsAndIndex() {
        val pack = JSONObject("""{"word":"bridge","examples":[
            {"sentence":"A bridge.","meanings":["köprü","geçit"]},
            {"sentence":"The bridge.","meanings":["köprü"]}]}""")
        val choice = SentenceSupport.choose(pack,word.en)
        assertEquals(listOf("A bridge.","The bridge.")[choice.index],choice.sentence)
        assertEquals(listOf("köprü / geçit","köprü")[choice.index],choice.meanings)
        assertThrows(IllegalArgumentException::class.java) { SentenceSupport.choose(pack,"butter") }
    }

    @Test fun fullDayCountsUniqueWordsAndUsesBackendForecast() {
        snapshot.put("dailyStats",org.json.JSONArray("""[
            {"date":"2026-12-16","correct":55},
            {"date":"2026-12-17","correct":6,"incorrect":2,"oldIds":["a","b","a"],
             "newWords":[{"id":"b"},{"id":"c"}]}]"""))
        snapshot.put("tomorrow",JSONObject("""{"reviewCount":21,"newLimit":6}"""))
        val d = Dashboard(snapshot)
        assertEquals(3,d.today.distinct)
        assertEquals(2,d.today.introduced)
        assertEquals(8,d.today.total)
        assertEquals(75,d.today.percent)
        assertEquals(Forecast(21,6),d.tomorrow)
        val empty = Dashboard(snapshot.put("dailyStats",org.json.JSONArray()))
        assertEquals(0,empty.today.distinct)
    }
}
