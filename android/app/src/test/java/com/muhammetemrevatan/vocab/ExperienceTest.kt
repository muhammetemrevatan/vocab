package com.muhammetemrevatan.vocab

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ExperienceTest {
    private fun state() = JSONObject("""{"study":{"day":"2026-12-18","introduced":2,"newLimit":5},
        "progress":{"sequence":4},"rules":{"hardThreshold":2.3}}""")

    private fun example(id: Int) = JSONObject().put("id",id.toString()).put("en","room $id")
        .put("tr",if(id%2==0) "Çalışma odası $id" else "İş yeri $id")
        .put("asked",id%3).put("difficulty",if(id%5==0) 2.5 else 1.1)

    @Test fun largeLibraryMatchesFullScanAndStaysCurrentAfterChanges() {
        val rows = JSONArray()
        repeat(3000) { rows.put(example(it)) }
        val data = Dashboard(state().put("words",rows))
        val filters = setOf(WordFilter.Hard)
        for (query in listOf("room 19","  İŞ  ","ıŞ","ODASI","Çalışma","unmatched","")) {
            val term = query.trim().searchKey()
            val expected = data.words.filter { word ->
                word.asked > 0 && word.difficulty >= 2.3 &&
                    (term in word.tr.searchKey() || term in word.en.searchKey())
            }
            assertEquals(expected,data.matchingWords(query,filters))
        }
        assertSame(data.words,data.matchingWords("",emptySet()))
        assertEquals(2000,data.studied)
        assertEquals(0,data.learned)
        assertEquals("room 0",data.byId["0"]?.en)
        val edited = Word(example(0).put("en","Library").put("asked",1).put("learned",true))
        data.replaceWord(edited)
        assertEquals(2001,data.studied)
        assertEquals(1,data.learned)
        assertSame(edited,data.byId["0"])
        assertEquals(listOf(edited),data.matchingWords("LIBRARY",filters))
        data.removeWord("0")
        assertNull(data.byId["0"])
        assertEquals(2000,data.studied)
        assertTrue(data.matchingWords("library",emptySet()).isEmpty())
    }

    @Test fun repeatedTypingKeepsTheSameMatchesAsRebuildingKeys() {
        val data = Dashboard(state().put("words",JSONArray().apply { repeat(3000) { put(example(it)) } }))
        val queries = listOf("i","iş","iş y","o","od","oda","odası","room","room 13","no match")
        fun fullScan() = queries.map { query ->
            val term = query.trim().searchKey()
            data.words.filter { term in it.en.searchKey() || term in it.tr.searchKey() }
        }
        fun cached() = queries.map { data.matchingWords(it,emptySet()) }
        val expected = fullScan()
        fun verify(actual: List<List<Word>>) {
            queries.indices.forEach { i -> assertTrue("Different matches for ${queries[i]}",expected[i] == actual[i]) }
        }
        repeat(3) { verify(cached()); verify(fullScan()) }
        // JVM timings are diagnostic only. CI asserts results, never a device-dependent time limit.
        fun sample(block: () -> List<List<Word>>): Long {
            val start = System.nanoTime()
            val actual = block()
            val elapsed = System.nanoTime() - start
            verify(actual)
            return elapsed
        }
        val pairs = List(9) { sample(::fullScan) to sample(::cached) }
        println("Search median ns per ten queries, full=" + pairs.map { it.first }.sorted()[4] +
            " cached=" + pairs.map { it.second }.sorted()[4])
    }

    @Test fun candidatesFilterAndSearchTogether() {
        val rows = JSONArray("""[
           {"wordId":"1","word":"room","en":"My room.","tr":"Odam.","approved":true},
           {"wordId":"2","word":"work","en":"It works.","tr":"İşe yarar.","approved":false},
           {"wordId":"3","word":"room","en":"A room.","tr":"","approved":false}]""")
        val library = SentenceLibrary(JSONObject().put("data",state()).put("candidates",rows))
        assertEquals(2,library.unapproved)
        assertEquals(listOf("3","1"),library.search("ROOM",false).map { it.id })
        assertEquals("3",library.search("room",true).single().id)
        assertEquals("2",library.search("işe",true).single().id)
        assertEquals(2,library.search("",true).size)
        assertEquals(3,library.search("",false).size)
    }

    @Test fun exitReusesOnlyAvailableSummaries() {
        for (course in listOf(Course.Words,Course.Phrases)) {
            assertTrue(needsExitRefresh(course,false,false))
            assertFalse(needsExitRefresh(course,true,false))
        }
        assertTrue(needsExitRefresh(Course.Sentences,false,false))
        assertFalse(needsExitRefresh(Course.Sentences,false,true))
        assertFalse(needsExitRefresh(Course.Grammar,false,false))
    }
}
