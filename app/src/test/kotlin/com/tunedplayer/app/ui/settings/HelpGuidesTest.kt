package com.tunedplayer.app.ui.settings

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Curated Help links stay on tunedplayer.com guides, never a second CMS. */
class HelpGuidesTest {
    @Test
    fun howToAndSnagsDeepLinkPublishedGuides() {
        val slugs =
            (HelpGuides.howTo.map { it.slug } + HelpGuides.snags.map { it.slug }).toSet()
        assertEquals(10, slugs.size)
        slugs.forEach { slug ->
            val url = HelpGuides.guide(slug)
            assertTrue(url.startsWith("https://www.tunedplayer.com/blog/guides/"))
            assertTrue(url.endsWith("/"))
            assertEquals(url, HelpGuides.guide(slug))
        }
        assertEquals("https://www.tunedplayer.com/blog/guides/", HelpGuides.ALL_GUIDES)
    }
}
