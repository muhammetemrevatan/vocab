package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@Composable private fun RoundSummary(vm: Practice,round: GrammarRound) = with(vm) {
    Panel {
        Eyebrow(if (round.beginner) t("Başlangıç","Beginner") else "Normal")
        Title(t("${round.answered} / ${round.total} cevaplandı","${round.answered} / ${round.total} answered"),22)
        LinearProgressIndicator(progress={round.answered.toFloat()/round.total.coerceAtLeast(1)},modifier=Modifier.fillMaxWidth())
        Text(t("${round.correct} doğru · ${round.incorrect} yanlış","${round.correct} correct · ${round.incorrect} incorrect"))
    }
}

@Composable internal fun GrammarHome(vm: Practice,options: GrammarOptions,stats: Boolean) = with(vm) {
    val flow = grammar
    val round = flow.session
    var confirm by remember { mutableStateOf(false) }
    var expanded by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
    Page {
        Title(if (stats) t("Gramer · Son tur","Grammar · Last round") else t("Gramer çalışması","Grammar practice"))
        if (round != null) {
            RoundSummary(vm,round)
            if (!round.complete) Primary(t("Son tura devam et","Resume round"), !loading) { flow.active=true }
        } else if (stats) Note(t("Henüz gramer turun yok.","No grammar rounds yet."))
        if (stats) {
            Note(t("Gramer turu diğer çalışmaların puanını veya tekrar tarihlerini değiştirmez.",
                "Grammar rounds leave other scores and review dates unchanged."))
            OutlinedButton(onClick={tab=0},enabled=!loading) { Text(t("Tur ayarla","Set up a round")) }
            return@Page
        }
        if (options.eligible < 1) {
            Note(t("Önce en az bir kelime çalış. Sorular çalıştığın kelimelerden hazırlanır.",
                "Study at least one word first. Questions use your studied vocabulary."))
            Primary(t("Kelime çalışmasına git","Go to words"), !loading) { selectCourse(Course.Words) }
            return@Page
        }
        Eyebrow(t("Yeni tur · ${options.eligible} uygun kelime","New round · ${options.eligible} eligible words"))
        Panel {
            val levels = listOf(t("Başlangıç","Beginner"),"Normal")
            Choice(t("Seviye","Level"),levels[if(flow.beginner) 0 else 1],levels) {
                if (!loading) flow.beginner = it == 0
            }
            if (flow.beginner) Note(t("AI daha kolay kelimeler ve kısa cümleler seçer.",
                "AI favours simpler vocabulary and shorter sentences."))
            val counts = (1..options.max).map { it.toString() }
            Choice(t("Soru sayısı","Questions"),flow.count.toString(),counts) {
                if (!loading) flow.count = it + 1
            }
        }
        Panel {
            Title(t("Zamanlar","Tenses") + " · ${flow.selected.size}/${options.tenses.size}",22)
            val showChoices = expanded || flow.selected.isEmpty()
            if (!showChoices) {
                Note(options.tenses.filter { it.id in flow.selected }.joinToString(" · ") { it.name.removeSuffix(" Tense") })
            }
            OutlinedButton(onClick={expanded=!expanded},modifier=Modifier.fillMaxWidth(),
                enabled=!loading && flow.selected.isNotEmpty()) {
                Text(if (showChoices) t("Listeyi kapat","Collapse list") else t("Zamanları değiştir","Change tenses"))
            }
            if (showChoices) Row {
                TextButton(onClick={flow.selected=options.ids.toSet()},enabled=!loading) { Text(t("Tümünü seç","Select all")) }
                TextButton(onClick={flow.selected=emptySet()},enabled=!loading) { Text(t("Temizle","Clear")) }
            }
            if (showChoices) options.tenses.forEach { tense ->
                val checked = tense.id in flow.selected
                Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(checked,enabled=!loading,role=Role.Checkbox) {
                    expanded = true
                    flow.selected = if (it) flow.selected + tense.id else flow.selected - tense.id
                },verticalAlignment=Alignment.CenterVertically) {
                    Checkbox(checked,onCheckedChange=null,enabled=!loading)
                    Spacer(Modifier.width(12.dp))
                    Text(tense.name)
                }
            }
            if (flow.selected.isEmpty()) Note(t("En az bir zaman seç.","Select at least one tense."))
            if (flow.count < flow.selected.size) Note(t("Bu turda seçtiklerinin bir kısmı rastgele sorulur.",
                "A random subset of your selection will appear."))
        }
        Note(t("AI cümleleri oluşturur ve cevaplarını değerlendirir. Değerlendirme hata içerebilir.",
            "AI creates and checks these sentences. Feedback may contain mistakes."))
        Primary(if (loading) t("Hazırlanıyor…","Preparing…") else t("AI ile tur oluştur","Create round with AI"),
            !loading && options.allowed(flow.selected,flow.count)) {
            if (round != null && !round.complete) confirm=true else flow.start()
        }
    }
    if (confirm) AlertDialog(onDismissRequest={confirm=false},title={Text(t("Yeni tur açılsın mı?","Start a new round?"))},
        text={Text(t("Devam eden turun yerine yeni tur açılacak.","A new round will replace the unfinished one."))},
        confirmButton={TextButton(onClick={confirm=false;flow.start()},enabled=!loading){Text(t("Başlat","Start"))}},
        dismissButton={TextButton(onClick={confirm=false}){Text(t("Vazgeç","Cancel"))}})
}

