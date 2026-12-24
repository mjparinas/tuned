package com.tunedplayer.app.ui.details

import android.app.Application
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.SimilarTitles
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.CastMember
import com.tunedplayer.app.data.LibrarySources
import com.tunedplayer.app.data.Metadata
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.diagnostics.startActivitySafely
import com.tunedplayer.app.player.MiniPlayer
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.ui.library.WatchedButton
import com.tunedplayer.app.ui.offline.DownloadButton
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private const val RESUME_FROM_MS = 30_000L
private const val DONE = 0.95

internal fun Flow<List<HistoryEntity>>.movieResumable(): Flow<Boolean> = map { rows ->
    val h = rows.firstOrNull()
    h != null && h.positionMs > RESUME_FROM_MS && (h.durationMs <= 0 || h.positionMs < h.durationMs * DONE)
}

/** The TMDB details for one film or show: what the device has at once, then anything newer. */
class DetailsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    val item = MutableStateFlow<ItemEntity?>(null)
    val details = MutableStateFlow<Metadata?>(null)

    /** Where a started film was left, for "Resume" instead of "Play". */
    val resumable = MutableStateFlow(false)

    /** False until a key is set in Settings, so the page can say where ratings come from. */
    val hasKey = MutableStateFlow(true)

    /** Sources for the Play picker; null while idle, empty while looking up, two or more when the sheet should open. */
    val playSources = MutableStateFlow<List<LibrarySources.Source>?>(null)

    /** Playlist name while switching to play a copy from another on-device catalogue. */
    val switchingTo = MutableStateFlow<String?>(null)

    /** Playlist hits from TMDB recommendations for the open title; empty until loaded or when none match. */
    val similar = MutableStateFlow<List<SimilarTitle>>(emptyList())

    private var loaded: String? = null
    private var loadedTv: Boolean? = null
    private var similarFor: Long? = null

    private var movieJob: Job? = null
    private var detailsJob: Job? = null

    fun loadItem(id: Long) {
        movieJob?.cancel()
        resumable.value = false
        movieJob =
            viewModelScope.launchSafely("Details") {
                val found = container.db.items().get(id) ?: return@launchSafely
                item.value = found
                load(found.name, tv = false)
                container.db
                    .library()
                    .progressFor(listOf(id))
                    .movieResumable()
                    .collect { resumable.value = it }
            }
    }

    fun load(
        name: String,
        tv: Boolean,
    ) {
        if (loaded == name && loadedTv == tv) return
        loaded = name
        loadedTv = tv
        similar.value = emptyList()
        similarFor = null
        detailsJob?.cancel()
        detailsJob =
            viewModelScope.launchSafely("Details") {
                val cached = container.metadata.cached(name, tv)
                if (loaded != name || loadedTv != tv) return@launchSafely
                details.value = cached
                hasKey.value = container.metadata.hasKey()
                val fetched = container.metadata.details(name, tv)
                if (loaded != name || loadedTv != tv) return@launchSafely
                if (fetched != null) details.value = fetched
                val tmdbId = details.value?.tmdbId?.takeIf { it > 0 } ?: return@launchSafely
                fillSimilar(tmdbId, tv, name)
            }
    }

    /**
     * TMDB recommendations for [tmdbId], matched into the playlist (same path as For you's Because you watched…).
     * Unmatched titles are omitted; the open title is dropped.
     */
    private suspend fun fillSimilar(
        tmdbId: Long,
        tv: Boolean,
        excludeName: String,
    ) {
        if (similarFor == tmdbId) return
        similarFor = tmdbId
        val wanted = SimilarTitles.wanted(container.metadata.recommendationsWanted(tmdbId, tv), excludeName)
        if (wanted.isEmpty()) {
            similar.value = emptyList()
            return
        }
        val settings = container.settings.settings.first()
        val hidden = settings.hiddenKeys()
        val adult = settings.showAdult
        val items = container.db.items()
        similar.value =
            if (tv) {
                TitleMatch
                    .pick(
                        wanted,
                        SimilarTitles.LIMIT,
                        { it.showKey },
                        { it.showName },
                        { TitleMatch.year(it.showName, null) },
                    ) { title ->
                        val match = Search.match(title.title)
                        if (match.isEmpty()) emptyList() else items.searchShows(match, hidden, adult, LOOKUP)
                    }.map {
                        SimilarTitle("s:${it.showKey}", it.showName, it.logo, itemId = null, showKey = it.showKey)
                    }
            } else {
                TitleMatch
                    .pick(wanted, SimilarTitles.LIMIT, { it.id }, { it.name }, { it.year }) { title ->
                        val match = Search.match(title.title)
                        if (match.isEmpty()) emptyList() else items.searchMovies(match, hidden, adult, LOOKUP)
                    }.map {
                        SimilarTitle("m:${it.id}", it.name, it.logo, itemId = it.id, showKey = null)
                    }
            }
    }

    /**
     * Play: one source opens at once; more than one opens the quiet source picker. A source from another playlist
     * hangs up the mini player, switches (restore that copy), then plays — never two connections.
     */
    fun play(
        itemId: Long,
        onPlay: (Long) -> Unit,
    ) {
        val film = item.value?.takeIf { it.id == itemId }
        if (film == null) {
            onPlay(itemId)
            return
        }
        viewModelScope.launchSafely("Details", onError = { playSources.value = null }) {
            playSources.value = emptyList()
            val sources =
                LibrarySources.forFilm(
                    container.db,
                    container.playlistCopies,
                    container.credentials,
                    film,
                )
            if (sources.size <= 1) {
                playSources.value = null
                onPlay(sources.firstOrNull()?.itemId ?: itemId)
            } else {
                playSources.value = sources
            }
        }
    }

    fun pickSource(
        source: LibrarySources.Source,
        onPlay: (Long) -> Unit,
    ) {
        playSources.value = null
        val login = source.login
        if (login == null) {
            onPlay(source.itemId)
            return
        }
        switchingTo.value = login.label
        viewModelScope.launchSafely("Details", onError = { switchingTo.value = null }) {
            MiniPlayer.close()
            container.session.useLogin(login)
            switchingTo.value = null
            onPlay(source.itemId)
        }
    }

    fun dismissSources() {
        playSources.value = null
    }

    private companion object {
        const val LOOKUP = 8
    }
}

