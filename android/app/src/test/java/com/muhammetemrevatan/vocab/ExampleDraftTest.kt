package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ExampleDraftTest {
    @Test fun editPreservesOriginalAndWordDataInEitherDirection() {
        val word = Word(JSONObject().put("id","abc").put("en","bridge").put("tr","köprü")
            .put("asked",4).put("sentence","Old.").put("sentenceTr","Eski."))
        val edit = ExampleDraft("We cross the bridge.","Köprüden geçiyoruz.")
        val body = edit.body(word, 8, false)
        assertEquals("Old.",body.getJSONObject("original").getString("sentence"))
        assertEquals(8,body.getInt("sequence"))
        assertFalse(body.getBoolean("suggest"))
        val updated = edit.applyTo(word)
        assertEquals("Eski.",word.translation)
        assertEquals(4,updated.asked)
        assertEquals(edit.tr,updated.translation)
        assertEquals("We cross the ____.",CardData(updated,Direction.English,"day",8).example)
        assertEquals(edit.en,CardData(updated,Direction.Turkish,"day",8).example)
    }
}
