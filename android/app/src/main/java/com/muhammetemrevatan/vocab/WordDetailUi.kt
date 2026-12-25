package com.muhammetemrevatan.vocab

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@Composable internal fun WordDetailPage(vm: Practice, data: Dashboard, id: String, player: Pronunciation) = with(vm) {
    val word = data.byId[id]
    val detail = remember(data, word) { data.wordDetail(id) }
    if (detail == null) {
        Page {
            DetailHeading(t("Kelime listende yok", "Word unavailable"))
            Primary(t("Kelimelere dön", "Back to words")) { closeWordDetail() }
        }
        return@with
    }
    val scope = rememberCoroutineScope()
    DisposableEffect(player, id) { onDispose { player.stop() } }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 680.dp).fillMaxSize()) {
            Box(Modifier.weight(1f)) {
                key(id) {
                    Page {
                        Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = Small,
                            contentColor = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Title(detail.word.en, 34)
                                FilledTonalButton(onClick = { scope.launch { player.say(detail.word.en) } },
                                    modifier = Modifier.heightIn(min = 48.dp), shape = Small) {
                                    Text(t("Telaffuzu dinle", "Hear pronunciation"))
                                }
                                HorizontalDivider()
                                Text(detail.word.tr, style = MaterialTheme.typography.titleMedium)
                            }
                        }

                        Panel {
                            DetailHeading(t("Örnek cümle", "Example sentence"))
                            val sentence = detail.example
                            if (sentence == null) Note(t("Henüz örnek cümle yok.", "No example sentence yet."))
                            else {
                                Text(sentence, style = MaterialTheme.typography.bodyLarge)
                                detail.translation?.let { Note(it) }
                                TextButton(onClick = { scope.launch { player.say(sentence) } }) {
                                    Text(t("Cümleyi dinle", "Listen to sentence"))
                                }
                            }
                        }
                        detail.imageKey?.let { path ->
                            key(id, path) { DetailPicture(vm, id, detail.word.en) }
                        }

                        Panel {
                            DetailHeading(t("Tekrar aşamaları", "Review stages"))
                            if (detail.hasUndirectedHistory) Note(t(
                                "Eski kayıtlardaki cevap yönleri bilinmiyor. Genel ilerleme gösteriliyor.",
                                "Earlier answers have no recorded direction. Overall progress is shown."
                            ))
                            if (detail.intervals.isEmpty()) Note(t("Tekrar aralıkları şu an alınamıyor.",
                                "Review intervals are currently unavailable."))
                            detail.tracks.forEach { track ->
                                HorizontalDivider()
                                ReviewStageRow(vm, track)
                            }
                            if (detail.intervals.isNotEmpty()) Note(t(
                                "Sayılar gün cinsinden tekrar aralığını gösterir. Dolu yeşil kutu güncel aşamadır.",
                                "Numbers show the interval in days. Solid green marks the current stage."
                            ))
                        }
                    }
                }
            }

            HorizontalDivider()
            Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 3.dp) {
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Button(onClick = {
                        player.stop()
                        openWord(detail.word)
                    }, enabled = detail.canEdit && !loading, shape = Small,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Icon(if (detail.canEdit) Icons.Default.Edit else Icons.Default.Lock, null,
                            Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(t("Düzenle", "Edit"), fontWeight = FontWeight.SemiBold)
                    }
                    if (!detail.canEdit) Note(t("Düzenlemek için günlük çalışmayı iki yönde tamamla.",
                        "Finish today's practice in both directions to edit."))
                }
            }
        }
    }
}

private sealed interface DetailImage {
    data object Loading : DetailImage
    data object Unavailable : DetailImage
    data class Loaded(val bitmap: Bitmap) : DetailImage
}

@Composable private fun DetailPicture(vm: Practice, id: String, label: String) = with(vm) {
    var retry by remember { mutableIntStateOf(0) }
    val result by produceState<DetailImage>(DetailImage.Loading, id, retry) {
        value = DetailImage.Loading
        value = loadDetailPicture(id)?.let { DetailImage.Loaded(it) } ?: DetailImage.Unavailable
    }
    Panel {
        DetailHeading(t("Görsel", "Image"))
        when (val image = result) {
            DetailImage.Loading -> {
                LinearProgressIndicator(Modifier.fillMaxWidth())
                Note(t("Görsel yükleniyor…", "Loading image…"))
            }
            DetailImage.Unavailable -> {
                Note(t("Görsel açılamadı.", "Could not load the image."))
                TextButton(onClick = { retry++ }) { Text(t("Yeniden dene", "Retry")) }
            }
            is DetailImage.Loaded -> Image(image.bitmap.asImageBitmap(),
                contentDescription = t("$label için görsel", "Image for $label"),
                modifier = Modifier.fillMaxWidth().heightIn(max = 260.dp).clip(Small),
                contentScale = ContentScale.Fit)
        }
    }
}

@Composable private fun DetailHeading(label: String) {
    Text(label, modifier = Modifier.semantics { heading() },
        style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
}
