package com.muhammetemrevatan.vocab

import kotlinx.coroutines.CompletableDeferred

internal enum class MicControl {
    Tap, Hold;

    companion object {
        fun stored(value: String?) = entries.firstOrNull { it.name == value } ?: Tap
    }
}

// If the clip reaches its size limit, stop listening and wait for the finger.
internal class MicHold {
    private val release = CompletableDeferred<Unit>()
    val released get() = release.isCompleted
    fun finish() { release.complete(Unit) }
    suspend fun awaitRelease() = release.await()
}
