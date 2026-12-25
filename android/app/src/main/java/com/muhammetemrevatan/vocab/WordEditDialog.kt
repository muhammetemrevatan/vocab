package com.muhammetemrevatan.vocab

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

@Composable internal fun WordEditDialog(vm: Practice, edit: WordEditor) = with(vm) {
    val colors = MaterialTheme.colorScheme
    val context = LocalContext.current
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null && editor === edit) pickImage(uri)
    }
    val busy = loading || edit.readingImage
    val enabled = !busy && !edit.conflict
    val saved = edit.saved
    val draft = edit.draft
    val proposal = edit.proposal
    androidx.compose.ui.window.Dialog(
        onDismissRequest = { if (!busy) closeWord() },
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)
    ) {
        Surface(color = colors.background, modifier = Modifier.fillMaxSize()) {
            Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal = 18.dp)) {
                Row(Modifier.fillMaxWidth().heightIn(min = 64.dp),verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Title(if (edit.creating) t("Kelime ekle","Add word") else t("Kelimeyi düzenle","Edit word"),24)
                    }
                    IconButton(enabled = !busy,onClick = { closeWord() }) {
                        Icon(Icons.Default.Close,t("Vazgeç","Cancel"))
                    }
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (edit.error.isNotBlank()) Text(edit.error, color = colors.error, modifier = Modifier.padding(vertical=8.dp))
                key(proposal != null) {
                    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        if (proposal != null) {
                            Eyebrow(t("AI önerisi","AI suggestion"))
                            Panel {
                                Title(proposal.en,22)
                                Text(proposal.tr)
                                HorizontalDivider()
                                Text(proposal.sentence)
                                Note(proposal.translation)
                            }
                            Note(t("Uygularsan anlam ve iki cümle taslakta değişir. Kaydetmeden hesabın güncellenmez.",
                                "Applying replaces the meaning and both sentences in your draft. Tap Save to update your account."))
                        } else {
                            OutlinedTextField(draft.en, { edit.draft = draft.copy(en = it) },
                                label = { Text(t("İngilizce kelime","English word")) },
                                modifier = Modifier.fillMaxWidth(), enabled = enabled, singleLine = true, shape = Small)
                            OutlinedTextField(draft.tr, { edit.draft = draft.copy(tr = it) },
                                label = { Text(t("Türkçe anlamlar","Turkish meanings")) },
                                supportingText = { Text(t("Anlamları virgül veya / ile ayır.","Separate meanings with commas or /.")) },
                                modifier = Modifier.fillMaxWidth(), enabled = enabled, shape = Small)
                            OutlinedButton(onClick = { updateWord(true) }, enabled = enabled &&
                                draft.en.isNotBlank() && draft.en.trim().toByteArray().size <= 100,
                                modifier = Modifier.fillMaxWidth()) { Text(t("✦ AI ile öner","✦ Suggest with AI")) }
                            OutlinedTextField(draft.sentence, { edit.draft = draft.copy(sentence = it) },
                                label = { Text(t("İngilizce örnek cümle","English example sentence")) },
                                modifier = Modifier.fillMaxWidth(), minLines = 2, enabled = enabled, shape = Small)
                            OutlinedTextField(draft.translation, { edit.draft = draft.copy(translation = it) },
                                label = { Text(t("Türkçe çeviri","Turkish translation")) },
                                modifier = Modifier.fillMaxWidth(), minLines = 2, enabled = enabled, shape = Small)
                            Panel {
                                Eyebrow(t("Kelime görseli","Word image"))
                                val searchUrl = wordImageSearchUrl(draft.en)
                                OutlinedButton(
                                    onClick = {
                                        val uri = Uri.parse(searchUrl ?: return@OutlinedButton)
                                        try {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, uri))
                                        } catch (_: ActivityNotFoundException) {
                                            edit.error = t("Görsel araması için tarayıcı bulunamadı.",
                                                "No browser found for image search.")
                                        }
                                    },
                                    enabled = enabled && searchUrl != null,
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text(t("Google Görsel Ara","Search Google Images")) }
                                if (searchUrl != null) Note(t(
                                    "Tarayıcıda resmi aç ve Paylaş menüsünden Vocab'ı seç.",
                                    "Open the image in your browser and choose Vocab from Share."
                                ))
                                if (sharedImageIssue) {
                                    Text(t("Görsel açılamadı. En fazla 5 MB boyutunda bir JPG, PNG veya WebP paylaş.",
                                        "Could not open the image. Share a JPG, PNG or WebP up to 5 MB."),
                                        color = colors.error)
                                }
                                if (sharedImage != null || sharedImageIssue) {
                                    if (sharedImage != null) OutlinedButton(
                                        onClick = { useImageShare(edit) },
                                        enabled = enabled,
                                        modifier = Modifier.fillMaxWidth()
                                    ) { Text(t("Paylaşılan görseli kullan","Use shared image")) }
                                    TextButton(onClick = { discardImageShare() }) { Text(t("Paylaşımı sil","Discard share")) }
                                }
                                val image = edit.preview ?: edit.originalPicture
                                if (image != null) Image(image.asImageBitmap(),draft.en,
                                    Modifier.fillMaxWidth().heightIn(max = 180.dp).clip(Small))
                                else if (saved?.image == true) Note(t("Mevcut görsel korunacak.","The saved image will be kept."))
                                OutlinedButton(onClick = {
                                    picker.launch(arrayOf("image/jpeg","image/png","image/webp"))
                                }, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
                                    Text(if (saved?.image == true || edit.image != null) t("Görseli değiştir","Replace image")
                                        else t("Görsel ekle","Add image"))
                                }
                                if (edit.image != null) TextButton(onClick = {
                                    edit.image = null
                                    edit.preview = null
                                }, enabled = enabled) { Text(t("Seçimi geri al","Undo selection")) }
                                Note(t("JPG, PNG veya WebP · En fazla 5 MB","JPG, PNG or WebP · Up to 5 MB"))
                            }
                            Spacer(Modifier.height(4.dp))
                        }
                    }
                }
                if (proposal == null) {
                    if (edit.needsHint) Note(t("İpucu için bir cümle veya görsel ekle.","Add a sentence or image as a hint."))
                    else if (!draft.valid && (draft.en.isNotBlank() || draft.tr.isNotBlank())) Note(t("Kelime, anlam ve alan uzunluklarını kontrol et.",
                        "Check the word, meaning and field lengths."))
                    if (saved != null && saved.mnemonic.isNotBlank() && (saved.en != draft.en.trim() || saved.tr != draft.tr.trim()))
                        Note(t("Kelime veya anlam değişirse hafıza çağrışımı silinir.",
                            "Changing the word or meaning clears its memory cue."))
                    Row(Modifier.fillMaxWidth().padding(vertical=10.dp),verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { closeWord() }, enabled = !busy) { Text(t("Vazgeç","Cancel")) }
                        Spacer(Modifier.weight(1f))
                        Button(onClick = { updateWord(false) },enabled = enabled && edit.canSave) {
                            Text(if (edit.creating) t("Ekle","Add") else t("Kaydet","Save"))
                        }
                    }
                } else {
                    Row(Modifier.fillMaxWidth().padding(vertical=10.dp),verticalAlignment = Alignment.CenterVertically) {
                        TextButton(onClick = { edit.proposal = null }) { Text(t("Geri","Back")) }
                        Spacer(Modifier.weight(1f))
                        Button(onClick = { edit.draft = proposal; edit.proposal = null }, enabled = enabled) {
                            Text(t("Öneriyi uygula","Apply suggestion"))
                        }
                    }
                }
            }
        }
    }
}
