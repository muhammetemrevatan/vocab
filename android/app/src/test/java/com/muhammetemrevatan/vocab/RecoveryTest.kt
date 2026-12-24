package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class RecoveryTest {
    private val source = JSONObject("""{
      "study":{"day":"2026-12-19","introduced":1,"newLimit":5},
      "words":[{"id":"w1","en":"bridge","tr":"köprü"}],
      "progress":{"sequence":9,"activeDay":"2026-12-19","activeWordId":"w1","activeDirection":"en2tr",
                  "turn":"one","hinted":"|w1/en2tr|","hintsDay":"2026-12-19"}
    }""")
    private val data = Dashboard(source)
    private val card = CardData(data.words.single(),Direction.Turkish,data.date,9,true,true,"one")
    private fun JSONObject.similar(other: JSONObject) =
        length() == other.length() && keys().asSequence().all { has(it) && get(it) == other.opt(it) }
    private fun copy(row: JSONObject) = JSONObject(row.toString())

    @Test fun resumeOnlyTheSameUnansweredQuestion() {
        val saved = SavedCard(copy(card.checkpoint(Mode.Daily,"köp",true,null,null)))
        assertEquals("köp",saved.text)
        assertTrue(saved.hint)
        assertEquals(card,saved.restore(data))
        assertNull(saved.retry(card))
        for ((key,value) in mapOf("turn" to "two","activeDay" to "2026-12-20","sequence" to 10,
            "activeWordId" to "w2","activeDirection" to "tr2en")) {
            val changed = copy(source)
            changed.getJSONObject("progress").put(key,value)
            assertNull(key,saved.restore(Dashboard(changed)))
        }
    }

    @Test fun hintsAreScopedToTheWordDirectionAndDay() {
        assertTrue(data.assisted(card))
        assertFalse(data.assisted(card.copy(direction=Direction.English)))
        source.getJSONObject("progress").put("hintsDay","2026-12-18")
        assertFalse(Dashboard(source).assisted(card))
        assertFalse(data.matchesTurn("w1",""))
        assertTrue(data.matchesTurn("w1","one"))
        assertFalse(data.matchesTurn("w1","two"))
    }

    @Test fun lostResponseKeepsReceiptIdAndOriginalPayloadAfterServerAdvanced() {
        for (mode in listOf(Mode.Daily,Mode.Phrase)) {
            val support = if (mode == Mode.Daily) SentenceSupport(1,"A long bridge.","köprü") else null
            val original = Attempt(card,"kopru",false,true,support=support)
            val saved = SavedCard(copy(card.checkpoint(mode,"kopru",false,original,support)))
            val updated = copy(source)
            updated.getJSONObject("progress").put("turn","two").put("sequence",10)
            val restored = requireNotNull(saved.restore(Dashboard(updated)))
            val retry = requireNotNull(saved.retry(restored))
            assertTrue(original.body(mode).similar(retry.body(saved.mode)))
            assertEquals("one",retry.body(mode).getString("turn"))
            updated.remove("words")
            assertNull(saved.restore(Dashboard(updated)))
        }
    }

    @Test fun completedCardDoesNotResubmitOrFollowLaterReviews() {
        val row = card.checkpoint(Mode.Daily,"kopru",false,null,null).put("result",true).put("after",10)
        val saved = SavedCard(copy(row))
        source.getJSONObject("progress").put("turn","two").put("sequence",10)
        assertNotNull(saved.restore(Dashboard(source)))
        assertNull(saved.retry(card))
        source.getJSONObject("progress").put("sequence",11)
        assertNull(saved.restore(Dashboard(source)))
    }

    @Test fun sentenceDraftPreservesHintAndRequestUntilTextChanges() {
        val row = JSONObject("""{"question":{"word":{"id":"s","tr":"Özledim"},"turn":"a"}}""")
        val item = SentenceQuestion(row)
        item.draft.edit("I missed")
        item.hint = "I missed you"
        val body = item.body(SentenceAction.Check,true)
        val restored = SentenceQuestion(copy(row))
        restored.restore(copy(item.save()))
        assertEquals(item.hint,restored.hint)
        assertTrue(body.similar(restored.body(SentenceAction.Check,true)))
        restored.draft.edit("I missed you")
        assertNotEquals(body.getString("requestId"),restored.body(SentenceAction.Check,true).getString("requestId"))
    }

    @Test fun grammarRetrySurvivesProcessRestart() {
        val round = GrammarRound(JSONObject("""{"id":"x","total":2,"position":1,"answered":0,"correct":0,
            "incorrect":0,"completed":false,"question":{"id":"q","tr":"Okurum."}}"""))
        val draft = requireNotNull(round.draft)
        draft.edit("I read")
        val first = GrammarRequest()
        val body = first.answer(round,true)
        val retry = GrammarRequest().apply { restore(copy(first.save())) }
        assertTrue(body.similar(retry.answer(round,true)))
        draft.edit("I read books")
        assertNotEquals(body.getString("requestId"),retry.answer(round,true).getString("requestId"))
    }
}
