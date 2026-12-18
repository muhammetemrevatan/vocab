package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class GrammarTest {
    private fun state() = JSONObject("""{
        "id":"round","total":2,"position":1,"answered":0,"correct":0,"incorrect":0,
        "completed":false,"question":{"id":"q","tr":"Her gün kitap okurum."}
    }""")

    @Test fun optionsRespectServerLimitsAndEligibility() {
        val row = JSONObject("""{"eligibleWords":1,"maxCount":3,"tenses":[
            {"id":"present_simple","name":"Present Simple","formula":"verb","ruleTr":"Rutin","ruleEn":"Routine"}
        ]}""")
        val selected = setOf("present_simple")
        val options = GrammarOptions(row)
        assertTrue(options.allowed(selected,3))
        assertFalse(options.allowed(selected,4))
        assertFalse(options.allowed(emptySet(),1))
        assertFalse(options.allowed(setOf("unknown"),1))
        assertFalse(GrammarOptions(row.put("eligibleWords",0)).allowed(selected,1))
    }

    @Test fun retryReusesIdButFreshRoundGetsNewId() {
        val r = GrammarRequest()
        val selected = setOf("present_simple","past_simple")
        val first = r.start(selected,5,true)
        assertEquals("beginner",first.getString("difficulty"))
        assertEquals(2,first.getJSONArray("tenses").length())
        val id = first.getString("requestId")
        assertEquals(id,r.start(selected,5,true).getString("requestId"))
        r.clear()
        assertNotEquals(id,r.start(selected,5,true).getString("requestId"))
        assertEquals("normal",r.start(selected,4,false).getString("difficulty"))
    }

    @Test fun draftOnlySurvivesSameQuestionAndSameAccountRound() {
        val q = GrammarRound(state())
        assertNull(q.result)
        q.draft!!.edit("I read every day.")
        assertSame(q.draft,GrammarRound(state(),q).draft)
        assertEquals("",GrammarRound(state().put("id","another"),q).draft!!.text)
        val other = state().apply { getJSONObject("question").put("id","q2") }
        assertEquals("",GrammarRound(other,q).draft!!.text)
        val request = GrammarRequest()
        val first = request.answer(q,true)
        assertEquals("q",first.getString("questionId"))
        assertEquals("round",first.getString("sessionId"))
        assertEquals(first.toString(),request.answer(q,true).toString())
        q.draft!!.edit("I read books every day.")
        assertNotEquals(first.getString("requestId"),request.answer(q,true).getString("requestId"))
    }

    @Test fun gradedRoundAndSummaryAreReadOnly() {
        val answer = JSONObject("""{"correct":false,"given":"I reads","expected":"I read.",
            "tense":"Present Simple","formula":"verb","rule":"Kural","explanation":"Yalın fiil"}""")
        val result = GrammarRound(state().put("result",answer))
        assertNull(result.draft)
        assertEquals(false,result.result?.correct)
        assertEquals("Kural",result.result?.rule)
        assertEquals(2,result.identifiers().length())
        val complete = GrammarRound(state().put("completed",true).put("question",JSONObject.NULL)
            .put("answered",2).put("correct",1).put("incorrect",1))
        assertNull(complete.prompt)
        assertNull(complete.draft)
        assertTrue(complete.complete)
        assertEquals(2,complete.answered)
    }
}
