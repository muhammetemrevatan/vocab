package com.muhammetemrevatan.vocab

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.currentStateAsState

@Composable
internal fun UpdateSettings(vm: Practice, updates: Updates) = with(vm) {
    Text("Vocab Android  ·  ${BuildConfig.VERSION_NAME}", fontWeight = FontWeight.Bold)
    val label = when (updates.status) {
        UpdateStatus.Checking -> t("Sürüm kontrol ediliyor…", "Checking for updates…")
        UpdateStatus.Current -> t("En son sürümü kullanıyorsun.", "You’re up to date.")
        UpdateStatus.Network -> t("Güncelleme sunucusuna ulaşılamadı.", "Could not reach the update server.")
        UpdateStatus.Invalid -> t("Güncelleme doğrulanamadı.", "Could not verify this update.")
        else -> t("Yeni sürümler açılışta kontrol edilir.", "Vocab checks for updates on launch.")
    }
    Text(label, style = MaterialTheme.typography.bodyMedium)
    OutlinedButton(onClick = { updates.checkNow(true) }, enabled = updates.status != UpdateStatus.Checking) {
        Text(t("Güncellemeleri kontrol et", "Check for updates"))
    }
}

@Composable
internal fun UpdatePrompt(vm: Practice, updates: Updates) = with(vm) {
    val context = LocalContext.current
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val active = signedIn && dashboard != null
    val state = updates.status
    val item = updates.release
    val installer = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        updates.installerReturned()
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (updates.status == UpdateStatus.Permission && context.packageManager.canRequestPackageInstalls()) updates.accept()
    }
    LaunchedEffect(signedIn) { if (!signedIn) updates.reset() }
    if (active) {
        LifecycleResumeEffect(Unit) {
            updates.checkNow(false)
            onPauseOrDispose { }
        }
    }
    if (!active || card != null || done || inExercise || sentences.editing != null || item == null || lifecycle != Lifecycle.State.RESUMED) return@with
    if (state == UpdateStatus.Ready) {
        LaunchedEffect(item) {
            try {
                updates.installing()
                installer.launch(installerIntent(context))
            } catch (_: Exception) { updates.installFailed() }
        }
        return@with
    }
    val title = when (state) {
        UpdateStatus.Offer -> t("Yeni sürüm hazır", "Update available")
        UpdateStatus.Permission -> t("Android izni gerekiyor", "Android permission needed")
        UpdateStatus.Downloading -> t("Güncelleme indiriliyor", "Downloading update")
        UpdateStatus.Invalid -> t("Güncelleme doğrulanamadı", "Update could not be verified")
        UpdateStatus.Network -> t("İndirme tamamlanamadı", "Download interrupted")
        UpdateStatus.InstallFailed -> t("Yükleyici açılamadı", "Installer unavailable")
        else -> return@with
    }
    AlertDialog(
        onDismissRequest = { updates.later() },
        title = { Text(title) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Vocab  ${BuildConfig.VERSION_NAME}  →  ${item.name}", color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Bold)
                when (state) {
                    UpdateStatus.Offer -> {
                        Text(t(item.turkish, item.english))
                        val mb = "%.1f".format(item.bytes / 1048576.0)
                        Text(t("$mb MB · Kurulumu Android ekranında onaylayacaksın.",
                            "$mb MB · Android will ask you to confirm installation."),
                            style = MaterialTheme.typography.bodySmall)
                    }
                    UpdateStatus.Permission -> Text(t(
                        "Açılan ayarlarda yalnızca Vocab için “Bu kaynaktan izin ver” seçeneğini açıp geri dön. Kurulumdan sonra izni kapatabilirsin.",
                        "Enable “Allow from this source” for Vocab and come back. You can turn it off again after installation."))
                    UpdateStatus.Downloading -> {
                        LinearProgressIndicator(progress = { updates.percent / 100f }, modifier = Modifier.fillMaxWidth())
                        Text(if (updates.percent < 100) "${updates.percent}%" else t("İmza doğrulanıyor…", "Verifying signature…"))
                    }
                    UpdateStatus.Invalid -> Text(t("Güvenliğin için kurulum durduruldu.", "Installation stopped for your security."))
                    UpdateStatus.Network -> Text(t("Bağlantını kontrol edip tekrar dene.", "Check your connection and try again."))
                    else -> Text(t("Android ayarlarından Vocab’ın yükleme iznini kontrol et.",
                        "Check Vocab’s installation permission in Android settings."))
                }
            }
        },
        confirmButton = {
            when (state) {
                UpdateStatus.Permission -> TextButton(onClick = {
                    try {
                        permission.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)))
                    } catch (_: Exception) { updates.installFailed() }
                }) { Text(t("Ayarları aç", "Open settings")) }
                UpdateStatus.Offer -> Button(onClick = { updates.accept() }) { Text(t("Şimdi güncelle", "Update now")) }
                UpdateStatus.Downloading -> TextButton(onClick = { updates.later() }) { Text(t("İptal", "Cancel")) }
                else -> TextButton(onClick = { updates.checkNow(true) }) { Text(t("Tekrar dene", "Try again")) }
            }
        },
        dismissButton = {
            if (state != UpdateStatus.Downloading) TextButton(onClick = { updates.later() }) {
                Text(t("Daha sonra", "Later"))
            }
        }
    )
}
