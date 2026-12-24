package com.muhammetemrevatan.vocab

import androidx.compose.runtime.*
import org.json.JSONObject
import java.util.UUID

internal class EnglishDraft {
    var text by mutableStateOf("")
        private set
    var unmatched by mutableStateOf(false)
    val valid get() = text.isNotBlank() && text.toByteArray().size <= 2000
    fun edit(value: String) {
        text = value
        unmatched = false
    }
}

internal class Candidate(row: JSONObject) {
    val id = row.getString("wordId")
    val word = row.getString("word")
    val en = row.getString("en")
    val tr = row.getString("tr")
    val approved = row.getBoolean("approved")
    private val search = listOf(word.searchKey(),en.searchKey(),tr.searchKey())
    fun matchesSearch(key: String) = search.any { key in it }
    fun source() = JSONObject().put("wordId",id)
    fun save(translation: String) = source().put("en",en).put("tr",translation.trim())
}

internal class SentenceLibrary(json: JSONObject) {
    val data = Dashboard(json.getJSONObject("data"))
    val candidates = json.optJSONArray("candidates").objects().map(::Candidate).sortedBy { it.approved }
    val unapproved = candidates.count { !it.approved }
    fun search(text: String,pendingOnly: Boolean): List<Candidate> {
        val term = text.trim().searchKey()
        val source = if (pendingOnly) candidates.subList(0,unapproved) else candidates
        return if (term.isEmpty()) source else source.filter { it.matchesSearch(term) }
    }
}

internal enum class SentenceAction { Check, Evaluate, Incorrect }

internal class SentenceQuestion(val row: JSONObject) {
    val turn = row.getJSONObject("question").optString("turn")
    private val word = row.getJSONObject("question").getJSONObject("word")
    val id = word.getString("id")
    val prompt = word.getString("tr")
    val audio = row.optString("audio")
    var hint by mutableStateOf(row.optString("hint"))
    val draft = EnglishDraft()
    var result by mutableStateOf<Boolean?>(null)
        private set
    var expected by mutableStateOf("")
    var feedback by mutableStateOf("")
    // Replaying the exact request after a network failure retrieves the server receipt.
    private var lastBody: String? = null
    private var requestId = ""
    fun body(action: SentenceAction,tr: Boolean): JSONObject {
        val input = JSONObject().put("wordId",id).put("given",draft.text.trim())
            .put("evaluate",action == SentenceAction.Evaluate).put("finish",action == SentenceAction.Incorrect)
            .put("language",if (tr) "tr" else "en")
        if (turn.isNotEmpty()) input.put("turn",turn)
        val serialized = input.toString()
        if (lastBody != serialized) {
            lastBody = serialized
            requestId = UUID.randomUUID().toString()
        }
        return input.put("requestId",requestId)
    }
    fun save() = JSONObject().put("row",row).put("hint",hint).put("text",draft.text)
        .put("unmatched",draft.unmatched).put("request",requestId).put("body",lastBody)
        .put("correct",result).put("expected",expected).put("feedback",feedback)
    fun restore(saved: JSONObject) {
        hint = saved.optString("hint")
        draft.edit(saved.optString("text"))
        draft.unmatched = saved.optBoolean("unmatched")
        requestId = saved.optString("request")
        lastBody = saved.optString("body")
        if (saved.has("correct")) result = saved.getBoolean("correct")
        expected = saved.optString("expected")
        feedback = saved.optString("feedback")
    }
    fun accept(reply: JSONObject) {
        draft.unmatched = reply.optBoolean("pending")
        if (draft.unmatched) return
        expected = reply.getString("expected")
        feedback = reply.optString("feedback")
        result = reply.getBoolean("correct")
    }
}

internal class SentencePractice(private val vm: Practice) {
    var library by mutableStateOf<SentenceLibrary?>(null)
    var question by mutableStateOf<SentenceQuestion?>(null)
    var complete by mutableStateOf(false)
    val active get() = question != null || complete
    var editing by mutableStateOf<Candidate?>(null)
    var translation by mutableStateOf("")

    suspend fun load(client: Api) {
        val data = vm.io { SentenceLibrary(client.sentences("state")) }
        library = data
        val current = question
        if (current != null && current.result == null && !data.data.matchesTurn(current.id,current.turn)) {
            vm.stopAudio()
            question = null
            vm.changedQuestion()
        }
    }
    fun leave() {
        question = null
        complete = false
        editing = null
        translation = ""
    }
    fun open(item: Candidate) {
        editing = item
        translation = item.tr
    }
    fun prepare(item: Candidate) = vm.courseTask { api ->
        translation = vm.io { api.sentences("prepare",item.source()).getString("tr") }
    }
    fun save(item: Candidate) = vm.courseTask { api ->
        val body = item.save(translation)
        vm.io { api.sentences("save",body) }
        editing = null
        load(api)
        vm.dashboard?.byId?.get(item.id)?.takeIf { it.sentence == item.en }?.let { word ->
            vm.dashboard?.replaceWord(ExampleDraft(item.en,body.getString("tr")).applyTo(word))
        }
    }
    fun next() = vm.courseTask { api ->
        vm.stopAudio()
        val row = vm.io { api.sentences("next",JSONObject()) }
        question = if (row.isNull("question")) null else SentenceQuestion(row)
        complete = question == null
        if (complete) {
            library = null
            load(api)
        }
    }
    fun reveal(q: SentenceQuestion) = vm.courseTask { api ->
        q.hint = vm.io { api.sentences("hint",JSONObject().put("wordId",q.id).put("turn",q.turn)).getString("hint") }
    }
    fun submit(q: SentenceQuestion,action: SentenceAction) = vm.courseTask { api ->
        if (q !== question || q.result != null || vm.speechBusy || !q.draft.valid) return@courseTask
        val body = q.body(action,vm.tr)
        vm.saveBeforeSubmit()
        q.accept(vm.io { api.sentences("answer",body) })
        q.result?.let { vm.playResult(it) }
    }
}