@Composable internal fun GrammarSessionPage(vm: Practice,player: Pronunciation) = with(vm) {
    val flow = grammar
    val round = flow.session ?: return@with
    val scope = rememberCoroutineScope()
    DisposableEffect(round.id,round.questionId) { onDispose { player.stop(); stopAudio() } }
    key(round.id,round.questionId,round.result != null,round.complete) {
        Page {
            if (round.complete) {
                Title(t("Gramer turu tamamlandı","Grammar round complete"))
                RoundSummary(vm,round)
                Note(t("Diğer tekrar planların değişmedi.","Your other review schedules are unchanged."))
                Primary(t("Yeni tur ayarla","Set up a new round"), !loading) { home() }
                return@Page
            }
            Eyebrow(t("Gramer · Soru","Grammar · Question") + " ${round.position} / ${round.total}")
            LinearProgressIndicator(progress={round.answered.toFloat()/round.total.coerceAtLeast(1)},modifier=Modifier.fillMaxWidth())
            Panel {
                Eyebrow(t("Türkçe → İngilizce","Turkish → English"))
                Title(round.prompt.orEmpty(),24)
                val reply = round.result
                if (reply == null) {
                    val draft = requireNotNull(round.draft)
                    EnglishInput(vm,player,draft)
                    Primary(if (loading) t("Kontrol ediliyor…","Checking…") else t("AI ile kontrol et","Check with AI"),
                        !loading && !speechBusy && draft.valid) { flow.answer(round) }
                } else {
                    ResultBanner(vm,reply.correct)
                    Eyebrow(t("Senin cevabın","Your answer"))
                    Text(reply.given)
                    Eyebrow(t("Doğru örnek","Reference answer"))
                    Text(reply.expected)
                    TextButton(onClick={scope.launch { player.say(reply.expected) }}) { Text(t("Dinle","Listen")) }
                    HorizontalDivider()
                    Title(reply.tense,21)
                    if (reply.formula.isNotBlank()) Text(reply.formula,color=MaterialTheme.colorScheme.primary)
                    if (reply.rule.isNotBlank()) Note(reply.rule)
                    if (!tr) Note("Grammar feedback is in Turkish.")
                    Text(reply.explanation)
                    Primary(if (round.position == round.total) t("Tur özetini gör","View round summary")
                        else t("Sonraki soru","Next question"), !loading) { flow.next(round) }
                }
            }
        }
    }
}
