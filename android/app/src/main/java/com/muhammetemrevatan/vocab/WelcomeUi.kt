package com.muhammetemrevatan.vocab

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

@Composable internal fun WelcomeLoading(vm: Practice) = with(vm) {
    Surface(color = colorResource(R.color.vocab_launch_background), contentColor = Color.White,
        modifier = Modifier.fillMaxSize()) {
        Box(Modifier.safeDrawingPadding().padding(24.dp), contentAlignment = Alignment.Center) {
            Column(Modifier.widthIn(max = 280.dp).verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Image(painterResource(R.drawable.ic_vocab), null, Modifier.size(80.dp))
                Title("Vocab", 38)
                Text(t("Çalışman hazırlanıyor…", "Getting your practice ready…"),
                    color = Color.White.copy(alpha = .82f), textAlign = TextAlign.Center,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                LinearProgressIndicator(Modifier.widthIn(max = 180.dp).fillMaxWidth(),
                    color = Color(0xffadbcff), trackColor = Color(0xff293658))
            }
        }
    }
}

@Composable internal fun StartupRetry(vm: Practice) = with(vm) {
    Box(Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.Center) {
        Column(Modifier.widthIn(max = 360.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Title(t("Çalışma ekranı açılamadı", "Could not open practice"), 26)
            Note(t("Bağlantını kontrol edip tekrar dene.", "Check your connection and try again."))
            Primary(t("Yeniden dene", "Try again")) { refresh() }
            TextButton(onClick = { logout() }, modifier = Modifier.fillMaxWidth()) {
                Text(t("Çıkış yap", "Log out"))
            }
        }
    }
}
