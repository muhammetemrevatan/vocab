package com.muhammetemrevatan.vocab

import org.json.JSONObject

// Persist IDs and text only. The account's current library supplies the word on restore.
internal fun CardData.checkpoint(mode: Mode,answer: String,hint: Boolean,pending: Attempt?,support: SentenceSupport?): JSONObject =
    JSONObject().put("mode",mode.name).put("id",word.id).put("day",day).put("seq",sequence)
        .put("direction",direction.name).put("turn",turn).put("text",answer).put("hint",hint)
        .put("context",contextEligible).put("example",canEditExample)
        .put("support",support?.let { JSONObject().put("index",it.index).put("text",it.sentence).put("meanings",it.meanings) })
        .put("request",pending?.let { JSONObject().put("id",it.id).put("automatic",it.automatic)
            .put("spelling",it.checkSpelling).put("given",it.text).put("hint",it.hint) })

internal class SavedCard(val json: JSONObject) {
    val mode = Mode.valueOf(json.getString("mode"))
    val text = json.getString("text")
    val hint = json.getBoolean("hint")
    val support = json.optJSONObject("support")?.let {
        SentenceSupport(it.getInt("index"),it.getString("text"),it.getString("meanings"))
    }
    fun restore(data: Dashboard): CardData? {
        val word = data.byId[json.getString("id")] ?: return null
        val card = CardData(word,Direction.valueOf(json.getString("direction")),json.getString("day"),
            json.getInt("seq"),json.optBoolean("context"),json.optBoolean("example"),json.optString("turn"))
        if (mode == Mode.Hard || mode == Mode.Extra) return card
        // A retry can retrieve the server receipt after an interrupted response.
        // The turn is checked on the server before any new write.
        if (json.has("request") && card.turn.isNotBlank()) return card
        if (json.has("result") && card.day == data.date && json.optInt("after") == data.sequence) return card
        return card.takeIf { data.active(it) }
    }
    fun retry(card: CardData) = json.optJSONObject("request")?.let {
        Attempt(card,it.getString("given"),it.getBoolean("hint"),it.getBoolean("automatic"),
            it.getBoolean("spelling"),it.getString("id"),support)
    }
}

internal fun draftCourse(json: JSONObject) = Course.valueOf(json.getString("course"))
