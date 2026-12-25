package com.muhammetemrevatan.vocab

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

internal fun nextReminder(now: ZonedDateTime, time: LocalTime): Instant {
    val scheduled = now.toLocalDate().atTime(time).atZone(now.zone)
    return if (scheduled.isAfter(now)) scheduled.toInstant()
    else now.toLocalDate().plusDays(1).atTime(time).atZone(now.zone).toInstant()
}

internal fun reminderIsCurrent(now: ZonedDateTime, scheduled: Instant): Boolean {
    val scheduledHere = scheduled.atZone(now.zone)
    val delay = Duration.between(scheduled, now.toInstant())
    return scheduledHere.toLocalDate() == now.toLocalDate() &&
        !delay.isNegative && delay < Duration.ofHours(2)
}

internal data class ReminderStatus(val day: LocalDate, val pending: Boolean) {
    fun shouldNotify(lastStudyDay: String?, lastLocalDay: String?, localDay: LocalDate) =
        pending && day.toString() != lastStudyDay && localDay.toString() != lastLocalDay
}
