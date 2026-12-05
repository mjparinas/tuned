package com.tunedplayer.app.player

import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import kotlin.test.assertFalse

/** Old pieces are deleted on the trash thread while closing the player may delete them too (2026-12-03). */
class LiveBufferDeleteTreeTest {
    @get:Rule val tmp = TemporaryFolder()

    @Test
    fun deletesAFolderOfPieces() {
        val trash = tmp.newFolder("live-old-1")
        File(trash, "piece-1.ts").writeBytes(ByteArray(10))
        File(trash, "sub").mkdirs()
        LiveBuffer.deleteTree(trash)
        assertFalse(trash.exists())
    }

    @Test
    fun aFolderAlreadyGoneIsNotAFailure() {
        val gone = File(tmp.root, "live-old-2")
        LiveBuffer.deleteTree(gone)
        assertFalse(gone.exists())
    }
}
