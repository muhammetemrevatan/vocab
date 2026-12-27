package com.muhammetemrevatan.vocab

import org.json.JSONObject
import java.time.LocalDate

// The current card has already been removed from the queue.
internal fun roundRemaining(queued: Int, hasCard: Boolean, answered: Boolean) =
    queued + if (hasCard && !answered) 1 else 0

internal data class ActivityDay(val date: LocalDate, val active: Boolean, val frozen: Boolean)

internal fun Dashboard.recentWeek(): List<ActivityDay> {
    val end = runCatching { LocalDate.parse(date) }.getOrNull() ?: return emptyList()
    val active = days.filter { it.total > 0 }.mapTo(mutableSetOf()) { it.date }
    return (6L downTo 0L).map { offset ->
        val day = end.minusDays(offset)
        val key = day.toString()
        ActivityDay(day, key in active, key in daily.frozenDays && key !in active)
    }
}

data class Forecast(val reviews: Int, val newWords: Int)

// /next omits the streak. /answer only sends it on the first answer of the day.
data class DailyProgress(
    val day: String,
    val remaining: Int?,
    val introduced: Int,
    val limit: Int,
    val streak: Int?,
    val frozenDays: Set<String> = emptySet()
) {
    val yesterdayWasFrozen get() = frozenDays.isNotEmpty() && runCatching {
        LocalDate.parse(day).minusDays(1).toString() in frozenDays
    }.getOrDefault(false)

    companion object {
        fun from(data: JSONObject, previous: DailyProgress? = null): DailyProgress {
            val study = data.getJSONObject("study")
            val day = study.getString("day")
            val prior = previous?.takeIf { it.day == day }
            val frozen = data.optJSONArray("frozenStreakDays")?.let { dates ->
                (0 until dates.length()).mapTo(mutableSetOf(), dates::getString)
            }
            return DailyProgress(
                day, data.optJSONObject("practice")?.getInt("remaining") ?: prior?.remaining,
                study.getInt("introduced"), study.getInt("newLimit"),
                if (data.isNull("learningStreak")) prior?.streak else data.getInt("learningStreak"),
                frozen ?: previous?.frozenDays.orEmpty()
            )
        }
    }
}

class DailyFeedback(reply: JSONObject) {
    private val word = reply.optJSONObject("word")
    val bonus = word?.optBoolean("knownOnFirstAnswer") == true && word.optInt("asked") == 1
    val pairedWrong = reply.optBoolean("pairedWrong")
    val retryAfter = reply.optInt("smartGap").takeIf { it > 0 }
}

fun Word.mnemonicBody(text: String?): JSONObject = JSONObject().apply {
    put("en",en)
    put("tr",tr)
    // Omitting text requests AI generation. Never send an empty draft as an AI request.
    if (text != null) put("text",text.trim().also { require(it.isNotEmpty()) })
}

data class SentenceSupport(val index: Int, val sentence: String, val meanings: String) {
    companion object {
        fun choose(pack: JSONObject, english: String): SentenceSupport {
            require(pack.getString("word") == english)
            val examples = pack.getJSONArray("examples")
            val index = (0 until examples.length()).random()
            val item = examples.getJSONObject(index)
            val sentence = item.getString("sentence")
            val meanings = item.getJSONArray("meanings")
            require(sentence.isNotBlank() && meanings.length() > 0)
            return SentenceSupport(index,sentence,(0 until meanings.length()).joinToString(" / ") { meanings.getString(it) })
        }
    }
}
