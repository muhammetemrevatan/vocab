package com.muhammetemrevatan.vocab

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.*

@Composable internal fun SentenceHome(vm: Practice, library: SentenceLibrary) = with(vm) {
    val flow = sentences
    var search by rememberSaveable { mutableStateOf("") }
    var pendingOnly by rememberSaveable { mutableStateOf(false) }
    val listState = rememberLazyListState()
    val rows = remember(library,search,pendingOnly) { library.search(search,pendingOnly) }
    LazyColumn(state=listState,contentPadding=PaddingValues(20.dp,10.dp,20.dp,24.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
        item { Title(t("Cümle çalışması","Sentence practice")) }
        item { CourseSummary(vm,library.data) }
        item {
            Primary(t("Cümlelere çalış","Practise sentences"),!loading && library.data.words.isNotEmpty()) { flow.next() }
        }
        item {
            Title(t("Örneklerim","My examples"),22)
            Note(t("Çalıştığın kelimelerin örnekleri burada. Türkçe çevirisi onaylananlar çalışmaya katılır.",
                "Examples from studied words appear here. Approve a Turkish translation to include it in practice."))
        }
        if (library.candidates.isNotEmpty()) item {
            Column(Modifier.fillMaxWidth()) {
                OutlinedTextField(search,{search=it;listState.requestScrollToItem(0)},singleLine=true,modifier=Modifier.fillMaxWidth(),
                    label={Text(t("Örneklerde ara","Search examples"))})
                FilterChip(selected=pendingOnly,onClick={
                    pendingOnly=!pendingOnly
                    listState.requestScrollToItem(0)
                },label={Text(t("Onay bekleyenler","Awaiting approval") + " · " + library.unapproved)})
            }
        }
        items(rows,key={it.id}) { item ->
            Surface(onClick={flow.open(item)},enabled=!loading,shape=Small,modifier=Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                    Eyebrow(item.word)
                    Text(item.en)
                    if (item.tr.isNotBlank()) Note(item.tr)
                    Text(if (item.approved) t("Onaylandı · Düzenle","Approved · Edit")
                        else t("Çeviriyi onayla","Review translation"),color=MaterialTheme.colorScheme.primary)
                }
            }
        }
        if (rows.isEmpty()) item { Note(t("Gösterilecek örnek yok.","No examples to show.")) }
    }
    flow.editing?.let { item ->
        AlertDialog(onDismissRequest={if(!loading) flow.editing=null},
            title={ Text(item.word) },text={
                Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                    Text(item.en)
                    OutlinedTextField(flow.translation,{flow.translation=it},enabled=!loading,
                        label={Text(t("Türkçe çeviri","Turkish translation"))})
                    if (!item.approved) TextButton(onClick={flow.prepare(item)},enabled=!loading) {
                        Text(t("AI ile çeviri öner","Suggest with AI"))
                    }
                    if (item.approved) Note(t("Çeviriyi değiştirmek bu cümlenin tekrarını başlatır.",
                        "Changing the translation restarts reviews for this sentence."))
                    if (loading) LinearProgressIndicator()
                    if (error.isNotBlank()) Text(error,color=MaterialTheme.colorScheme.error)
                }
            },confirmButton={TextButton(onClick={flow.save(item)},
                enabled=!loading && flow.translation.isNotBlank() && flow.translation.toByteArray().size<=2000) {
                Text(t("Onayla ve kaydet","Approve and save"))
            }},dismissButton={TextButton(onClick={flow.editing=null},enabled=!loading) { Text(t("Vazgeç","Cancel")) }})
    }
}

