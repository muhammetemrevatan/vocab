package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class StudyTest {
    private val word = Word(JSONObject("""{"id":"abc","en":"butter","tr":"tereyağı","sentence":"Butter melts."}"""))
    private val card = CardData(word,Direction.English,"2026-12-16",4)
    private val yes = JSONObject("""{"correct":true}""")
    private val no = JSONObject("""{"correct":false}""")
    private val wait = JSONObject("""{"needsConfirmation":true}""")

    @Test fun chooseLanguageAndHideEnglish() {
        assertEquals("tereyağı",card.prompt)
        assertEquals("en",card.language)
        assertEquals("____ melts.",card.example)
        val reverse = card.copy(direction=Direction.Turkish)
        assertEquals("butter",reverse.prompt)
        assertEquals("tr",reverse.language)
    }

    @Test fun spokenAnswerRequiresPositiveResult() {
        val automatic = Attempt(card,"Butter",false,true)
        val body = automatic.body(Mode.Daily)
        assertEquals("Butter",body.getString("given"))
        assertTrue(body.getBoolean("onlyIfCorrect"))
        assertNull(automatic.reviewReason(yes))
        assertFalse(body.has("checkSpelling"))
        assertEquals(ReviewReason.Speech,automatic.reviewReason(wait))
        assertEquals(ReviewReason.Speech,automatic.reviewReason(no))
        assertEquals(body.getString("requestId"),automatic.body(Mode.Daily).getString("requestId"))
    }

    @Test fun phrasePreviewHasNoWordOnlyFlags() {
        val attempt = Attempt(card,"hello",true,true)
        val preview = attempt.body(Mode.Phrase)
        assertTrue(preview.getBoolean("onlyIfCorrect"))
        assertTrue(preview.getBoolean("hint"))
        assertFalse(preview.has("context"))
        assertEquals(ReviewReason.Speech,attempt.reviewReason(JSONObject().put("needsConfirmation",true)))
        val manual = Attempt(card,"hello",false,false).body(Mode.Phrase)
        assertFalse(manual.has("onlyIfCorrect"))
        assertFalse(manual.has("checkSpelling"))
        assertFalse(canEditAnsweredWord(Mode.Phrase,false,true,false))
    }

    @Test fun manualCommitAndFreePractice() {
        val answer = Attempt(card,"better",true,false)
        assertFalse(answer.body(Mode.Daily).has("onlyIfCorrect"))
        assertNull(answer.reviewReason(no))
        for (mode in listOf(Mode.Daily, Mode.Hard, Mode.Extra)) {
            assertTrue(answer.body(mode).getBoolean("checkSpelling"))
            assertEquals(ReviewReason.Spelling,answer.reviewReason(JSONObject().put("spellingWarning",true)))
            assertFalse(answer.copy(checkSpelling=false).body(mode).has("checkSpelling"))
        }
        for (mode in listOf(Mode.Hard,Mode.Extra)) {
            assertFalse(answer.copy(automatic=true).body(mode).has("onlyIfCorrect"))
            assertEquals(ReviewReason.Speech,answer.copy(automatic=true).reviewReason(no))
            assertNotEquals("answer",mode.route)
        }
    }

    @Test fun staleCardOrDuplicateIsRejected() {
        val state = Dashboard(JSONObject("""{
           "practice":{"remaining":27,"canStartExtra":true,"canStartHard":false},
           "study":{"day":"2026-12-16","introduced":1,"newLimit":5},
           "progress":{"sequence":4,"activeWordId":"abc","activeDay":"2026-12-16","activeDirection":"tr2en"},
           "words":[{"id":"abc","en":"butter","tr":"tereyağı","asked":3,"nextReviewDate":"2026-12-17"}],
           "dailyStats":[{"date":"2026-12-16","correct":3,"incorrect":1,"newWords":[]}]
        }"""))
        assertTrue(state.active(card))
        assertFalse(state.active(card.copy(sequence=3)))
        assertFalse(state.active(card.copy(direction=Direction.Turkish)))
        assertFalse(state.active(card.copy(day="2026-12-15")))
        assertEquals(75,state.today.percent)
        assertEquals(1,state.studied)
        assertEquals(27,state.remaining)
        assertTrue(state.canStart(Mode.Extra))
        assertFalse(state.canStart(Mode.Hard))
    }

}
