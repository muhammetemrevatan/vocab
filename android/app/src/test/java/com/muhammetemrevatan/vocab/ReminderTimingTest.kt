package com.muhammetemrevatan.vocab

import org.junit.Assert.*
import org.junit.Test
import java.time.Duration
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

class ReminderTimingTest {
    private val evening = LocalTime.of(19, 30)
    private val before = ZonedDateTime.parse("2026-12-23T17:00:00+03:00[Europe/Istanbul]")

    @Test fun schedulesTheSelectedLocalTimeAndMovesToTomorrowAfterItPasses() {
        val scheduled = nextReminder(before, evening)
        assertEquals("2026-12-23T16:30:00Z", scheduled.toString())
        assertEquals("2026-12-24T16:30:00Z", nextReminder(before.plusHours(3), evening).toString())
        val inBerlin = before.withZoneSameInstant(java.time.ZoneId.of("Europe/Berlin"))
        assertEquals("2026-12-23T18:30:00Z", nextReminder(inBerlin, evening).toString())
    }

    @Test fun adjustsForTheMissingHourWithoutShiftingFutureDays() {
        val beforeChange = ZonedDateTime.parse("2026-03-29T00:00:00+01:00[Europe/Berlin]")
        val twoThirty = LocalTime.of(2, 30)
        assertEquals("2026-03-29T01:30:00Z", nextReminder(beforeChange, twoThirty).toString())
        assertEquals("2026-03-30T00:30:00Z", nextReminder(beforeChange.plusHours(7), twoThirty).toString())
    }

    @Test fun neverDeliversBeforeTheTimeOrAsACatchUpOnAnotherDay() {
        val scheduled = nextReminder(before, evening)
        assertFalse(reminderIsCurrent(before, scheduled))
        assertTrue(reminderIsCurrent(scheduled.atZone(before.zone).plusMinutes(20), scheduled))
        assertFalse(reminderIsCurrent(scheduled.atZone(before.zone).plus(Duration.ofHours(2)), scheduled))
        val late = nextReminder(before, LocalTime.of(23, 55))
        assertFalse(reminderIsCurrent(late.atZone(before.zone).plusMinutes(6), late))
    }

    @Test fun onlyPendingWorkCanNotifyOncePerLocalAndStudyDay() {
        val studyDay = LocalDate.parse("2026-12-24")
        val deviceDay = studyDay.minusDays(1)
        val pending = ReminderStatus(studyDay, true)
        assertTrue(pending.shouldNotify(null, null, deviceDay))
        assertFalse(pending.shouldNotify(studyDay.toString(), null, deviceDay))
        assertFalse(pending.shouldNotify(null, deviceDay.toString(), deviceDay))
        assertFalse(pending.copy(pending = false).shouldNotify(null, null, deviceDay))
        assertTrue(pending.shouldNotify(studyDay.minusDays(1).toString(), deviceDay.minusDays(1).toString(), deviceDay))
    }
}
