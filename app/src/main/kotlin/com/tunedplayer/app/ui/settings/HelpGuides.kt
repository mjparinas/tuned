package com.tunedplayer.app.ui.settings

import androidx.annotation.StringRes
import com.tunedplayer.app.R

/**
 * Curated How to… and troubleshooting links for Settings › Help. Paths are the blog guides under
 * `devices/site/posts/guides/`; the screen deep-links them rather than hosting a second CMS.
 */
internal object HelpGuides {
    const val SITE = "https://www.tunedplayer.com"
    const val ALL_GUIDES = "$SITE/blog/guides/"

    fun guide(slug: String): String = "$SITE/blog/guides/$slug/"

    /** Getting started: add a playlist or sign in on a TV. */
    val howTo =
        listOf(
            GuideLink(R.string.help_howto_xtream, R.string.help_howto_xtream_summary, "add-xtream-codes-playlist"),
            GuideLink(R.string.help_howto_m3u, R.string.help_howto_m3u_summary, "add-m3u-playlist"),
            GuideLink(R.string.help_howto_mac, R.string.help_howto_mac_summary, "add-mac-portal"),
            GuideLink(R.string.help_howto_tv_phone, R.string.help_howto_tv_phone_summary, "sign-in-on-tv-with-phone"),
            GuideLink(R.string.help_howto_guide, R.string.help_howto_guide_summary, "tv-guide-epg"),
        )

    /** Common snags: short in-app answer, then the full guide. */
    val snags =
        listOf(
            Snag(
                R.string.help_snag_not_working,
                R.string.help_snag_not_working_summary,
                R.string.help_snag_not_working_answer,
                "iptv-not-working",
            ),
            Snag(
                R.string.help_snag_buffering,
                R.string.help_snag_buffering_summary,
                R.string.help_snag_buffering_answer,
                "buffering",
            ),
            Snag(
                R.string.help_snag_guide,
                R.string.help_snag_guide_summary,
                R.string.help_snag_guide_answer,
                "blank-tv-guide",
            ),
            Snag(
                R.string.help_snag_errors,
                R.string.help_snag_errors_summary,
                R.string.help_snag_errors_answer,
                "provider-errors",
            ),
            Snag(
                R.string.help_snag_user_agent,
                R.string.help_snag_user_agent_summary,
                R.string.help_snag_user_agent_answer,
                "user-agent",
            ),
        )

    data class GuideLink(
        @StringRes val title: Int,
        @StringRes val summary: Int,
        val slug: String,
    ) {
        val url: String get() = guide(slug)
    }

    data class Snag(
        @StringRes val title: Int,
        @StringRes val summary: Int,
        @StringRes val answer: Int,
        val slug: String,
    ) {
        val url: String get() = guide(slug)
    }
}
