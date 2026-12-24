package com.muhammetemrevatan.vocab

import androidx.compose.runtime.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal class Tense(row: JSONObject) {
    val id = row.getString("id")
    val name = row.getString("name")
    val formula = row.getString("formula")
    val en = row.getString("ruleEn")
    val tr = row.getString("ruleTr")
}

internal class GrammarOptions(row: JSONObject) {
    val tenses = row.getJSONArray("tenses").objects().map(::Tense)
    val ids = tenses.map { it.id }
    val eligible = row.getInt("eligibleWords")
    val max = row.getInt("maxCount")
    fun allowed(selected: Set<String>,count: Int) = eligible > 0 && count in 1..max &&
        selected.isNotEmpty() && ids.containsAll(selected)
}

internal class GrammarRequest {
    private var previous: String? = null
    private var id = ""
    private fun withRequestId(body: JSONObject): JSONObject {
        val key = body.toString()
        if (previous != key) {
            id = UUID.randomUUID().toString()
            previous = key
        }
        return body.put("requestId",id)
    }
    fun save() = JSONObject().put("previous",previous).put("id",id)
    fun restore(data: JSONObject) {
        previous = data.optString("previous")
        id = data.optString("id")
    }
    fun clear() { previous = null }
    fun start(selected: Set<String>,count: Int,beginner: Boolean) = withRequestId(JSONObject()
        .put("difficulty",if (beginner) "beginner" else "normal")
        .put("count",count).put("tenses",JSONArray(selected.sorted())))
    fun answer(round: GrammarRound,tr: Boolean) = withRequestId(round.identifiers()
        .put("given",requireNotNull(round.draft).text.trim())
        .put("language",if (tr) "tr" else "en"))
}

internal class GrammarResult(row: JSONObject) {
    val correct = row.getBoolean("correct")
    val given = row.getString("given")
    val expected = row.getString("expected")
    val tense = row.getString("tense")
    val formula = row.optString("formula")
    val rule = row.optString("rule")
    val explanation = row.getString("explanation")
}

internal class GrammarRound(row: JSONObject, previous: GrammarRound? = null) {
    val id = row.getString("id")
    val beginner = row.optString("difficulty") == "beginner"
    val total = row.getInt("total")
    val position = row.getInt("position")
    val answered = row.getInt("answered")
    val correct = row.getInt("correct")
    val incorrect = row.getInt("incorrect")
    val complete = row.getBoolean("completed")
    private val question = if (complete) null else row.getJSONObject("question")
    val questionId = question?.getString("id")
    val prompt = question?.getString("tr")
    val result = row.optJSONObject("result")?.let(::GrammarResult)
    val draft: EnglishDraft? = if (complete || result != null) null else previous?.takeIf {
        it.id == id && it.questionId == questionId
    }?.draft ?: EnglishDraft()
    fun identifiers() = JSONObject().put("sessionId",id).put("questionId",requireNotNull(questionId))
}

internal class GrammarPractice(private val vm: Practice) {
    var options by mutableStateOf<GrammarOptions?>(null)
        private set
    var session by mutableStateOf<GrammarRound?>(null)
        private set
    var active by mutableStateOf(false)
    var beginner by mutableStateOf(false)
    var selected by mutableStateOf(setOf("present_simple","present_continuous"))
    var count by mutableIntStateOf(5)
    private val startRequest = GrammarRequest()
    private val answerRequest = GrammarRequest()

    fun saveDraft(round: GrammarRound) = JSONObject().put("session",round.id)
        .put("question",round.questionId).put("text",round.draft?.text).put("request",answerRequest.save())
    fun restoreDraft(saved: JSONObject): Boolean {
        val round = session ?: return false
        if (saved.optString("session") != round.id) return false
        if (round.questionId == saved.optString("question") && round.draft != null) {
            round.draft.edit(saved.optString("text"))
            answerRequest.restore(saved.getJSONObject("request"))
        }
        active = true
        return true
    }

    suspend fun load(client: Api) {
        val row = vm.io { client.grammar("state") }
        val config = GrammarOptions(row)
        val latest = row.optJSONObject("session")?.let { GrammarRound(it,session) }
        if (options == null) beginner = latest?.beginner == true
        selected = selected.intersect(config.ids.toSet())
        count = count.coerceIn(1,config.max)
        options = config
        session = latest
        if (latest == null) active = false
    }

    fun start() = vm.courseTask { client ->
        if (options?.allowed(selected,count) != true || active) return@courseTask
        val body = startRequest.start(selected,count,beginner)
        session = vm.io { GrammarRound(client.grammar("start",body)) }
        startRequest.clear()
        active = true
    }
    fun answer(round: GrammarRound) = vm.courseTask { client ->
        if (session !== round || round.draft?.valid != true || vm.speechBusy) return@courseTask
        val body = answerRequest.answer(round,vm.tr)
        vm.saveBeforeSubmit()
        val updated = vm.io { GrammarRound(client.grammar("answer",body)) }
        session = updated
        updated.result?.let { vm.playResult(it.correct) }
    }
    fun next(round: GrammarRound) = vm.courseTask { client ->
        if (session !== round || round.result == null || round.complete) return@courseTask
        session = vm.io { GrammarRound(client.grammar("next",round.identifiers())) }
    }
}
