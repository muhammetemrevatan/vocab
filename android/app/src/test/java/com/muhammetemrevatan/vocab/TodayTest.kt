package com.muhammetemrevatan.vocab

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.Locale

class TodayTest {
    private val day = "2026-12-25"

    private fun dashboard(answers: Int = 0, size: Int = 1, locked: Boolean = true, activeDay: String? = null): Dashboard {
        val words = JSONArray()
        repeat(size) { words.put(JSONObject().put("id", "w$it").put("en", "apple").put("tr", "elma")) }
        val study = JSONObject().put("day", day).put("introduced", 0).put("newLimit", 5)
        val progress = JSONObject().put("sequence", answers).put("activeDay", activeDay).put("activeWordId", "w0")
        val stats = JSONArray().put(JSONObject().put("date", day).put("correct", answers))
        return Dashboard(JSONObject().put("words", words).put("study", study).put("progress", progress)
            .put("dailyStats", stats).put("wordEditingLocked", locked))
    }

    @Test fun loadingFollowsAccountAndDashboardReadiness() {
        assertEquals(AppLanding.Loading, appLanding(false, false, false, true))
        assertEquals(AppLanding.SignIn, appLanding(true, false, false, false))
        assertEquals(AppLanding.Loading, appLanding(true, true, false, true))
        assertEquals(AppLanding.Retry, appLanding(true, true, false, false))
        assertEquals(AppLanding.Ready, appLanding(true, true, true, true))
        assertEquals(AppLanding.Ready, appLanding(true, true, true, false))
    }

    @Test fun startAndContinueRespectTheCurrentStudyDay() {
        assertEquals(TodayStatus.Start, dashboard().todayStatus(null))
        assertEquals(TodayStatus.Start, dashboard(activeDay = "2026-12-24").todayStatus(null))
        assertEquals(TodayStatus.Continue, dashboard(activeDay = day).todayStatus(null))
        assertEquals(TodayStatus.Continue, dashboard(answers = 1).todayStatus(null))
    }

    @Test fun draftTakesPrecedenceForEveryCourse() {
        for (course in Course.entries) {
            assertEquals(TodayStatus.ResumeDraft, dashboard().todayStatus(course))
            assertEquals(TodayStatus.ResumeDraft, dashboard(answers = 3, locked = false).todayStatus(course))
        }
    }

    @Test fun completionEmptyLibraryAndNoDueReviewsHaveSeparateStates() {
        assertEquals(TodayStatus.Empty, dashboard(size = 0, locked = false).todayStatus(null))
        assertEquals(TodayStatus.NoDue, dashboard(locked = false).todayStatus(null))
        assertEquals(TodayStatus.Completed, dashboard(answers = 5, locked = false).todayStatus(null))
    }

    @Test fun crampedAndLargeTextLayoutsStackTheirCards() {
        assertTrue(todaySingleColumn(280f, 1f))
        assertTrue(todaySingleColumn(350f, 1.3f))
        assertTrue(todaySingleColumn(480f, 2f))
        assertFalse(todaySingleColumn(356f, 1f))
        assertFalse(todaySingleColumn(630f, 2f))
    }

    @Test fun serverFreezeMarksYesterdayWithoutAddingStudyActivity() {
        val date = "2026-12-24"
        val study = JSONObject().put("day", day).put("introduced", 0).put("newLimit", 5)
        val response = JSONObject().put("study", study)
            .put("progress", JSONObject().put("sequence", 0))
            .put("frozenStreakDays", JSONArray().put(date)).put("learningStreak", 10)
        val data = Dashboard(response)
        assertTrue(data.daily.yesterdayWasFrozen)
        assertEquals(10, data.daily.streak)
        val frozen = data.recentWeek().single { it.frozen }
        assertEquals(date, frozen.date.toString())
        assertFalse(frozen.active)
        assertEquals(0L, data.totalAnswers)
        assertTrue(data.chartDays().isEmpty())

        val partial = JSONObject().put("study", study)
        assertEquals(setOf(date), DailyProgress.from(partial, data.daily).frozenDays)
        assertFalse(DailyProgress.from(partial.put("frozenStreakDays", JSONArray()), data.daily).yesterdayWasFrozen)
    }

    @Test fun dateUsesTheInterfaceLanguage() {
        assertEquals("25 Aralık, Cuma", todayDateLabel(day, Locale.forLanguageTag("tr")))
        assertEquals("25 December, Friday", todayDateLabel(day, Locale.ENGLISH))
        assertEquals("—", todayDateLabel("", Locale.ENGLISH))
    }
}
