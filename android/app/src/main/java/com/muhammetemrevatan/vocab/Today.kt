package com.muhammetemrevatan.vocab

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

internal enum class AppLanding { Loading, SignIn, Retry, Ready }

internal fun appLanding(initialized: Boolean, signedIn: Boolean, hasDashboard: Boolean, loading: Boolean) =
    when {
        !initialized || signedIn && !hasDashboard && loading -> AppLanding.Loading
        !signedIn -> AppLanding.SignIn
        !hasDashboard -> AppLanding.Retry
        else -> AppLanding.Ready
    }

internal enum class TodayStatus { ResumeDraft, Start, Continue, Completed, NoDue, Empty }

internal fun Dashboard.todayStatus(draft: Course?) = when {
    draft != null -> TodayStatus.ResumeDraft
    words.isEmpty() -> TodayStatus.Empty
    locked && (today.total > 0 || hasActiveCard) -> TodayStatus.Continue
    locked -> TodayStatus.Start
    today.total > 0 -> TodayStatus.Completed
    else -> TodayStatus.NoDue
}

internal fun todaySingleColumn(widthDp: Float, fontScale: Float) = widthDp / fontScale < 300f

internal fun todayDateLabel(day: String, locale: Locale): String = runCatching {
    LocalDate.parse(day).format(DateTimeFormatter.ofPattern("d MMMM, EEEE", locale))
}.getOrElse { wordDate(day) }
