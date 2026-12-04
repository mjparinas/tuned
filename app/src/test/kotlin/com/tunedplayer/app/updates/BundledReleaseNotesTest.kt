package com.tunedplayer.app.updates

import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ReleaseNotes.Change
import com.tunedplayer.app.core.ReleaseNotes.Kind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class BundledReleaseNotesTest {
    @Test
    fun parsesOrderedChangesAndIgnoresUnknownKinds() {
        val raw =
            """
            {
              "version": "2.34.0",
              "date": "2026-12-02",
              "changes": [
                {"kind": "fixed", "text": "Guide kept its place"},
                {"kind": "changed", "text": "Faster channel switching"},
                {"kind": "new", "text": "Remove films from Continue watching"},
                {"kind": "unknown", "text": "Ignored"},
                {"kind": "new", "text": "   "}
              ]
            }
            """.trimIndent()
        assertEquals(
            listOf(
                Change(Kind.NEW, "Remove films from Continue watching"),
                Change(Kind.IMPROVED, "Faster channel switching"),
                Change(Kind.FIXED, "Guide kept its place"),
            ),
            BundledReleaseNotes.parseJson(raw),
        )
    }

    @Test
    fun malformedJsonReturnsEmptyWithoutThrowing() {
        assertTrue(BundledReleaseNotes.parseJson("not json").isEmpty())
        assertTrue(BundledReleaseNotes.parseJson("").isEmpty())
    }

    @Test
    fun readsBundledAssetFromAppBuild() {
        val changes = BundledReleaseNotes.read(ApplicationProvider.getApplicationContext())
        // Default dev version 0.1.0 has tuned-0-1-0.md in devices/site/posts/whats-new/.
        assertTrue("Expected bundled release notes for default version 0.1.0", changes.isNotEmpty())
        assertTrue(
            "Bundled notes must stay store-safe (no GitHub references)",
            changes.none { it.text.contains("github", ignoreCase = true) },
        )
    }
}
