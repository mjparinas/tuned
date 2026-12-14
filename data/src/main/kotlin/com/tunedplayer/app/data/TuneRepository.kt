package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelCopies
import com.tunedplayer.app.core.EventChannels
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TuneCandidate
import com.tunedplayer.app.core.Tuner
import com.tunedplayer.app.data.db.ChannelHealthEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.flow.first

/** Auto-tune's data: the ranked channels for an event search, and what each channel did when it was tried. */
class TuneRepository(
    private val db: TunedDatabase,
    private val settings: SettingsRepository,
) {
    /**
     * One matching channel for the Live events match sheet: name, quality hint, and whether the guide placed the
     * event on it. Never opens a stream — ranking only.
     */
    data class RankedMatch(
        val id: Long,
        val name: String,
        /** 4K / FHD / HD / SD when known from the name or last play, else null. */
        val quality: String?,
        val guideMatch: Boolean,
        /** Played successfully in the last week. */
        val knownGood: Boolean,
    )

    /**
     * Channel ids, best first, for a search such as "UFC". Matches names and anything on now or within the hour.
     * [preferIds] (an event's known channels from the guide) are ranked among themselves and tried before the broader
     * title search, so Live events seed auto-tune the same way the TV apps' `tuneEvent` does.
     */
    suspend fun candidates(
        query: String,
        preferIds: List<Long> = emptyList(),
    ): List<Long> {
        val search = searchCandidates(query)
        if (preferIds.isEmpty()) return search
        val preferred = rankKnown(preferIds, guideIds = preferIds.toHashSet()).map { it.id }
        return Tuner.preferFirst(preferred, search)
    }

    /**
     * Ranked matching channels for the match sheet: known event channels first, then title-search hits. Caps the list
     * so the sheet stays scannable; Tune still tries the full [candidates] list.
     */
    suspend fun rankedMatches(
        query: String,
        preferIds: List<Long>,
    ): List<RankedMatch> {
        val now = System.currentTimeMillis()
        val preferred = rankKnown(preferIds, guideIds = preferIds.toHashSet())
        val seen = preferred.mapTo(HashSet()) { it.id }
        val fromSearch =
            Tuner.rank(
                searchCandidateRows(query).map { it.candidate }.filter { it.id !in seen },
                now,
            )
        return (preferred + fromSearch).take(MATCH_SHEET_CAP).map { row ->
            RankedMatch(
                id = row.id,
                name = row.name,
                quality = Tuner.qualityLabel(row),
                guideMatch = row.guideMatch,
                knownGood = row.okAt > 0 && now - row.okAt < Tuner.OK_FOR_MS && row.okAt > row.deadAt,
            )
        }
    }

    /** Title / guide search only (no [preferIds] seed), ranked best first. */
    private suspend fun searchCandidates(query: String): List<Long> {
        val now = System.currentTimeMillis()
        val rows = searchCandidateRows(query)
        if (rows.isEmpty()) return emptyList()
        // A held channel the guide doesn't place the event on is a long shot: tried after everything else.
        val longShots = rows.filter { it.held && !it.guideMatch }.mapTo(HashSet()) { it.id }
        val (likely, rest) =
            Tuner
                .rank(rows.map { it.candidate }, now)
                .map { it.id }
                .partition { it !in longShots }
        return likely + rest
    }

    private data class SearchRow(
        val candidate: TuneCandidate,
        val held: Boolean,
    ) {
        val id: Long get() = candidate.id
        val guideMatch: Boolean get() = candidate.guideMatch
    }

    private suspend fun searchCandidateRows(query: String): List<SearchRow> {
        val words = Tuner.words(Search.normalize(query))
        // The admin's `auto_tune` switch: off, Tune finds nothing to try.
        if (words.isEmpty() || !ServerFlags.now.value.autoTune) return emptyList()
        val s = settings.settings.first()
        val now = System.currentTimeMillis()
        val rows =
            db.items().tuneCandidates(
                w1 = words[0],
                w2 = words.getOrElse(1) { "" },
                w3 = words.getOrElse(2) { "" },
                from = now,
                to = now + HOUR,
                hidden = s.hiddenKeys(),
                adult = s.showAdult,
            )
        // Hidden channels stay out, except sports, PPV and event slots: an empty slot may carry the event searched for.
        // A locked channel is never tried while the locks are shut: auto-tune opens streams without anyone picking one.
        return rows
            .filter { (!it.held || EventChannels.matches(it.name, it.groupName)) && !s.lockedNow(it.id, it.groupName) }
            .map {
                SearchRow(
                    candidate =
                        TuneCandidate(
                            id = it.id,
                            name = it.name,
                            group = it.groupName,
                            region = it.region,
                            nameMatch = it.nameMatch,
                            guideMatch = it.guideMatch,
                            okAt = it.okAt ?: 0,
                            deadAt = it.deadAt ?: 0,
                            height = it.height ?: 0,
                        ),
                    held = it.held,
                )
            }
    }

    /** Rank [ids] with stored health; [guideIds] are marked as guide matches for ranking. */
    private suspend fun rankKnown(
        ids: List<Long>,
        guideIds: Set<Long>,
    ): List<TuneCandidate> {
        if (ids.isEmpty()) return emptyList()
        val s = settings.settings.first()
        val items = db.items().getAll(ids).associateBy { it.id }
        val now = System.currentTimeMillis()
        // Few channels per event — one health lookup each keeps LibraryDao under detekt's TooManyFunctions.
        val candidates =
            ids.mapNotNull { id ->
                val item = items[id] ?: return@mapNotNull null
                if (s.lockedNow(item.id, item.groupName)) return@mapNotNull null
                val h = db.library().health(id)
                TuneCandidate(
                    id = item.id,
                    name = item.name,
                    group = item.groupName,
                    region = item.region,
                    nameMatch = true,
                    guideMatch = id in guideIds,
                    okAt = h?.okAt ?: 0,
                    deadAt = h?.deadAt ?: 0,
                    height = h?.height ?: 0,
                )
            }
        return Tuner.rank(candidates, now)
    }

    /**
     * Backup copies of live channel [id], best first: the same channel under another name ("US| ESPN FHD" for "ESPN
     * HD", see [ChannelCopies]), from the same country, ranked like auto-tune (recently dead last, then what played
     * before, then the sharpest picture). Empty when the setting is off or the name is too short to match safely.
     */
    suspend fun copies(id: Long): List<Long> {
        val s = settings.settings.first()
        if (!s.backupCopies) return emptyList()
        val item = db.items().get(id) ?: return emptyList()
        return Tuner.rank(copyCandidates(item, s), System.currentTimeMillis()).map { it.id }
    }

    /**
     * For the HQ button (Melvin, 2026-11-18): the channel itself and the best copy of each other picture quality
     * ([ChannelCopies.picture]), sharpest first. Fewer than two means there is nothing to switch to. Unlike [copies]
     * this doesn't need backup copies switched on, since the person picks the copy themselves.
     */
    suspend fun qualityCopies(id: Long): List<QualityCopy> {
        val s = settings.settings.first()
        val item = db.items().get(id) ?: return emptyList()
        val originals = originalNames()
        val own = ChannelCopies.picture(originals[item.id] ?: item.name)
        val others =
            Tuner
                .rank(copyCandidates(item, s), System.currentTimeMillis())
                .map { QualityCopy(it.id, it.name, ChannelCopies.picture(originals[it.id] ?: it.name)) }
                .filter { it.picture != own }
                .distinctBy { it.picture }
        if (others.isEmpty()) return emptyList()
        return (others + QualityCopy(item.id, item.name, own)).sortedByDescending { it.picture }
    }

    /** A renamed channel's copies are found by the provider's own name, tags and all (docs/decisions/lists.md). */
    private suspend fun originalNames(): Map<Long, String> = db.channelEdits().all().associate { it.itemId to it.originalName }

    /** Logos of the channel's copies, for picking one when changing its logo; doesn't need backup copies switched on. */
    suspend fun copyLogos(id: Long): List<String> {
        val s = settings.settings.first()
        val item = db.items().get(id) ?: return emptyList()
        val ids = copyCandidates(item, s).map { it.id }
        return db
            .items()
            .getAll(ids)
            .mapNotNull { it.logo?.takeIf(String::isNotBlank) }
            .filter { it != item.logo }
            .distinct()
            .take(MAX_LOGOS)
    }

    private suspend fun copyCandidates(
        item: ItemEntity,
        s: AppSettings,
    ): List<TuneCandidate> {
        val originals = originalNames()
        val key = ChannelCopies.key(originals[item.id] ?: item.name) ?: return emptyList()
        val rows = db.items().copyCandidates(item.id, Search.matchAll(key), s.hiddenKeys(), s.showAdult)
        return rows
            .filter { ChannelCopies.key(originals[it.id] ?: it.name) == key && ChannelCopies.sameRegion(it.region, item.region) }
            .filter { !s.lockedNow(it.id, it.groupName) }
            .map {
                TuneCandidate(
                    id = it.id,
                    name = it.name,
                    group = it.groupName,
                    region = it.region,
                    nameMatch = true,
                    guideMatch = false,
                    okAt = it.okAt ?: 0,
                    deadAt = it.deadAt ?: 0,
                    height = it.height ?: 0,
                )
            }
    }

    suspend fun played(
        id: Long,
        height: Int,
    ) {
        val old = db.library().health(id)
        db.library().saveHealth(ChannelHealthEntity(id, System.currentTimeMillis(), old?.deadAt ?: 0, height))
    }

    suspend fun failed(id: Long) {
        val old = db.library().health(id)
        db.library().saveHealth(ChannelHealthEntity(id, old?.okAt ?: 0, System.currentTimeMillis(), old?.height ?: 0))
    }

    /** A copy of a channel and how sharp its picture is ([ChannelCopies.picture]). */
    data class QualityCopy(
        val id: Long,
        val name: String,
        val picture: Int,
    )

    private companion object {
        const val HOUR = 3_600_000L

        /** Enough logos to choose from without a long row. */
        const val MAX_LOGOS = 12

        /** Match sheet stays short; auto-tune still walks the full candidate list. */
        const val MATCH_SHEET_CAP = 24
    }
}
