package com.muhammetemrevatan.vocab

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class WordLibraryTest {
    private val word = Word(JSONObject("""{
        "id":"w1","en":"bridge","tr":"köprü","asked":19,"correct":14,"hintUsed":3,
        "difficulty":2.4,"lastAskedDate":"2026-12-18","image":"bridge.jpg",
        "directionReview":{
            "en2tr":{"asked":12,"correct":10,"recallAsked":5,"recallCorrect":2,"recallSupported":2},
            "tr2en":{"asked":7,"correct":4,"recallAsked":3,"recallCorrect":2}
        }
    }"""))

    private fun dashboard(locked: Boolean = false) = Dashboard(JSONObject("""{
        "progress":{"sequence":5},"study":{"day":"2026-12-18","newLimit":5,"introduced":1},
        "dailyStats":[{"date":"2026-12-18","correct":2,"incorrect":1,"newWords":[{"id":"w1"}]}]
    }""").put("words",JSONArray().put(word.raw)).put("wordEditingLocked",locked))

    @Test fun addDraftUsesOnlyTextAndNoPlaceholderWordId() {
        val editor = WordEditor()
        assertTrue(editor.creating)
        assertFalse(editor.canSave)
        editor.draft = editor.draft.copy(en=" cloud ")
        val request = editor.draft.suggestionBody(null)
        assertEquals(1,request.length())
        assertEquals("cloud",request.getString("word"))
        assertFalse(editor.canSave)
        editor.draft = editor.draft.copy(tr="bulut")
        assertTrue(editor.canSave)
        assertFalse(editor.draft.body().has("id"))
        assertEquals("w1",WordDraft(word).suggestionBody(word.id).getString("wordId"))
    }

    @Test fun pickingAnImageAndResumingKeepsAnUnlockedAddDraft() {
        val editor = WordEditor()
        editor.draft = WordDraft("cloud","bulut","","")
        assertFalse(editor.conflictsWith(dashboard()))
        assertTrue(editor.conflictsWith(dashboard(locked=true)))
        val existing = WordEditor(word)
        assertFalse(existing.conflictsWith(dashboard()))
        assertTrue(existing.conflictsWith(dashboard().apply { removeWord(word.id) }))
    }

    @Test fun retryAfterImageFailureReusesCreatedRecord() {
        val editor = WordEditor()
        editor.draft = WordDraft(" cloud ","bulut","","")
        editor.image = WordImage(byteArrayOf(1),"image/png")
        assertTrue(editor.textChanged)
        editor.acceptSavedWord(Word(editor.draft.body().put("id","newId")))
        assertFalse(editor.creating)
        assertEquals("newId",editor.saved?.id)
        assertFalse(editor.textChanged)
        assertTrue(editor.canSave)
        editor.image = null
        assertFalse(editor.canSave)
        editor.draft = editor.draft.copy(tr="bulut / bulutlanmak")
        assertTrue(editor.textChanged)
        assertEquals("newId",editor.saved?.id)
    }

    @Test fun countsUpdateWithoutChangingDailyHistory() {
        val data = dashboard()
        val added = Word(JSONObject("""{"id":"w2","en":"cloud","tr":"bulut"}"""))
        data.replaceWord(added)
        data.replaceWord(added)
        assertEquals(listOf("w2","w1"),data.words.map { it.id })
        assertEquals(1,data.studied)
        assertEquals(0,data.learned)
        val marked = word.withLearningState(JSONObject(word.raw.toString()).apply {
            remove("image")
            put("learned",true)
        })
        assertTrue(marked.image)
        assertFalse(word.learned)
        data.replaceWord(marked)
        assertEquals(1,data.learned)
        data.removeWord("w1")
        assertEquals("w2",data.words.single().id)
        assertEquals(0,data.studied)
        assertEquals(0,data.learned)
        assertEquals(1,data.today.introduced)
        assertEquals(3,data.today.total)
    }

    @Test fun overallAndUnassistedRecallUseSeparateDenominators() {
        val (tr,en) = word.reviewTracks(listOf(1,2,3))
        assertEquals("83%  (10/12)",tr.overall.display)
        assertEquals("40%  (2/5)",tr.recall.display)
        assertEquals("57%  (4/7)",en.overall.display)
        assertEquals("67%  (2/3)",en.recall.display)
        assertEquals("—",AnswerRate(0,0).display)
        assertEquals("0%  (0/3)",AnswerRate(0,3).display)
    }

    @Test fun cardDisplaysServerValuesAndHandlesNewWords() {
        assertEquals(2.4,word.difficulty,0.0001)
        assertEquals(3,word.hints)
        assertEquals("18.12.2026",word.lastAsked)
        val added = Word(JSONObject("""{"id":"w2","en":"cloud","tr":"bulut"}"""))
        assertEquals(1.0,added.difficulty,0.0001)
        assertEquals(0,added.hints)
        assertEquals("—",added.lastAsked)
    }
}