@Composable internal fun EnglishInput(vm: Practice,player: Pronunciation,draft: EnglishDraft) = with(vm) {
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    var holdPermission by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok && !holdPermission) record()
        if (!ok) error = t("Mikrofon izni kapalı. Yazarak devam edebilirsin.","Microphone permission denied. You can still type.")
    }
    fun allowed() = context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
    fun requestPermission(hold: Boolean) {
        holdPermission = hold
        permission.launch(Manifest.permission.RECORD_AUDIO)
    }
    fun holdToSpeak(): ((Boolean) -> Unit)? {
        if (speechBusy) return null
        if (!allowed()) {
            requestPermission(hold = true)
            return null
        }
        player.stop()
        return beginMicHold()
    }
    val hold = micControl == MicControl.Hold
    OutlinedTextField(draft.text, { if (!speechBusy) draft.edit(it) }, modifier=Modifier.fillMaxWidth(), minLines=2,
        enabled=!loading && (hold || !speechBusy),label={Text(t("İngilizce cümle","English sentence"))},
        isError=draft.text.isNotBlank() && !draft.valid)
    if (dashboard?.speech == true) {
        val micEnabled = !loading && (!speechBusy || micPhase == MicPhase.Listening)
        FilledTonalButton(onClick = {
            player.stop()
            focus.clearFocus()
            if (allowed()) record() else requestPermission(hold = false)
        }, enabled = micEnabled, modifier = Modifier.fillMaxWidth().holdToRecord(hold, micEnabled, ::holdToSpeak)) {
            Text(when {
                speechBusy -> audioStatus
                hold -> t("İngilizce konuşmak için basılı tut", "Hold to speak English")
                else -> t("İngilizce söyle", "Speak English")
            })
        }
        Note(t("Sesini Cloudflare yazıya çevirir. Göndermeden önce düzenleyebilirsin.",
            "Cloudflare transcribes your audio. You can edit it before submitting."))
    }
}

@Composable internal fun ResultBanner(vm: Practice,correct: Boolean) = with(vm) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(correct) {
        val cue = answerFeedback.take()
        if (cue != null && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))
            withContext(Dispatchers.IO) { AnswerCue.play(cue) }
    }
    Surface(shape=Small,color=if (correct) androidx.compose.ui.graphics.Color(if(dark) 0xff14372f else 0xffdbf7e9)
        else MaterialTheme.colorScheme.errorContainer,modifier=Modifier.fillMaxWidth()) {
        Text(if (correct) t("✓ Doğru!","✓ Correct!") else t("✕ Yanlış","✕ Incorrect"),Modifier.padding(14.dp))
    }
}

@Composable internal fun SentenceSession(vm: Practice,player: Pronunciation) = with(vm) {
    val flow = sentences
    val q = flow.question
    val scope = rememberCoroutineScope()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(q) { onDispose { player.stop(); stopAudio() } }
    if (q == null) {
        Page {
            Title(t("Cümle çalışması tamamlandı","Sentence practice complete"))
            flow.library?.let { CourseSummary(vm,it.data) }
            Primary(t("İstatistikler","Statistics"),!loading) { home(2) }
            TextButton(onClick={home()}) { Text(t("Ana sayfa","Back to home")) }
        }
    } else key(q) {
        LaunchedEffect(q) {
            if (q.result == null && q.draft.text.isBlank() && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) player.say(q.audio)
        }
        Page {
            Eyebrow(t("Cümleler · Türkçe → İngilizce","Sentences · Turkish → English"))
            val ready = !loading && !speechBusy
            Panel {
                Title(q.prompt,24)
                Row {
                    TextButton(onClick={scope.launch { player.say(q.audio) }},enabled=ready) { Text(t("Dinle","Listen")) }
                    if (q.result == null && q.hint.isBlank()) TextButton(onClick={flow.reveal(q)},enabled=ready) {
                        Text(t("Cevabı göster","Show answer"))
                    }
                }
                if (q.result == null) {
                    if (q.hint.isNotBlank()) {
                        Text(q.hint)
                        Note(t("Bu cevap destekli sayılacak.","This counts as a hint."))
                    }
                    EnglishInput(vm,player,q.draft)
                    if (!q.draft.unmatched) Primary(t("Kontrol et","Check answer"),ready && q.draft.valid) {
                        flow.submit(q,SentenceAction.Check)
                    } else {
                        Note(t("Örnekle eşleşmedi. Henüz kaydedilmedi. Cevabını düzeltebilirsin.",
                            "No match yet. Nothing saved. You can edit your answer."))
                        Primary(t("AI ile değerlendir","Evaluate with AI"),ready) { flow.submit(q,SentenceAction.Evaluate) }
                        OutlinedButton(onClick={flow.submit(q,SentenceAction.Incorrect)},enabled=ready) {
                            Text(t("Yanlış olarak kaydet","Mark incorrect"))
                        }
                    }
                } else {
                    ResultBanner(vm,q.result == true)
                    Note(q.draft.text)
                    Eyebrow(t("Örnek","Example"))
                    Text(q.expected)
                    if (q.feedback.isNotBlank()) Note(q.feedback)
                    Primary(t("Sonraki cümle","Next sentence"),ready) { flow.next() }
                }
            }
        }
    }
}
