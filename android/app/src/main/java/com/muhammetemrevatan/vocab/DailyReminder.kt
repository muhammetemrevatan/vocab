package com.muhammetemrevatan.vocab

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PersistableBundle
import kotlinx.coroutines.*
import org.json.JSONException
import java.io.IOException
import java.time.Instant
import java.time.LocalTime
import java.time.ZonedDateTime
import java.time.format.DateTimeParseException

internal data class ReminderPreference(val enabled: Boolean, val time: LocalTime)

internal object DailyReminder {
    const val channelId = "daily_practice"
    const val openToday = "com.muhammetemrevatan.vocab.OPEN_TODAY"
    private const val alarmAction = "com.muhammetemrevatan.vocab.REMIND"
    private const val alarmTime = "alarm_time"
    private const val revision = "revision"
    private const val jobId = 160
    private const val notificationId = 160

    private fun prefs(context: Context) = context.getSharedPreferences("daily_reminder", Context.MODE_PRIVATE)
    private fun scheduler(context: Context) = context.getSystemService(JobScheduler::class.java)
    private fun notifications(context: Context) = context.getSystemService(NotificationManager::class.java)
    private fun alarm(context: Context, at: Long = 0) = PendingIntent.getBroadcast(context, 0,
        Intent(context, ReminderReceiver::class.java).setAction(alarmAction).putExtra(alarmTime, at),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    fun preference(context: Context) = with(prefs(context)) {
        ReminderPreference(getBoolean("enabled", false),
            LocalTime.ofSecondOfDay(getInt("minute", 19 * 60).coerceIn(0, 1439) * 60L))
    }

    fun configure(context: Context, value: ReminderPreference) {
        if (value == preference(context)) return
        val settings = prefs(context)
        settings.edit().putBoolean("enabled", value.enabled)
            .putInt("minute", value.time.hour * 60 + value.time.minute)
            .putLong(revision, settings.getLong(revision, 0) + 1).apply()
        cancel(context)
        if (value.enabled) restore(context)
    }

    fun dismiss(context: Context) = notifications(context).cancel(notificationId)

    private fun cancel(context: Context) {
        context.getSystemService(AlarmManager::class.java).cancel(alarm(context))
        scheduler(context).cancel(jobId)
        prefs(context).edit().remove(alarmTime).apply()
        dismiss(context)
    }

    fun restore(context: Context) {
        val setting = preference(context)
        if (!setting.enabled || SessionStore(context).binding() == null) return
        val now = ZonedDateTime.now()
        val existing = Instant.ofEpochMilli(prefs(context).getLong(alarmTime, 0))
        val next = if (existing.isAfter(now.toInstant()) || reminderIsCurrent(now, existing)) existing
            else nextReminder(now, setting.time)
        arm(context, next)
    }

    private fun arm(context: Context, whenToRun: Instant) {
        val millis = whenToRun.toEpochMilli()
        prefs(context).edit().putLong(alarmTime, millis).apply()
        context.getSystemService(AlarmManager::class.java)
            .setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, alarm(context, millis))
    }

    fun receive(context: Context, intent: Intent) {
        val settings = prefs(context)
        val setting = preference(context)
        if (!setting.enabled || SessionStore(context).binding() == null) return
        when (intent.action) {
            Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> {
                settings.edit().putLong(revision, settings.getLong(revision, 0) + 1).apply()
                cancel(context)
                restore(context)
            }
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> restore(context)
            alarmAction -> {
                val at = intent.getLongExtra(alarmTime, 0)
                if (at == 0L || settings.getLong(alarmTime, 0) != at) return
                val now = ZonedDateTime.now()
                val slot = Instant.ofEpochMilli(at)
                if (slot.isAfter(now.toInstant())) {
                    arm(context, slot)
                    return
                }
                arm(context, nextReminder(now, setting.time))
                if (!reminderIsCurrent(now, slot) || !allowed(context)) return
                val input = PersistableBundle().apply {
                    putLong(alarmTime, at)
                    putLong(revision, settings.getLong(revision, 0))
                }
                scheduler(context).schedule(JobInfo.Builder(jobId, ComponentName(context, ReminderCheckService::class.java))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setExtras(input).build())
            }
        }
    }

    fun current(context: Context, params: JobParameters): Boolean {
        val slot = Instant.ofEpochMilli(params.extras.getLong(alarmTime))
        return preference(context).enabled && allowed(context) &&
            params.extras.getLong(revision) == prefs(context).getLong(revision, 0) &&
            reminderIsCurrent(ZonedDateTime.now(), slot)
    }

    fun allowed(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            return false
        val manager = notifications(context)
        return manager.areNotificationsEnabled() &&
            manager.getNotificationChannel(channelId)?.importance != NotificationManager.IMPORTANCE_NONE
    }

    fun createChannel(context: Context) {
        val turkish = context.getSharedPreferences("preferences", Context.MODE_PRIVATE).getBoolean("tr", true)
        notifications(context).createNotificationChannel(NotificationChannel(channelId,
            if (turkish) "Günlük çalışma" else "Daily practice", NotificationManager.IMPORTANCE_DEFAULT))
    }

    fun publish(context: Context, status: ReminderStatus) {
        val settings = prefs(context)
        val localDay = ZonedDateTime.now().toLocalDate()
        if (!status.shouldNotify(settings.getString("lastStudyDay", null),
                settings.getString("lastLocalDay", null), localDay)) return
        createChannel(context)
        val turkish = context.getSharedPreferences("preferences", Context.MODE_PRIVATE).getBoolean("tr", true)
        val open = PendingIntent.getActivity(context, notificationId,
            Intent(context, MainActivity::class.java).setAction(openToday)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_practice_notification)
            .setContentTitle(if (turkish) "Günlük kelime çalışması" else "Daily word practice")
            .setContentText(if (turkish) "Bugün çalışabileceğin kelimeler var." else "You have words left to study today.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        notifications(context).notify(notificationId, notification)
        settings.edit().putString("lastStudyDay", status.day.toString())
            .putString("lastLocalDay", localDay.toString()).apply()
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = DailyReminder.receive(context, intent)
}

class ReminderCheckService : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var check: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        if (!DailyReminder.current(this, params)) return false
        val vault = SessionStore(this)
        val binding = vault.binding() ?: return false
        check = scope.launch {
            try {
                val status = withContext(Dispatchers.IO) {
                    val token = vault.read(clearInvalid = false)?.takeIf { vault.binding() == binding }
                    token?.let { Api(it).reminderStatus() }
                }
                if (status != null && vault.binding() == binding && DailyReminder.current(this@ReminderCheckService, params)) {
                    DailyReminder.publish(this@ReminderCheckService, status)
                }
            } catch (_: IOException) {
                // Skip if the server cannot confirm that there is work left.
            } catch (_: HttpFailure) {
            } catch (_: JSONException) {
            } catch (_: DateTimeParseException) {
            } finally {
                if (isActive) jobFinished(params, false)
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        check?.cancel()
        return false
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}
