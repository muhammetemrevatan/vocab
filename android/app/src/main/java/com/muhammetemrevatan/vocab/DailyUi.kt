package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString

@Composable
internal fun Practice.DailyHeader(progress: DailyProgress) {
    val colors = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(progress.remaining?.let { t("$it kelime kaldı","$it words left") } ?: t("Günlük","Daily"),
                Modifier.weight(1f), fontWeight = FontWeight.Bold)
            progress.streak?.let {
                Text(t("Seri · $it gün","Streak · $it days"), color = colors.primary,
                    style = MaterialTheme.typography.labelLarge)
            }
        }
        if (progress.limit > 0) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                LinearProgressIndicator(
                    progress = { (progress.introduced.toFloat() / progress.limit).coerceIn(0f,1f) },
                    modifier = Modifier.weight(1f), trackColor = colors.surfaceVariant
                )
                Text(t("Yeni","New") + " · ${progress.introduced}/${progress.limit}",
                    style = MaterialTheme.typography.labelLarge, color = colors.onSurfaceVariant)
            }
        }
    }
}

@Composable
internal fun Practice.AnswerNotes(info: DailyFeedback) {
    if (info.bonus) Text(t("İlk denemede desteksiz bildin! Bugün bir yeni kelime daha çalışabilirsin.",
        "You got it on your first try without help! One more new word today."), fontWeight = FontWeight.Medium)
    if (info.pairedWrong) Text(t("Yeni kelimenin ilk cevabı yanlış olduğu için iki yön de yanlış kaydedildi.",
        "The first answer to this new word was incorrect, so both directions were marked incorrect."),
        style = MaterialTheme.typography.bodySmall)
    info.retryAfter?.let {
        Text(if (it == 3) t("Yaklaşık 3 cevap sonra tekrar deneyeceksin.","Try again in about 3 answers.")
            else t("Yeterli soru kalırsa $it cevap sonra tekrar deneyeceksin.",
                "If enough questions remain, try again in $it answers."),
            style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
    }
}

@Composable
internal fun Practice.MemoryPanel() {
    val text = memoryDraft
    val enabled = !savingMemory && !loading
    Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(t("Hafıza çağrışımı","Memory cue"), fontWeight = FontWeight.Bold)
            when {
                text != null -> {
                    val size = text.codePointCount(0,text.length)
                    val valid = size <= 240 && '<' !in text && '>' !in text
                    OutlinedTextField(value = text, onValueChange = { memoryDraft = it }, readOnly = savingMemory,
                        modifier = Modifier.fillMaxWidth(), minLines = 2, maxLines = 5, isError = !valid,
                        label = { Text(t("Çağrışımın","Your memory cue")) },
                        supportingText = { Text(if (valid) "$size / 240"
                            else t("En fazla 240 karakter yaz. < ve > kullanma.","Up to 240 characters. Avoid < and >.")) })
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { saveMemory(text) }, enabled = enabled && valid && text.isNotBlank()) {
                            Text(t("Kaydet","Save"))
                        }
                        TextButton(onClick = { memoryDraft = null; memoryError = "" }, enabled = enabled) {
                            Text(t("Vazgeç","Cancel"))
                        }
                    }
                }
                mnemonic.isNotBlank() -> {
                    Text(mnemonic)
                    TextButton(onClick = { memoryDraft = mnemonic }, enabled = enabled) { Text(t("Düzenle","Edit")) }
                }
                else -> {
                    FilledTonalButton(onClick = { saveMemory(null) }, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
                        Text(t("AI ile çağrışım oluştur","Generate a cue with AI"))
                    }
                    TextButton(onClick = { memoryDraft = ""; memoryError = "" }, enabled = enabled,
                        modifier = Modifier.fillMaxWidth()) { Text(t("Kendim yazacağım","Write my own")) }
                }
            }
            if (savingMemory) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (memoryError.isNotEmpty()) Text(memoryError,color = MaterialTheme.colorScheme.error)
        }
    }
}

@Composable
internal fun Practice.SentenceOffer(request: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        OutlinedButton(onClick = request, enabled = !loading, modifier = Modifier.fillMaxWidth()) {
            Text(if (preparingSentence) t("Cümle hazırlanıyor…","Preparing sentence…")
                else t("Cümle desteği ekle","Add sentence support"))
        }
        Text(t("Cümle desteğiyle doğru cevap öğrenme puanına yarım katkı sağlar.",
            "A correct answer with sentence support earns half credit toward your learning score."),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (sentenceError.isNotEmpty()) Text(sentenceError, color = MaterialTheme.colorScheme.error)
    }
}

@Composable
internal fun Practice.Example(sentence: String, word: String, listen: Boolean, play: () -> Unit) {
    val accent = MaterialTheme.colorScheme.primary
    Text(buildAnnotatedString {
        append(sentence)
        if (listen) {
            val index = sentence.indexOf(word,ignoreCase = true)
            if (index >= 0) addStyle(SpanStyle(color = accent,fontWeight = FontWeight.Bold),index,index+word.length)
        }
    },style = MaterialTheme.typography.bodyLarge)
    if (listen) TextButton(onClick = play,enabled = !loading) {
        Text(t("Cümleyi dinle","Listen to sentence"))
    }
}

@Composable
private fun ColumnScope.Metric(label: String, value: String) {
    Row(Modifier.fillMaxWidth(),verticalAlignment = Alignment.CenterVertically) {
        Text(label,Modifier.weight(1f),color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value,fontWeight = FontWeight.Bold)
    }
}

@Composable
internal fun Practice.Summary(data: Dashboard) {
    val today = data.today
    Surface(shape = RoundedCornerShape(22.dp),modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(20.dp),verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(t("Bugünün özeti","Today’s summary"),style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold)
            Text(t("${today.distinct} farklı kelime · ${today.total} cevap",
                "${today.distinct} unique words · ${today.total} answers"), color = MaterialTheme.colorScheme.primary)
            HorizontalDivider()
            Metric(t("Doğru","Correct"),today.correct.toString())
            Metric(t("Yanlış","Incorrect"),today.wrong.toString())
            Metric(t("Başarı","Accuracy"),if (today.total > 0) "${today.percent}%" else "—")
            Metric(t("Yeni kelime","New words"),today.introduced.toString())
            data.tomorrow?.let {
                HorizontalDivider()
                Text(t("Yarın için tahmin","Tomorrow’s forecast"),fontWeight = FontWeight.Bold)
                Text(t("${it.reviews} kelime tekrarı · ${it.newWords} yeni kelime",
                    "${it.reviews} words to review · ${it.newWords} new words"))
                Text(t("Önce tekrarlar gelir. Bu tahmin cevaplarına göre değişebilir.",
                    "Reviews come first. This estimate may change with your answers."),
                    style = MaterialTheme.typography.bodySmall,color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
