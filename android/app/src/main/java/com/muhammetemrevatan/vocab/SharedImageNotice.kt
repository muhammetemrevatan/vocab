package com.muhammetemrevatan.vocab

import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable internal fun SharedImageNotice(
    vm: Practice,
    canChooseWord: Boolean,
    chooseWord: () -> Unit
) = with(vm) {
    val ready = sharedImage != null
    if (ready || sharedImageIssue) Surface(
        color = MaterialTheme.colorScheme.surfaceVariant,
        shape = Small,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp)
    ) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
            if (sharedImageIssue) Text(t(
                "Görsel açılamadı. En fazla 5 MB boyutunda bir JPG, PNG veya WebP paylaş.",
                "Could not open the image. Share a JPG, PNG or WebP up to 5 MB."
            ), color = MaterialTheme.colorScheme.error)
            if (ready) Note(when {
                !signedIn -> t("Görsel hazır. Bir kelimeye eklemek için giriş yap.",
                    "Image ready. Sign in to attach it to a word.")
                canChooseWord -> t("Görsel hazır. Bir kelime açıp paylaşılan görseli kullan.",
                    "Image ready. Open a word and use the shared image.")
                else -> t("Görsel hazır. Kelime düzenleyicisini açtığında kullanabilirsin.",
                    "Image ready. Use it when you open the word editor.")
            })
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                if (ready && canChooseWord) TextButton(onClick = chooseWord) {
                    Text(t("Kelime seç","Choose word"))
                }
                TextButton(onClick = { discardImageShare() }) {
                    Text(t("Paylaşımı sil","Discard share"))
                }
            }
        }
    }
}