/**
 * A film's page, opened by tapping its poster: the backdrop across the top, poster and title over its lower edge,
 * then the rating, genres, Play and Trailer, the summary, the cast and similar titles in the playlist. Everything
 * comes from the device once seen.
 */
@Composable
fun MovieScreen(
    itemId: Long,
    onPlay: (Long) -> Unit,
    onBack: () -> Unit,
    onOpenPerson: (CastMember) -> Unit = {},
    onOpenMovie: (Long) -> Unit = {},
    onOpenShow: (String, String) -> Unit = { _, _ -> },
    vm: DetailsViewModel = viewModel(),
) {
    val start = rememberStartFocus()

    LaunchedEffect(itemId) { vm.loadItem(itemId) }
    val item by vm.item.collectAsStateWithLifecycle()
    val details by vm.details.collectAsStateWithLifecycle()
    val hasKey by vm.hasKey.collectAsStateWithLifecycle()
    val resumable by vm.resumable.collectAsStateWithLifecycle()
    val playSources by vm.playSources.collectAsStateWithLifecycle()
    val switchingTo by vm.switchingTo.collectAsStateWithLifecycle()
    val similar by vm.similar.collectAsStateWithLifecycle()
    // A Surface, not just a background colour: it also sets the text and icon colour for the theme. Without it the
    // title and the icon buttons fell back to black, unreadable in dark mode.
    Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize()) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .navigationBarsPadding(),
            ) {
                DetailsBackdrop(details?.backdrop ?: details?.poster ?: item?.logo, onBack)
                Row(Modifier.padding(horizontal = 20.dp).offset(y = (-72).dp)) {
                    AsyncImage(
                        model = details?.poster ?: item?.logo ?: R.drawable.placeholder_poster,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier =
                            Modifier
                                .width(112.dp)
                                .aspectRatio(2f / 3f)
                                .shadow(12.dp, RoundedCornerShape(12.dp))
                                .clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
                    )
                    Spacer(Modifier.width(16.dp))
                    Column(Modifier.padding(top = 56.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        TitleArt(details?.title ?: Titles.display(item?.name.orEmpty()), details?.logo)
                        // Scores sit full-width under the poster row — beside the title they were clipped and scrolled.
                        MetaLine(details, includeScores = false)
                    }
                }
                Column(
                    Modifier.padding(horizontal = 20.dp).offset(y = (-56).dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    details?.let { if (it.hasExternalScores()) ScoreBadges(it) }
                    // Every action on the film in sight, wrapping to a second line on a narrow phone rather than squeezing.
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        itemVerticalAlignment = Alignment.CenterVertically,
                    ) {
                        // On a TV the remote starts on Play, so OK plays (or resumes) straight away.
                        Button(
                            onClick = { vm.play(itemId, onPlay) },
                            contentPadding = PaddingValues(horizontal = 28.dp, vertical = 12.dp),
                            modifier = Modifier.startFocus(start),
                        ) {
                            Icon(Icons.Filled.PlayArrow, null)
                            Spacer(Modifier.width(8.dp))
                            Text(stringResource(if (resumable) R.string.details_resume else R.string.details_play))
                        }
                        details?.trailer?.let { TrailerButton(it) }
                        item?.let {
                            DownloadButton(it)
                            WatchedButton(it.id)
                            FilmPicks(it.id)
                        }
                    }
                    DetailsBody(
                        details,
                        hasKey,
                        similar = similar,
                        onOpenSimilarMovie = onOpenMovie,
                        onOpenSimilarShow = onOpenShow,
                        onOpenPerson = onOpenPerson,
                    )
                }
            }
            if (playSources != null && playSources!!.size > 1) {
                SourcePicker(
                    sources = playSources!!,
                    onPick = { vm.pickSource(it, onPlay) },
                    onDismiss = vm::dismissSources,
                )
            }
            switchingTo?.let { name ->
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(Color.Black.copy(alpha = 0.45f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        CircularProgressIndicator()
                        Text(stringResource(R.string.search_switching_playlist, name), color = Color.White)
                    }
                }
            }
        }
    }
}

