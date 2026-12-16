package com.tunedplayer.app.data

import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Request

/** Hold the lease until the blocking probe has closed, even if a replacement worker has already started. */
class ScanLease(
    private val open: MutableStateFlow<Boolean>,
    private val busyNow: () -> Boolean,
) {
    internal suspend fun <T> probe(
        busy: StateFlow<Boolean>,
        client: Call.Factory,
        block: (Call.Factory) -> T,
    ): T? {
        while (!open.compareAndSet(false, true)) open.first { !it }
        try {
            if (busyNow()) return null
            return coroutineScope {
                val calls = ProbeCalls(client)
                val watcher =
                    launch(start = CoroutineStart.UNDISPATCHED) {
                        try {
                            busy.first { it }
                            calls.cut()
                        } finally {
                            if (!this@coroutineScope.isActive) calls.cut()
                        }
                    }
                val result =
                    try {
                        withContext(Dispatchers.IO) { block(calls) }
                    } finally {
                        watcher.cancelAndJoin()
                    }
                if (calls.interrupted || busyNow()) null else result
            }
        } finally {
            open.value = false
        }
    }
}

internal class ProbeCalls(
    private val client: Call.Factory,
) : Call.Factory {
    private val calls = mutableListOf<Call>()

    @Volatile var interrupted = false
        private set

    @Synchronized override fun newCall(request: Request): Call = client.newCall(request).also {
        if (interrupted) it.cancel() else calls += it
    }

    @Synchronized fun cut() {
        interrupted = true
        calls.forEach(Call::cancel)
    }
}
