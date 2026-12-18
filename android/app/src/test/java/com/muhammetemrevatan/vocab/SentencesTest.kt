package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class SentencesTest {
    private fun card() = SentenceQuestion(JSONObject("""{"question":{"word":{"id":"sentence","en":"","tr":"Eve git."}},"audio":"Go home.","hint":""}"""))

    @Test fun approvalUsesOriginalSource() {
        val item = Candidate(JSONObject("""{"wordId":"source","word":"home","en":"Go home.","tr":"","approved":false}"""))
        val body = item.save(" Eve git. ")
        assertEquals("source",body.getString("wordId"))
        assertEquals(item.en,body.getString("en"))
        assertEquals("Eve git.",body.getString("tr"))
    }

    @Test fun pendingTranslationIsEditableAndCanBeEvaluated() {
        val q = card()
        assertEquals("Go home.",q.audio)
        assertEquals("",q.hint)
        q.draft.edit("Head home.")
        q.accept(JSONObject("""{"pending":true}"""))
        assertNull(q.result)
        assertTrue(q.draft.unmatched)
        val ai = q.body(SentenceAction.Evaluate,true)
        assertTrue(ai.getBoolean("evaluate"))
        assertFalse(ai.getBoolean("finish"))
        assertEquals("tr",ai.getString("language"))
        assertEquals(ai.getString("requestId"),q.body(SentenceAction.Evaluate,true).getString("requestId"))
        q.draft.edit("Go home.")
        assertFalse(q.draft.unmatched)
        assertNotEquals(ai.getString("requestId"),q.body(SentenceAction.Check,true).getString("requestId"))
        q.accept(JSONObject("""{"correct":true,"expected":"Go home."}"""))
        assertEquals(true,q.result)
    }

    @Test fun sentenceStateKeepsUnapprovedCandidatesOutOfProgress() {
        val library = SentenceLibrary(JSONObject("""{
            "data":{"progress":{"sequence":3},"study":{"day":"2026-12-18","introduced":1,"newLimit":5},
                "words":[{"id":"approved","en":"Wait.","tr":"Bekle.","asked":1}]},
            "candidates":[{"wordId":"a","word":"wait","en":"Wait.","tr":"Bekle.","approved":true},
                {"wordId":"b","word":"go","en":"Go.","tr":"","approved":false}] }"""))
        assertEquals("b",library.candidates.first().id)
        assertEquals(1,library.data.studied)
        assertEquals(1,library.data.words.size)
        assertFalse(EnglishDraft().apply { edit("ü".repeat(1001)) }.valid)
    }

    @Test fun explicitIncorrectDoesNotRequestAI() {
        val q = card()
        q.draft.edit("other")
        val body = q.body(SentenceAction.Incorrect,false)
        assertFalse(body.getBoolean("evaluate"))
        assertTrue(body.getBoolean("finish"))
        assertEquals("en",body.getString("language"))
        q.accept(JSONObject("""{"correct":false,"expected":"Go home."}"""))
        assertEquals(false,q.result)
        assertEquals("Go home.",q.expected)
    }
}