/** The wide picture at the top, fading into the page, with Back over it. Shared by films and TV shows. */
@Composable
fun DetailsBackdrop(
    image: String?,
    onBack: () -> Unit,
) {
    val background = MaterialTheme.colorScheme.background
    // On a 16:9 TV, a phone-tall backdrop is taller than the screen, so the title, poster and cast start below the
    // fold. Cap the hero to a band of the window; phones use a 4:3 frame (taller than 16:10) so the backdrop reads
    // bigger on tall handsets (Melvin, 2026-12-14). Use the window size, not Configuration's rounded screenHeightDp
    // (Lint ConfigurationScreenWidthHeight).
    val size =
        if (isTelevision()) {
            val screenHeight =
                with(LocalDensity.current) {
                    LocalWindowInfo.current.containerSize.height
                        .toDp()
                }
            Modifier.fillMaxWidth().height(tvDetailsBackdropHeight(screenHeight))
        } else {
            Modifier.fillMaxWidth().aspectRatio(PHONE_DETAILS_BACKDROP_ASPECT)
        }
    Box(size) {
        AsyncImage(
            model = image ?: R.drawable.placeholder_backdrop,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceContainerHigh),
        )
        Box(
            Modifier
                .fillMaxSize()
                .background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.45f), 0.35f to Color.Transparent, 1f to background)),
        )
        IconButton(
            onClick = onBack,
            colors = IconButtonDefaults.iconButtonColors(containerColor = Color.Black.copy(alpha = 0.35f), contentColor = Color.White),
            modifier = Modifier.statusBarsPadding().padding(8.dp),
        ) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
        }
    }
}

/**
 * How tall the cinematic backdrop is on a TV. Kept under half the window so the overlapping title and poster stay
 * above the fold on short 16:9 sets (Melvin's Shield is about 480 dp tall).
 */
fun tvDetailsBackdropHeight(screenHeight: Dp): Dp = screenHeight.coerceAtLeast(0.dp) * TV_BACKDROP_OF_SCREEN

private const val TV_BACKDROP_OF_SCREEN = 0.42f

/** Phone film/show hero width÷height. 4:3 is taller than the old 16:10 so more of the backdrop shows on tall phones. */
internal const val PHONE_DETAILS_BACKDROP_ASPECT = 4f / 3f

/** Age rating, year and runtime on one line; Tomatometer / Popcornmeter / IMDb when MDBList has them. */
@Composable
fun MetaLine(
    details: Metadata?,
    includeScores: Boolean = true,
) {
    if (details == null) return
    val locale = LocalConfiguration.current.locales[0]
    val hasExternal = details.hasExternalScores()
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            details.certification?.let { CertificationChip(it) }
            // TMDB's star stays when external scores aren't on the device yet.
            if (!hasExternal) {
                details.rating?.let { RatingChip(String.format(locale, "%.1f", it)) }
            }
            listOfNotNull(details.year, details.runtime).joinToString(" · ").takeIf { it.isNotEmpty() }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (includeScores && hasExternal) ScoreBadges(details)
    }
}

