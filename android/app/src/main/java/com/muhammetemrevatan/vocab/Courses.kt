package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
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

@Composable internal fun CoursePage(vm: Practice, words: Dashboard, stats: Boolean) = with(vm) {
    Column(Modifier.fillMaxSize()) {
        val choices = Course.entries
        val labels = choices.map { t(it.turkish,it.english) }
        Box(Modifier.padding(horizontal=20.dp,vertical=4.dp)) {
            Choice(if (stats) t("İstatistik","Statistics") else t("Çalışma","Practice"),
                t(course.turkish,course.english),labels) { if (!loading) selectCourse(choices[it]) }
        }
        key(course,stats) {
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
