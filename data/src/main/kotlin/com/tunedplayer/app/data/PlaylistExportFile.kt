package com.tunedplayer.app.data

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import com.tunedplayer.app.core.XtreamUrls
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import java.io.IOException
import java.io.OutputStream

/**
 * Where an export goes: the one document the person chose in the system's file picker. There is no default place and
 * no copy anywhere else (a cache, a share sheet), because the file holds the login (docs/decisions/security.md).
 */
interface ExportTarget {
    /** Opens the document for writing from its start, replacing whatever it held. */
    fun open(): OutputStream

    /** Removes the document, or empties it where it can't be removed, so no half-written file is left behind. */
    fun remove()
}

/** A document from `ActivityResultContracts.CreateDocument`, written through the content resolver. */
class DocumentTarget(
    private val context: Context,
    private val uri: Uri,
) : ExportTarget {
    override fun open(): OutputStream =
        context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException("The document can't be opened")

    @Suppress("TooGenericExceptionCaught") // a file provider can throw anything; either way the file must not keep its links
    override fun remove() {
        val removed =
            try {
                DocumentsContract.deleteDocument(context.contentResolver, uri)
            } catch (e: Exception) {
                AppLog.w(TAG, "The unfinished export couldn't be removed (${e.javaClass.simpleName})")
                false
            }
        if (removed) return
        // Not every place a file can be saved lets an app delete it; emptying it leaves no link behind either.
        try {
            context.contentResolver.openOutputStream(uri, "wt")?.close()
        } catch (e: Exception) {
            AppLog.w(TAG, "The unfinished export couldn't be emptied (${e.javaClass.simpleName})")
        }
    }

    private companion object {
        const val TAG = "PlaylistExport"
    }
}

/**
 * Runs one export into an [ExportTarget] and says how it ended. A failure or a cancel removes what was written, so a
 * half-written file full of links is never left where the person saved it. The log gets the kind of failure and its
 * message with the login masked ([XtreamUrls.redact], then [AppLog]'s own scrub), never a line of the file.
 */
class PlaylistExportFile(
    private val export: PlaylistExport,
    private val login: () -> Credentials?,
) {
    sealed interface Result {
        data class Saved(
            val streams: Int,
        ) : Result

        data object Failed : Result
    }

    @Suppress("TooGenericExceptionCaught") // a file provider or the database can fail in any way; all of them end as Failed
    suspend fun save(
        target: ExportTarget,
        options: PlaylistExport.Options,
        filters: PlaylistExport.Filters,
        onProgress: (written: Int) -> Unit = {},
    ): Result = try {
        val streams = withContext(Dispatchers.IO) { target.open().use { out -> export.write(out, options, filters, onProgress) } }
        AppLog.i(TAG) { "Exported $streams streams" }
        Result.Saved(streams)
    } catch (e: CancellationException) {
        withContext(NonCancellable + Dispatchers.IO) { target.remove() }
        AppLog.i(TAG) { "Export cancelled" }
        throw e
    } catch (e: Exception) {
        withContext(NonCancellable + Dispatchers.IO) { target.remove() }
        val signedIn = login()
        val why = XtreamUrls.redact(e.message.orEmpty(), signedIn?.username.orEmpty(), signedIn?.password.orEmpty())
        AppLog.w(TAG, "Export failed: ${e.javaClass.simpleName} $why")
        Result.Failed
    }

    private companion object {
        const val TAG = "PlaylistExport"
    }
}
