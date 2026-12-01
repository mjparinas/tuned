package com.tunedplayer.app.data

import com.tunedplayer.app.core.HiddenGroups
import com.tunedplayer.app.core.RegionLanguages
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ItemTags

/**
 * What Don't store what's hidden leaves out: countries/languages, groups, and 24/7 streams. [HiddenPurge] deletes
 * matching rows at once; [SyncRepository] uses the same rules so the next refresh doesn't insert them again
 * ([PlaylistMemo.importKey]). Browse still filters the same way when the toggle is off.
 */
object ImportSkip {
    /** What one import leaves out, plus the counters for the refresh log. */
    class Filters(
        val regions: Set<String>,
        val groups: Set<String>,
        val hide247: Boolean,
        val stats: ImportStats = ImportStats(),
    ) {
        fun keep(item: ItemEntity): Boolean = ImportSkip.keep(item, regions, groups, hide247)
    }

    fun filters(prefs: AppSettings): Filters = Filters(hiddenRegions(prefs), hiddenGroups(prefs), hide247(prefs))

    /** Countries/languages left out when skip is on, matching [AppSettings.hiddenCountries]. */
    fun hiddenRegions(prefs: AppSettings): Set<String> = if (prefs.skipHiddenAtImport) {
        RegionLanguages.effectiveHidden(prefs.hiddenRegions, prefs.seenRegions)
    } else {
        emptySet()
    }

    fun hiddenGroups(prefs: AppSettings): Set<String> = if (prefs.skipHiddenAtImport) prefs.hiddenGroups else emptySet()

    fun hide247(prefs: AppSettings): Boolean = prefs.skipHiddenAtImport && prefs.hide247

    /** False when this row must not be written under the current skip settings. */
    fun keep(
        item: ItemEntity,
        hiddenRegions: Set<String>,
        hiddenGroups: Set<String>,
        hide247: Boolean,
    ): Boolean {
        if (hiddenRegions.isNotEmpty()) {
            val region = item.region ?: "none"
            if (region in hiddenRegions) return false
        }
        if (hiddenGroups.isNotEmpty() && HiddenGroups.key(item.kind, item.groupName) in hiddenGroups) return false
        if (hide247 && (item.tags and ItemTags.ROUND_THE_CLOCK) != 0) return false
        return true
    }

    fun keep(
        item: ItemEntity,
        prefs: AppSettings,
    ): Boolean = keep(item, hiddenRegions(prefs), hiddenGroups(prefs), hide247(prefs))
}
