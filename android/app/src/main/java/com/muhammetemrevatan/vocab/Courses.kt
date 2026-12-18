package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

enum class Course(val turkish: String, val english: String) {
    Words("Kelimeler","Words"),
    Phrases("Kalıplar","Phrases"),
    Sentences("Cümleler","Sentences"),
    Grammar("Gramer","Grammar")
}

// A completed round already fetched the summary. Grammar returns its latest
// round on each action. Explicit refresh and foreground verification stay live.
internal fun needsExitRefresh(course: Course,summaryLoaded: Boolean,sentenceSummaryLoaded: Boolean) =
    when (course) {
        Course.Words, Course.Phrases -> !summaryLoaded
        Course.Sentences -> !sentenceSummaryLoaded
        Course.Grammar -> false
    }

@Composable private fun CourseTabs(vm: Practice) = with(vm) {
    val colors = MaterialTheme.colorScheme
    BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=4.dp)) {
        val columns = if (maxWidth.value / LocalDensity.current.fontScale >= 328f) 4 else 2
        Surface(shape=Small,color=colors.surface) {
            Column(Modifier.padding(3.dp).selectableGroup()) {
                Course.entries.chunked(columns).forEach { group ->
                    Row(Modifier.fillMaxWidth()) {
                        group.forEach { item ->
                            val chosen = item == course
                            Surface(shape=Small,color=if (chosen) colors.primaryContainer else colors.surface,
                                modifier=Modifier.weight(1f)) {
                                Box(Modifier.selectable(chosen,role=Role.Tab,enabled=!loading,
                                    onClick={ if (!chosen) selectCourse(item) })
                                    .heightIn(min=48.dp).padding(horizontal=3.dp,vertical=6.dp),
                                    contentAlignment=Alignment.Center) {
                                    Text(t(item.turkish,item.english),style=MaterialTheme.typography.labelLarge,
                                        textAlign=TextAlign.Center,fontWeight=if(chosen) FontWeight.Bold else FontWeight.Medium,
                                        color=if(chosen) colors.onPrimaryContainer else colors.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable internal fun CoursePage(vm: Practice, words: Dashboard, stats: Boolean, state: androidx.compose.runtime.saveable.SaveableStateHolder) = with(vm) {
    Column(Modifier.fillMaxSize()) {
        CourseTabs(vm)
        state.SaveableStateProvider(course.name + if (stats) "-stats" else "-home") {
            when (course) {
                Course.Words -> if (stats) Stats(vm,words) else Home(vm,words)
                Course.Grammar -> grammar.options?.let { GrammarHome(vm,it,stats) } ?: CourseRetry(vm)
                Course.Sentences -> sentences.library?.let {
                    if (stats) CourseStats(vm,it.data) else SentenceHome(vm,it)
                } ?: CourseRetry(vm)
                Course.Phrases -> phrases?.let {
                    if (stats) CourseStats(vm,it) else PhraseHome(vm,it)
                } ?: CourseRetry(vm)
            }
        }
    }
}

@Composable internal fun CourseRetry(vm: Practice) = with(vm) {
    if (!loading) Page { Primary(t("Yeniden dene","Try again")) { selectCourse(course) } }
}

@Composable internal fun CourseSummary(vm: Practice,d: Dashboard) = with(vm) {
    val today = d.today
    Panel {
        Eyebrow(t("Bugün","Today") + " · " + wordDate(d.date))
        Title(t("${today.correct} doğru · ${today.wrong} yanlış","${today.correct} correct · ${today.wrong} incorrect"),22)
        Note(t("${d.daily.introduced} yeni · Günlük limit ${d.daily.limit}",
            "${d.daily.introduced} new · Daily limit ${d.daily.limit}"))
        LinearProgressIndicator(progress={ d.studied.toFloat() / d.words.size.coerceAtLeast(1) }, modifier=Modifier.fillMaxWidth())
        Text(t("Çalışılan","Studied") + "  ${d.studied} / ${d.words.size}")
    }
}

@Composable private fun PhraseHome(vm: Practice,d: Dashboard) = with(vm) {
    Page {
        Title(t("Kalıp çalışması","Phrase practice"))
        CourseSummary(vm,d)
        Panel {
            val directions = listOf(t("Karışık","Mixed"),"EN → TR","TR → EN")
            Choice(t("Soru yönü","Direction"),directions[direction.ordinal],directions) {
                if (!loading) direction = Direction.entries[it]
            }
            Primary(t("Kalıplara çalış","Practise phrases"),!loading) { start(Mode.Phrase) }
            Note(t("İpucu çeviriyi ve örneği gösterir. Kalıpların kendi tekrar planı vardır.",
                "Hints reveal the translation and example. Phrases have their own review schedule."))
        }
        TextButton(onClick={ tab=2 }) { Text(t("Kalıp istatistikleri","Phrase statistics")) }
    }
}

@Composable internal fun CourseStats(vm: Practice,d: Dashboard) = with(vm) {
    var selected by remember(d) { mutableStateOf<Day?>(null) }
    LazyColumn(contentPadding=PaddingValues(20.dp,10.dp,20.dp,24.dp),verticalArrangement=Arrangement.spacedBy(14.dp)) {
        item { Title(t(course.turkish,course.english)) }
        item { CourseSummary(vm,d) }
        if (d.days.isNotEmpty()) {
            item { AccuracyChart(vm,d) { selected = it } }
            if (course == Course.Phrases) item { DirectionPanel(vm,d) }
            item { Eyebrow(t("Geçmiş","History")) }
            items(d.days,key={it.date}) { day ->
                Surface(onClick={selected=day},shape=Small,modifier=Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                        Text(wordDate(day.date) + "    ·    ${day.percent}%")
                        Note(t("${day.total} cevap · ${day.introduced} yeni · ${day.hints} ipucu",
                            "${day.total} answers · ${day.introduced} new · ${day.hints} hints"))
                    }
                }
            }
        } else item { Note(t("Henüz cevap yok.","No answers yet.")) }
    }
    selected?.let { day ->
        AlertDialog(onDismissRequest={selected=null}, title={Text(wordDate(day.date))},
            text={Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                Text(t("${day.correct} doğru · ${day.wrong} yanlış","${day.correct} correct · ${day.wrong} incorrect"))
                Eyebrow(t("Yeni","New") + " · " + day.introduced)
                day.newWords.forEach { row -> Text(row.en); Note(row.tr); HorizontalDivider() }
            }},confirmButton={TextButton(onClick={selected=null}) { Text(t("Kapat","Close")) }})
    }
}
