package com.muhammetemrevatan.vocab

import android.Manifest
import android.app.TimePickerDialog
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.text.format.DateFormat
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.lifecycle.compose.LifecycleResumeEffect
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable internal fun ReminderSettings(vm: Practice) = with(vm) {
    val context = LocalContext.current
    var setting by remember { mutableStateOf(DailyReminder.preference(context)) }
    var allowed by remember { mutableStateOf(DailyReminder.allowed(context)) }
    var denied by remember { mutableStateOf(false) }
    fun save(value: ReminderPreference) {
        DailyReminder.configure(context, value)
        setting = DailyReminder.preference(context)
    }
    fun enable() {
        DailyReminder.createChannel(context)
        allowed = DailyReminder.allowed(context)
        denied = !allowed
        if (allowed) save(setting.copy(enabled = true))
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) enable() else denied = true
    }
    LifecycleResumeEffect(context) {
        allowed = DailyReminder.allowed(context)
        onPauseOrDispose {}
    }

    Panel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(t("Günlük çalışma hatırlatıcısı", "Daily practice reminder"),
                Modifier.weight(1f), fontWeight = FontWeight.Bold)
            Switch(checked = setting.enabled, onCheckedChange = { enabled ->
                if (!enabled) save(setting.copy(enabled = false))
                else if (Build.VERSION.SDK_INT >= 33 && !allowed) {
                    permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else enable()
            })
        }
        val is24Hour = DateFormat.is24HourFormat(context)
        val locale = if (tr) Locale.forLanguageTag("tr") else Locale.ENGLISH
        val label = setting.time.format(DateTimeFormatter.ofPattern(if (is24Hour) "HH:mm" else "h:mm a", locale))
        OutlinedButton(modifier = Modifier.fillMaxWidth(), onClick = {
            TimePickerDialog(context, { _, hour, minute ->
                save(setting.copy(time = LocalTime.of(hour, minute)))
            }, setting.time.hour, setting.time.minute, is24Hour).show()
        }) { Text(t("Hatırlatma saati · $label", "Reminder time · $label")) }
        Note(t("Bugünkü kelime çalışması bekliyorsa günde bir bildirim gelir. Android, seçtiğin saate göre bildirimi geciktirebilir.",
            "Get one notification a day when today's word practice is still due. Android may deliver it after your selected time."))
        if ((setting.enabled || denied) && !allowed) {
            Note(t("Vocab bildirimleri telefon ayarlarında kapalı.", "Vocab notifications are off in your phone settings."))
            TextButton(onClick = {
                context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
            }) { Text(t("Bildirim ayarlarını aç", "Open notification settings")) }
        }
    }
}
