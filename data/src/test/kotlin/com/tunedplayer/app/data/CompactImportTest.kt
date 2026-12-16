package com.tunedplayer.app.data

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.PlaylistEntry
import org.junit.Assert.assertEquals
import org.junit.Test

class CompactImportTest {
    private val login = Credentials("https://provider.example", "alice", "secret")

    @Test
    fun onlyExactXtreamLinksAreCompacted() {
        val url = "https://provider.example/live/alice/secret/42.ts"
        val entry = PlaylistEntry("News", url, ContentKind.LIVE, "", null, null, null, false, null, 1)
        val compact = entry.toItemRow(login)
        assertEquals("xtream://live/42.ts", compact.url)
        assertEquals(entry.toItemRow().id, compact.id)
        assertEquals(url, entry.toItemRow(login.copy(playlistUrl = "https://provider.example/list")).url)
        for (link in listOf(url.replace("provider", "cdn"), url.replace("secret", "token"), "$url?token=1", "$url|User-Agent=VLC")) {
            assertEquals(link, entry.copy(url = link).toItemRow(login).url)
        }
    }
}
