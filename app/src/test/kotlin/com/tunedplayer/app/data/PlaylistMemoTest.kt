package com.tunedplayer.app.data

import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

/**
 * Every refresh used to save the whole playlist again ("Saving channels" for minutes) even when the server sent the
 * very same file. These check that an unchanged file is recognised, and that anything else is still saved. Import
 * settings (countries / lazy episodes) are part of the memo so changing them forces one fresh import.
 */
class PlaylistMemoTest {
    @get:Rule val folder = TemporaryFolder()

    private fun memo(salt: String = "1004000") = PlaylistMemo(folder.root.resolve("playlist.fingerprint"), salt)

    private fun print(
        memo: PlaylistMemo,
        text: String,
    ) = memo.fingerprint(text.byteInputStream())

    private val playlist = "#EXTM3U\n#EXTINF:-1 group-title=\"News\",CBC News\nhttp://example.test/live/1.ts\n"
    private val importKey = "skip|1|AR,BR,DE||0"

    @Test
    fun theSameFileAgainIsUnchanged() {
        val memo = memo()
        memo.remember(print(memo, playlist), importKey)

        assertTrue(memo.unchanged(print(memo, playlist), cached = true, importKey))
    }

    @Test
    fun aChangedFileIsSavedAgain() {
        val memo = memo()
        memo.remember(print(memo, playlist), importKey)

        assertFalse(memo.unchanged(print(memo, playlist.replace("CBC News", "CTV News")), cached = true, importKey))
    }

    @Test
    fun anEmptyCacheIsAlwaysFilled() {
        val memo = memo()
        memo.remember(print(memo, playlist), importKey)

        assertFalse(memo.unchanged(print(memo, playlist), cached = false, importKey))
    }

    @Test
    fun nothingRememberedOrForgottenMeansSave() {
        val memo = memo()
        assertFalse(memo.unchanged(print(memo, playlist), cached = true, importKey))

        memo.remember(print(memo, playlist), importKey)
        memo.forget()
        assertFalse(memo.unchanged(print(memo, playlist), cached = true, importKey))
    }

    @Test
    fun aNewAppVersionReadsTheFileOnceMore() {
        val old = memo(salt = "1004000")
        old.remember(print(old, playlist), importKey)
        val updated = memo(salt = "1005000")

        assertNotEquals(print(old, playlist), print(updated, playlist))
        assertFalse(updated.unchanged(print(updated, playlist), cached = true, importKey))
    }

    @Test
    fun changedImportSettingsForceAFreshSave() {
        val memo = memo()
        memo.remember(print(memo, playlist), importKey)

        assertFalse(memo.unchanged(print(memo, playlist), cached = true, importKey = "skip|1|US,CA||0"))
        assertFalse(memo.unchanged(print(memo, playlist), cached = true, importKey = "all|1"))
        assertFalse(memo.unchanged(print(memo, playlist), cached = true, importKey = "skip|0|AR,BR,DE||0"))
        assertFalse(memo.unchanged(print(memo, playlist), cached = true, importKey = "skip|1|AR,BR,DE|g:0:News|1"))
    }

    @Test
    fun importKeyFollowsSkipAndLazyEpisodeSettings() {
        val all = AppSettings(skipHiddenAtImport = false, loadEpisodesOnOpen = true)
        assertEquals("all|1", PlaylistMemo.importKey(all))

        val skip =
            AppSettings(
                skipHiddenAtImport = true,
                loadEpisodesOnOpen = false,
                // Only CA and US shown: everything else hidden. EN follows those countries, so it stays visible too.
                hiddenRegions = setOf("AR", "BR", "DE", "GB"),
                seenRegions = setOf("AR", "BR", "CA", "DE", "GB", "US"),
                hiddenGroups = setOf("g:0:News", "g:1:Kids"),
                hide247 = true,
            )
        assertEquals("skip|0|AR,BR,DE,GB|g:0:News,g:1:Kids|1", PlaylistMemo.importKey(skip))
    }

    @Test
    fun aLegacyFingerprintWithoutImportKeyIsNotUnchanged() {
        val memo = memo()
        val print = print(memo, playlist)
        folder.root.resolve("playlist.fingerprint").writeText(print)

        assertFalse(memo.unchanged(print, cached = true, importKey))
    }

    @Test
    fun aFileLargerThanOneBufferIsReadWhole() {
        val memo = memo()
        val big = playlist.repeat(10_000)
        assertEquals(print(memo, big), print(memo, big))
        assertNotEquals(print(memo, big), print(memo, big + "x"))
    }
}
