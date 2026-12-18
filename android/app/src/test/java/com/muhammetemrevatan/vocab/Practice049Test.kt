package com.muhammetemrevatan.vocab

import java.io.File
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class Practice049Test {
    private val sample = JSONObject(File("../../web/tests/word-filters.json").readText())
    private val dashboard = Dashboard(sample)

    @Test fun sameSearchAndFilterResultsAsWeb() {
        val cases = sample.getJSONArray("cases")
        for (i in 0 until cases.length()) {
            val row = cases.getJSONArray(i)
            val names = row.getJSONArray(0)
            val filters = (0 until names.length()).map { k ->
                WordFilter.entries.single { it.name.equals(names.getString(k),ignoreCase=true) }
            }.toSet()
            val result = dashboard.matchingWords(row.getString(1),filters)
            assertEquals(row.toString(),row.getString(2),result.joinToString("") { it.id })
        }
        sample.getJSONObject("rules").put("hardThreshold",2.4)
        assertEquals(1,Dashboard(sample).matchingWords("",setOf(WordFilter.Hard)).size)
        sample.remove("rules")
        assertTrue(Dashboard(sample).matchingWords("",setOf(WordFilter.Hard)).isEmpty())
    }

    @Test fun incompatibleSelectionsReplaceEachOther() {
        val unseen = setOf(WordFilter.Hard,WordFilter.Studied,WordFilter.NoImage).toggleFilter(WordFilter.Unseen)
        assertEquals(setOf(WordFilter.NoImage,WordFilter.Unseen),unseen)
        assertEquals(setOf(WordFilter.NoImage,WordFilter.Hard),unseen.toggleFilter(WordFilter.Hard))
        assertEquals(setOf(WordFilter.NoImage),unseen.toggleFilter(WordFilter.Unseen))
    }

    @Test fun calendarIsAnchoredToStudyDateIncludingYearBoundaryAndGaps() {
        val week = dashboard.recentWeek()
        assertEquals("2026-12-27",week.first().date.toString())
        assertEquals("2027-01-02",week.last().date.toString())
        assertEquals(listOf(true,false,false,false,false,false,true),week.map { it.active })
    }

    @Test fun remainingIncludesUnansweredCardAndEndsAtZero() {
        assertEquals(26,roundRemaining(25,true,false))
        assertEquals(25,roundRemaining(25,true,true))
        assertEquals(1,roundRemaining(0,true,false))
        assertEquals(0,roundRemaining(0,true,true))
        assertEquals(0,roundRemaining(0,false,false))
    }

    @Test fun guideReadsTheActualServerRulesInBothLanguages() {
        sample.getJSONObject("rules").put("hardThreshold",3.7)
        val data = Dashboard(sample)
        assertTrue(guideSections(data,true).any { "3,7" in it.second })
        assertTrue(guideSections(data,false).any { "3.7" in it.second })
        assertTrue(guideSections(data,true).any { "1, 2, 3, 7, 14, 30" in it.second })
    }
}
