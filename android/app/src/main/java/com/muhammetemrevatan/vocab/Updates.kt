package com.muhammetemrevatan.vocab

import android.app.Application
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.FileProvider
import androidx.compose.runtime.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.*
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.URL
import java.security.cert.CertificateFactory
import javax.net.ssl.HttpsURLConnection

private const val ENDPOINT = "https://vocab.muhammetemrevatan.com/api/wordbox/android/"
private const val MIME = "application/vnd.android.package-archive"

@Suppress("DEPRECATION")
private fun packageInfo(ctx: Context, apk: File? = null): PackageInfo {
    val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES
        else PackageManager.GET_SIGNATURES
    val pm = ctx.packageManager
    return if (apk == null) pm.getPackageInfo(ctx.packageName, flags)
        else requireNotNull(pm.getPackageArchiveInfo(apk.absolutePath, flags))
}

@Suppress("DEPRECATION")
private fun PackageInfo.signer(): ByteArray {
    val signers = if (Build.VERSION.SDK_INT >= 28) signingInfo?.apkContentsSigners else signatures
    return requireNotNull(signers?.singleOrNull()).toByteArray()
}

private fun <T> fromServer(ctx: Context, apk: Boolean, read: (InputStream, Long) -> T): T {
    val token = SessionStore(ctx).read()
    if (token.isNullOrBlank()) throw IOException()
    val url = URL(ENDPOINT + if (apk) "apk" else "latest")
    val conn = url.openConnection() as HttpsURLConnection
    try {
        conn.instanceFollowRedirects = false
        conn.useCaches = false
        conn.connectTimeout = 10000
        conn.readTimeout = if (apk) 30000 else 10000
        conn.setRequestProperty("Authorization", token)
        conn.setRequestProperty("Accept-Encoding", "identity")
        if (conn.responseCode != 200) throw IOException()
        require(conn.contentType?.substringBefore(';') == if (apk) MIME else "application/json")
        return conn.inputStream.use { read(it, conn.contentLengthLong) }
    } finally {
        conn.disconnect()
    }
}

private fun latest(ctx: Context): Release? {
    val signer = packageInfo(ctx).signer()
    val cert = CertificateFactory.getInstance("X.509").generateCertificate(signer.inputStream())
    return fromServer(ctx, false) { input, size ->
        require(size <= 16384)
        val body = ByteArray(16385)
        var n = 0
        while (n < body.size) {
            val count = input.read(body, n, body.size - n)
            if (count < 0) break
            n += count
        }
        require(n in 1..16384)
        verifiedRelease(String(body, 0, n, Charsets.UTF_8), cert.publicKey, BuildConfig.VERSION_CODE.toLong())
    }
}

private fun apkFile(ctx: Context) = File(ctx.cacheDir, "verified-update/Vocab.apk")

private fun download(ctx: Context, release: Release, progress: (Int) -> Unit) {
    val target = apkFile(ctx)
    target.parentFile!!.mkdirs()
    val temp = File.createTempFile("release", ".apk", ctx.cacheDir)
    try {
        fromServer(ctx, true) { input, size ->
            require(size < 0 || size == release.bytes)
            temp.outputStream().use { copyAndVerify(input, it, release, progress) }
        }
        val info = packageInfo(ctx, temp)
        @Suppress("DEPRECATION")
        val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
        release.checkArchive(info.packageName, code, info.versionName, info.signer().contentEquals(packageInfo(ctx).signer()))
        require(code > BuildConfig.VERSION_CODE && info.applicationInfo!!.minSdkVersion <= Build.VERSION.SDK_INT)
        progress(100)
        check(temp.renameTo(target))
    } finally {
        temp.delete()
    }
}

internal fun installerIntent(ctx: Context): Intent {
    check(ctx.packageManager.canRequestPackageInstalls())
    val file = apkFile(ctx)
    check(file.isFile)
    val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".updates", file)
    val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, MIME)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    val system = ctx.packageManager.queryIntentActivities(intent,
        PackageManager.MATCH_DEFAULT_ONLY or PackageManager.MATCH_SYSTEM_ONLY)
        .firstOrNull { it.activityInfo.exported && it.activityInfo.enabled }
        ?: throw IllegalStateException()
    return intent.setClassName(system.activityInfo.packageName, system.activityInfo.name)
}

internal enum class UpdateStatus { Idle, Checking, Current, Offer, Permission, Downloading, Ready, Installing, Network, Invalid, InstallFailed }

internal class Updates(app: Application) : AndroidViewModel(app) {
    private val prefs = app.getSharedPreferences("updates", 0)
    private val ctx get() = getApplication<Application>()
    private var operation: Job? = null
    var status by mutableStateOf(UpdateStatus.Idle)
        private set
    var release by mutableStateOf<Release?>(null)
        private set
    var percent by mutableIntStateOf(0)
        private set
    private var lastCheck = 0L

    init { viewModelScope.launch(Dispatchers.IO) { apkFile(ctx).delete() } }

    fun checkNow(manual: Boolean) {
        if (ctx.packageName != RELEASE_ID || operation?.isActive == true) return
        if (!manual && (status !in listOf(UpdateStatus.Idle, UpdateStatus.Current, UpdateStatus.Network, UpdateStatus.Invalid)
            || System.currentTimeMillis() - lastCheck in 0L until 6 * 3600000L)) return
        lastCheck = System.currentTimeMillis()
        status = UpdateStatus.Checking
        operation = viewModelScope.launch {
            try {
                release = withContext(Dispatchers.IO) { latest(ctx) }
                status = when {
                    release == null -> UpdateStatus.Current
                    !manual && prefs.getLong("skipVersion", -1) == release!!.code &&
                        prefs.getLong("skipUntil", 0) - System.currentTimeMillis() in 1..86400000L -> UpdateStatus.Idle
                    else -> UpdateStatus.Offer
                }
            } catch (e: CancellationException) { throw e }
            catch (_: IOException) { status = UpdateStatus.Network }
            catch (_: Exception) { status = UpdateStatus.Invalid }
        }
    }

    fun later() {
        release?.let {
            prefs.edit().putLong("skipVersion", it.code)
                .putLong("skipUntil", System.currentTimeMillis() + 86400000L).apply()
        }
        reset()
    }

    fun reset() {
        operation?.cancel()
        status = UpdateStatus.Idle
        release = null
        lastCheck = 0
    }

    fun accept() {
        val item = release ?: return
        if (operation?.isActive == true) return
        if (!ctx.packageManager.canRequestPackageInstalls()) {
            status = UpdateStatus.Permission
            return
        }
        status = UpdateStatus.Downloading
        percent = 0
        operation = viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    download(ctx, item) { ensureActive(); percent = it }
                }
                status = UpdateStatus.Ready
            } catch (e: CancellationException) { throw e }
            catch (_: IOException) { status = UpdateStatus.Network }
            catch (_: Exception) { status = UpdateStatus.Invalid }
        }
    }

    fun installing() { status = UpdateStatus.Installing }
    fun installFailed() { status = UpdateStatus.InstallFailed }
    fun installerReturned() {
        if (status == UpdateStatus.Installing) {
            status = UpdateStatus.Offer
            viewModelScope.launch(Dispatchers.IO) { apkFile(ctx).delete() }
        }
    }
}
