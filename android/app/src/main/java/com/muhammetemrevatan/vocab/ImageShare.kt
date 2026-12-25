package com.muhammetemrevatan.vocab

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Process
import androidx.core.content.IntentCompat
import java.net.URLEncoder

internal fun wordImageSearchUrl(word: String): String? {
    val query = word.trim()
    if (query.isEmpty() || query.toByteArray().size > 100) return null
    return "https://www.google.com/search?tbm=isch&q=" + URLEncoder.encode(query, "UTF-8")
}

internal fun acceptsImageShare(mime: String?, itemCount: Int) =
    itemCount in 0..1 && mime in setOf("image/*", "image/jpeg", "image/jpg", "image/png", "image/webp")

internal fun sharedImageUri(context: Context, input: Intent): Uri? {
    if (input.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION == 0) return null
    val clip = input.clipData
    if (input.action != Intent.ACTION_SEND || !acceptsImageShare(input.type, clip?.itemCount ?: 0)) return null
    val attached = IntentCompat.getParcelableExtra(input, Intent.EXTRA_STREAM, Uri::class.java)
    val clipped = clip?.takeIf { it.itemCount == 1 }?.getItemAt(0)?.uri
    // The same single attachment can be in both fields. Reject conflicting inputs.
    if (attached != null && clipped != null && attached != clipped) return null
    val uri = attached ?: clipped ?: return null
    if (uri.scheme != "content" || uri.authority.isNullOrBlank()) return null
    val granted = context.checkUriPermission(uri, Process.myPid(), Process.myUid(), Intent.FLAG_GRANT_READ_URI_PERMISSION)
    return uri.takeIf { granted == PackageManager.PERMISSION_GRANTED }
}