/** True when MDBList left Tomatometer, Popcornmeter or IMDb on this title. */
fun Metadata.hasExternalScores(): Boolean = tomatoMeter != null || popcornMeter != null || imdbRating != null

/** PG-13 / TV-14 from TMDB on the film and show page (age rating, beside the star score). */
@Composable
private fun CertificationChip(text: String) {
    val label = stringResource(R.string.details_age_rating, text)
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        modifier = Modifier.semantics { contentDescription = label },
    ) {
        Text(
            text,
            Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
private fun RatingChip(text: String) {
    Surface(shape = RoundedCornerShape(6.dp), color = MaterialTheme.colorScheme.primaryContainer) {
        Row(Modifier.padding(horizontal = 8.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Star, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onPrimaryContainer)
            Spacer(Modifier.width(4.dp))
            Text(
                stringResource(R.string.details_rating, text),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
            )
        }
    }
}

/**
 * Genres and summary; on a film page, also the cast and similar titles. A show page leaves [credits] off and draws
 * [DetailsCredits] after the episodes, so picking an episode comes first. In a build without a ratings key, one line
 * saying so. Tapping someone in the cast opens their films and shows; a similar poster opens that title's page.
 */
@Composable
fun DetailsBody(
    details: Metadata?,
    hasKey: Boolean,
    modifier: Modifier = Modifier,
    similar: List<SimilarTitle> = emptyList(),
    onOpenSimilarMovie: (Long) -> Unit = {},
    onOpenSimilarShow: (String, String) -> Unit = { _, _ -> },
    onOpenPerson: (CastMember) -> Unit = {},
    credits: Boolean = true,
) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (details == null) {
            if (!hasKey) {
                Text(
                    stringResource(R.string.details_no_key),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            return@Column
        }
        if (details.genres.isNotEmpty()) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                details.genres.forEach { genre ->
                    Surface(shape = RoundedCornerShape(50), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                        Text(genre, Modifier.padding(horizontal = 12.dp, vertical = 6.dp), style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
        details.overview?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
        if (credits) {
            DetailsCredits(
                details,
                similar = similar,
                onOpenSimilarMovie = onOpenSimilarMovie,
                onOpenSimilarShow = onOpenSimilarShow,
                onOpenPerson = onOpenPerson,
            )
        }
    }
}

/** Cast, then similar titles in the playlist. A show page puts this after its episodes. */
@Composable
fun DetailsCredits(
    details: Metadata?,
    similar: List<SimilarTitle> = emptyList(),
    modifier: Modifier = Modifier,
    onOpenSimilarMovie: (Long) -> Unit = {},
    onOpenSimilarShow: (String, String) -> Unit = { _, _ -> },
    onOpenPerson: (CastMember) -> Unit = {},
) {
    if (details == null) return
    if (details.cast.isEmpty() && similar.isEmpty()) return
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (details.cast.isNotEmpty()) {
            Text(stringResource(R.string.details_cast), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            CastRow(details.cast, onOpenPerson)
        }
        SimilarTitlesRow(similar, onOpenSimilarMovie, onOpenSimilarShow)
    }
}

@Composable
internal fun CastRow(
    cast: List<CastMember>,
    onOpen: (CastMember) -> Unit,
) {
    val shape = RoundedCornerShape(12.dp)
    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        items(cast) { person ->
            var lit by remember { mutableStateOf(false) }
            Column(
                Modifier
                    .width(84.dp)
                    .onFocusChanged { lit = it.hasFocus }
                    .clickable(onClickLabel = stringResource(R.string.person_open, person.name)) { onOpen(person) }
                    .focusGrow(lit)
                    .focusRing(shape, MaterialTheme.colorScheme.primary, focused = lit)
                    .clip(shape)
                    .padding(4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                AsyncImage(
                    model = person.photo,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(68.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh),
                )
                Spacer(Modifier.height(6.dp))
                Text(person.name, style = MaterialTheme.typography.labelMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                person.character?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/** Opens the trailer in YouTube (or the browser). */
@Composable
fun TrailerButton(videoId: String) {
    val context = LocalContext.current
    OutlinedButton(
        onClick = {
            context.startActivitySafely(Intent(Intent.ACTION_VIEW, "https://www.youtube.com/watch?v=$videoId".toUri()), "Trailer")
        },
        contentPadding = ButtonDefaults.ButtonWithIconContentPadding,
    ) {
        Icon(Icons.Filled.Movie, null)
        Spacer(Modifier.width(8.dp))
        Text(stringResource(R.string.details_trailer))
    }
}
