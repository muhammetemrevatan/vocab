package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class WordEditTest {
    private val word = Word(JSONObject("""{"id":"w1","en":"bridge","tr":"köprü","asked":5,"correct":3}"""))
    private val update = JSONObject("""{
        "progress":{"sequence":8,"hintEditWordId":"w1","hintEditSequence":8,"hintEditDay":"2026-12-18"},
        "study":{"day":"2026-12-18","introduced":1,"newLimit":5},"wordEditingLocked":true
    }""")

    @Test fun cardPermissionExpiresOnNextQuestionOrDay() {
        assertTrue(update.canEditMistake("w1"))
        assertFalse(update.canEditMistake("w2"))
        val progress = update.getJSONObject("progress")
        progress.put("sequence",9)
        assertFalse(update.canEditMistake("w1"))
        progress.put("sequence",8).put("hintEditDay","2026-12-17")
        assertFalse(update.canEditMistake("w1"))
        assertFalse(JSONObject().canEditMistake("w1"))
    }

    @Test fun fullEditorNeverOpensForAnUnansweredCard() {
        for (mode in Mode.entries) assertFalse(canEditAnsweredWord(mode,null,true,false))
        assertTrue(canEditAnsweredWord(Mode.Daily,false,true,true))
        assertFalse(canEditAnsweredWord(Mode.Daily,true,true,false))
        assertFalse(canEditAnsweredWord(Mode.Daily,false,false,true))
        for (mode in listOf(Mode.Extra,Mode.Hard)) {
            assertTrue(canEditAnsweredWord(mode,true,false,false))
            assertFalse(canEditAnsweredWord(mode,false,false,true))
        }
    }

    @Test fun draftHasNoLearningFieldsAndChecksUtf8Bytes() {
        val draft = WordDraft(word).copy(tr="  köprü  ",sentence=" Cross the bridge. ",translation=" Köprüden geç. ")
        val json = draft.body()
        assertEquals(setOf("en","tr","sentence","sentenceTr"), json.keys().asSequence().toSet())
        assertEquals("köprü",json.getString("tr"))
        assertEquals("Köprüden geç.",json.getString("sentenceTr"))
        assertFalse(draft.copy(en="  ").valid)
        assertTrue(draft.copy(tr="ş".repeat(400)).valid)
        assertFalse(draft.copy(tr="ş".repeat(401)).valid)
        assertFalse(draft.copy(sentence="A".repeat(801)).valid)
        assertFalse(draft.copy(translation="ö".repeat(1001)).valid)
    }

    @Test fun suggestionsAreSeparateUntilAcceptedAndRequireSave() {
        val editor = WordEditor(word,true)
        val suggestion = editor.draft.suggested(JSONObject("""{
            "meanings":["köprü","bağ"],"sentence":"Cross the bridge.","sentenceTr":"Köprüden geç."
        }"""))
        editor.proposal = suggestion
        assertFalse(editor.canSave)
        assertEquals("köprü",editor.draft.tr)
        editor.draft = suggestion
        editor.proposal = null
        assertTrue(editor.canSave)
        assertEquals("köprü / bağ",editor.draft.tr)
        assertEquals("köprü",editor.saved?.tr)
        assertFalse(editor.needsHint)
    }

    @Test fun mistakeNeedsAnExampleOrPictureAndPartialSaveCanRetry() {
        val editor = WordEditor(word,true)
        editor.draft = editor.draft.copy(tr="bağ")
        assertTrue(editor.needsHint)
        assertFalse(editor.canSave)
        editor.image = WordImage(byteArrayOf(1),"image/png")
        assertTrue(editor.canSave)
        editor.saved = Word(editor.draft.body().put("id","w1"))
        assertTrue(editor.canSave)
        editor.conflict = true
        assertFalse(editor.canSave)
        val library = WordEditor(word,false)
        library.draft = library.draft.copy(tr="bağ")
        assertTrue(library.canSave)
    }

    @Test fun listRefreshKeepsStatisticsAndLock() {
        val dashboard = Dashboard(update.put("words",org.json.JSONArray().put(word.raw)))
        val edited = Word(JSONObject(word.raw.toString()).put("tr","köprü / bağ"))
        dashboard.replaceWord(edited)
        assertEquals("köprü / bağ",dashboard.words.single().tr)
        assertEquals(3,dashboard.words.single().correct)
        assertTrue(dashboard.locked)
        assertEquals(8,dashboard.sequence)
    }

    @Test fun imageSizeAndMultipartEncoding() {
        val input = byteArrayOf(0,1,2,-1,0)
        val image = WordImage(WordImage.read(input.inputStream()),"image/webp")
        val data = image.multipart("abc")
        val head = "--abc\r\nContent-Disposition: form-data; name=\"image\"; filename=\"word.webp\"\r\nContent-Type: image/webp\r\n\r\n"
        assertArrayEquals(head.toByteArray() + input + "\r\n--abc--\r\n".toByteArray(),data)
        assertThrows(IllegalArgumentException::class.java) { WordImage(input,"image/gif") }
        assertThrows(IllegalArgumentException::class.java) { WordImage.read(ByteArray(WordImage.LIMIT+1).inputStream()) }
    }
}
