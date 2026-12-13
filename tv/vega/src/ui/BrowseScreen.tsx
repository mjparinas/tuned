// Movies and Shows: the tabs along the top, categories down the left and posters beside them, in the order the tab's
// Sort button says (Playlist order by default, as on Android; docs/decisions/playlist.md), with Continue watching first
// when something is half watched. Both are windowed lists, so only the posters
// on screen exist. The saved ones show at once; with none saved yet, the download's steps fill the screen.
import { episodesWithNew } from "@tuned/shared/seen";
import * as React from "react";
import { FlatList, Text, View } from "react-native";
import { GENRE_WORDS } from "@tuned/shared/genre-strings";
import { CONTINUE, FAVOURITES, LIST, type AppModel, type State } from "../app/model";
import type { Category, Title } from "../core/models";
import { ContinueEdit } from "./ContinueEdit";
import { GenreFiltersPanel, genresChipLabelFor } from "./GenreFilters";
import { CategoryRow } from "./LiveScreen";
import { ProgressLines } from "./LoadingScreen";
import { Button, FadeImage, Focusable, Screen, Skeleton, Spinner } from "./parts";
import { language, t } from "./strings";
import { TopBar } from "./TopBar";
import { colours, useDp } from "./theme";

const COLUMNS = 5;
const POSTER_W = 110;
const POSTER_H = 165;
const ROW = POSTER_H + 58;
const GROW_ROOM = 6;

/**
 * The poster, or the name on a card when the provider has no picture (or it doesn't load), with how far in it was left
 * along its foot when it is in Continue watching.
 */
export function Poster({
    title,
    width,
    height,
    watched,
    progress,
}: {
    title: Title;
    width: number;
    height: number;
    watched?: boolean;
    /** 0 to 1: how far in it was left. */
    progress?: number | null;
}) {
    const dp = useDp();
    const [broken, setBroken] = React.useState(false);
    return (
        <View
            style={{
                width,
                height,
                borderRadius: dp(10),
                backgroundColor: colours.card2,
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
            }}
        >
            {title.poster && !broken ? (
                <FadeImage source={{ uri: title.poster }} resizeMode="cover" style={{ width, height }} onError={() => setBroken(true)} />
            ) : (
                <Text
                    numberOfLines={4}
                    style={{ color: colours.muted, fontSize: dp(13), fontWeight: "600", textAlign: "center", padding: dp(8) }}
                >
                    {title.name}
                </Text>
            )}
            {watched ? (
                <View
                    accessibilityLabel={t.watched}
                    style={{
                        position: "absolute",
                        top: dp(6),
                        left: dp(6),
                        width: dp(22),
                        height: dp(22),
                        borderRadius: dp(11),
                        backgroundColor: "rgba(0,0,0,0.55)",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <Text style={{ color: "#fff", fontSize: dp(13), fontWeight: "700" }}>✓</Text>
                </View>
            ) : null}
            {progress != null && progress > 0 ? (
                <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: dp(4), backgroundColor: "rgba(0,0,0,0.55)" }}
                >
                    <View
                        style={{
                            height: "100%",
                            width: `${Math.round(Math.min(1, progress) * 100)}%`,
                            backgroundColor: colours.primary,
                        }}
                    />
                </View>
            ) : null}
        </View>
    );
}

function PosterCard({
    title,
    favourite,
    watched,
    progress,
    subtitle,
    onPress,
    start,
    showFocused,
}: {
    title: Title;
    favourite: boolean;
    watched?: boolean;
    progress?: number | null;
    subtitle?: string | null;
    onPress: () => void;
    start?: boolean;
    showFocused?: boolean;
}) {
    const dp = useDp();
    const meta = subtitle ?? [title.year, title.rating ? t.rating(title.rating) : null].filter(Boolean).join("  ·  ");
    const label = [
        title.name,
        title.year ? String(title.year) : null,
        watched ? t.watched : null,
        progress != null && progress > 0 ? t.percentWatched(Math.round(Math.min(1, progress) * 100)) : null,
        subtitle,
    ]
        .filter(Boolean)
        .join(", ");
    return (
        <Focusable
            start={start}
            showFocused={showFocused}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            motion="scale"
            style={{ width: dp(POSTER_W + 12), height: dp(ROW - 6), padding: dp(4), marginRight: dp(4), marginBottom: dp(6) }}
            focusedStyle={{ backgroundColor: colours.card2 }}
        >
            {() => (
                <View style={{ gap: dp(4) }}>
                    <View>
                        <Poster title={title} width={dp(POSTER_W)} height={dp(POSTER_H)} watched={watched} progress={progress} />
                        {favourite ? (
                            <Text
                                accessibilityLabel={t.favourites}
                                style={{
                                    position: "absolute",
                                    top: dp(6),
                                    right: dp(6),
                                    color: colours.primary,
                                    fontSize: dp(16),
                                    textShadowColor: "#000",
                                    textShadowRadius: 4,
                                }}
                            >
                                ★
                            </Text>
                        ) : null}
                    </View>
                    <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(13), fontWeight: "500" }}>
                        {title.name}
                    </Text>
                    {meta ? (
                        <Text numberOfLines={1} style={{ color: colours.muted, fontSize: dp(11) }}>
                            {meta}
                        </Text>
                    ) : null}
                </View>
            )}
        </Focusable>
    );
}

export function BrowseScreen({
    model,
    state,
    kind,
    focusTitle,
}: {
    model: AppModel;
    state: State;
    kind: "movies" | "shows";
    focusTitle?: string;
}) {
    const dp = useDp();
    const library = state.library;
    const load = state.libraryLoad;
    const all = React.useMemo(() => model.shownTitles(kind), [model, library, kind, state.prefs]);
    const categoryList = React.useMemo(() => model.shownCategories(kind), [model, library, kind, state.prefs]);
    const category = kind === "movies" ? state.movieCategory : state.showCategory;
    const order = kind === "movies" ? state.prefs.sortMovies : state.prefs.sortShows;
    const watching = React.useMemo(() => model.continueTitles(kind), [model, all, state.watching]);
    // How far in each half-watched title was left, for the bar along its poster's foot (the newest entry per title).
    const leftAt = React.useMemo(() => {
        const out = new Map<string, number>();
        for (const w of state.watching) if (w.length > 0 && !out.has(w.titleId)) out.set(w.titleId, w.at / w.length);
        return out;
    }, [state.watching]);
    // Continue watching › Edit, with Edit where the other categories have Sort, as on Android TV (ContinueHeader).
    const [editing, setEditing] = React.useState(false);
    const closeEdit = React.useCallback(() => setEditing(false), []);
    const counts = React.useMemo(() => {
        const out = new Map<string, number>();
        for (const title of all) out.set(title.categoryId, (out.get(title.categoryId) ?? 0) + 1);
        return out;
    }, [all]);
    const titleLanguage = kind === "movies" ? state.movieLanguage : state.showLanguage;
    const genres = kind === "movies" ? state.movieGenres : state.showGenres;
    const [genresOpen, setGenresOpen] = React.useState(false);
    const languages = React.useMemo(() => model.titleLanguages(kind), [model, all, kind, state.prefs]);
    const titles = React.useMemo(
        () => model.visibleTitles(kind),
        [
            model,
            all,
            kind,
            category,
            titleLanguage,
            genres,
            state.genreMasks,
            state.favourites,
            order,
            state.watching,
            state.lists,
            order === "rating" ? state.details : null,
        ],
    );
    const rows = React.useMemo(() => {
        const out: Title[][] = [];
        for (let i = 0; i < titles.length; i += COLUMNS) out.push(titles.slice(i, i + COLUMNS));
        return out;
    }, [titles]);
    const favouriteCount = React.useMemo(() => all.filter((x) => state.favourites.has(x.id)).length, [all, state.favourites]);
    // Your own lists that hold a movie, after Favourites; shows aren't added to lists, as on Samsung (lists.md).
    const lists = React.useMemo(
        () => (kind === "movies" ? model.listCategories("movies") : []),
        [model, all, kind, state.lists, state.profileId, state.account],
    );
    const categories: (Category | null)[] = [
        ...(watching.length || category === CONTINUE ? [{ id: CONTINUE, name: t.continueWatching }] : []),
        null,
        ...(favouriteCount || category === FAVOURITES ? [{ id: FAVOURITES, name: t.favourites }] : []),
        ...lists.map((l) => ({ id: l.id, name: l.name })),
        ...categoryList.filter((c) => counts.has(c.id)),
    ];
    const allName = kind === "movies" ? t.allMovies : t.allShows;
    const heading =
        category === CONTINUE
            ? t.continueWatching
            : category === FAVOURITES
              ? t.favourites
              : category?.startsWith(LIST)
                ? (lists.find((l) => l.id === category)?.name ?? "")
                : category
                  ? (categoryList.find((c) => c.id === category)?.name ?? "")
                  : allName;
    const count = kind === "movies" ? t.movieCount(titles.length) : t.showCount(titles.length);
    const open = state.title && state.title.kind === (kind === "movies" ? "movie" : "show") ? state.title.id : null;
    const startId = open && titles.some((x) => x.id === open) ? open : titles[0]?.id;
    const startRow = Math.max(0, Math.floor(titles.findIndex((x) => x.id === startId) / COLUMNS));

    const status = load.busy ? (
        library ? (
            <Spinner
                line={
                    load.progress
                        ? t.refreshStep(t.refreshingLibrary, load.progress.step, load.progress.steps, load.progress.label)
                        : t.refreshingLibrary
                }
            />
        ) : null
    ) : load.result && !load.result.ok && library ? (
        <Text numberOfLines={2} style={{ color: colours.danger, fontSize: dp(13), textAlign: "right" }}>
            {t.libraryFailed}
        </Text>
    ) : null;

    if (genresOpen) {
        return <GenreFiltersPanel model={model} state={state} kind={kind} onClose={() => setGenresOpen(false)} />;
    }

    const genreWords = GENRE_WORDS[language];
    const emptyGenres =
        !!library &&
        !titles.length &&
        genres.length > 0 &&
        category !== CONTINUE &&
        !state.genreProgress &&
        all.some((x) => x.id in state.genreMasks);

    let body: React.ReactNode;
    if (!library) {
        const failed = !load.busy && load.result && !load.result.ok;
        body = (
            <View style={{ flex: 1, justifyContent: "center", maxWidth: dp(560), gap: dp(18) }}>
                <Text style={{ color: colours.text, fontSize: dp(26), fontWeight: "600" }}>{t.gettingLibrary}</Text>
                {failed ? (
                    <>
                        <Text style={{ color: colours.danger, fontSize: dp(16), lineHeight: dp(24) }}>{load.result!.text}</Text>
                        <View style={{ flexDirection: "row" }}>
                            <Button label={t.tryAgain} filled start onPress={() => void model.refreshLibrary()} />
                        </View>
                    </>
                ) : state.refresh.busy && !load.busy ? (
                    <ProgressLines progress={state.refresh.progress ?? null} />
                ) : (
                    <ProgressLines progress={load.progress ?? null} />
                )}
                {failed ? null : <Skeleton kind="posters" count={4} />}
            </View>
        );
    } else {
        body = (
            <View style={{ flex: 1, flexDirection: "row", gap: dp(20), marginTop: dp(14) }}>
                <View style={{ width: dp(230) }}>
                    <FlatList
                        data={categories}
                        keyExtractor={(c) => c?.id ?? "all"}
                        renderItem={({ item }) => (
                            <CategoryRow
                                name={item ? item.name : allName}
                                count={
                                    item
                                        ? item.id === FAVOURITES
                                            ? favouriteCount
                                            : item.id === CONTINUE
                                              ? watching.length
                                              : (lists.find((l) => l.id === item.id)?.count ?? counts.get(item.id))
                                        : all.length
                                }
                                selected={(item?.id ?? null) === category}
                                onPress={() => model.pickBrowseCategory(kind, item?.id ?? null)}
                            />
                        )}
                        initialNumToRender={14}
                        windowSize={5}
                    />
                </View>
                <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: dp(12), marginBottom: dp(10) }}>
                        <Text numberOfLines={1} style={{ color: colours.text, fontSize: dp(22), fontWeight: "600", flexShrink: 1 }}>
                            {heading}
                        </Text>
                        <Text style={{ color: colours.muted, fontSize: dp(13), flex: 1 }}>{count}</Text>
                        {category === CONTINUE ? (
                            <Button label={t.continueEdit} onPress={() => setEditing(true)} />
                        ) : (
                            <>
                                <Button label={t.sortButton(t.sortNames[order])} onPress={() => void model.nextSort(kind)} />
                                {languages.length > 1 ? (
                                    <Button
                                        label={
                                            titleLanguage
                                                ? (t.languageNames[titleLanguage.code as keyof typeof t.languageNames] ??
                                                  titleLanguage.code)
                                                : t.liveFiltersLanguage
                                        }
                                        onPress={() => {
                                            const i = titleLanguage ? languages.findIndex((l) => l.code === titleLanguage.code) : -1;
                                            const next = i + 1 >= languages.length ? null : languages[i + 1]!;
                                            model.setTitleLanguage(kind, next);
                                        }}
                                    />
                                ) : null}
                                <Button label={genresChipLabelFor(genres)} onPress={() => setGenresOpen(true)} />
                            </>
                        )}
                    </View>
                    {state.genreProgress ? (
                        <Text style={{ color: colours.muted, fontSize: dp(13), marginBottom: dp(8) }}>
                            {state.genreProgress.total
                                ? genreWords.progress(state.genreProgress.done, state.genreProgress.total)
                                : genreWords.preparing}
                        </Text>
                    ) : null}
                    {emptyGenres ? (
                        <View style={{ flex: 1, justifyContent: "center", gap: dp(14), maxWidth: dp(480) }}>
                            <Text style={{ color: colours.muted, fontSize: dp(16) }}>{genreWords.none}</Text>
                            <Button label={genreWords.clear} filled start onPress={() => model.setTitleGenres(kind, [])} />
                        </View>
                    ) : rows.length ? (
                        <FlatList
                            key={`${kind}:${category ?? "all"}:${order}`}
                            data={rows}
                            keyExtractor={(row) => row[0].id}
                            // Room for a focused poster to grow without the list's edge cutting its outline.
                            contentContainerStyle={{ paddingLeft: dp(GROW_ROOM), paddingTop: dp(GROW_ROOM) }}
                            getItemLayout={(_, index) => ({ length: dp(ROW), offset: dp(GROW_ROOM) + dp(ROW) * index, index })}
                            initialScrollIndex={startRow}
                            initialNumToRender={3}
                            maxToRenderPerBatch={3}
                            windowSize={5}
                            removeClippedSubviews
                            renderItem={({ item: row }) => (
                                <View style={{ flexDirection: "row", height: dp(ROW) }}>
                                    {row.map((title) => {
                                        const n = kind === "shows" ? model.newEpisodesFor(title) : 0;
                                        const count =
                                            kind === "shows"
                                                ? (state.library?.deferredEpisodes?.[title.id]?.length ??
                                                  title.episodes?.length ??
                                                  state.episodes[title.id]?.length ??
                                                  0)
                                                : 0;
                                        const countText = count > 0 ? t.episodeCount(count) : null;
                                        const subtitle =
                                            kind === "shows"
                                                ? countText && n > 0
                                                    ? episodesWithNew(countText, t.newEpisodes(n))
                                                    : (countText ?? (n > 0 ? t.newEpisodes(n) : null))
                                                : null;
                                        return (
                                            <PosterCard
                                                key={title.id}
                                                title={title}
                                                favourite={state.favourites.has(title.id)}
                                                watched={kind === "movies" ? state.watchedIds.has(title.id) : model.showWatched(title)}
                                                progress={leftAt.get(title.id) ?? null}
                                                subtitle={subtitle}
                                                start={title.id === startId}
                                                showFocused={title.id === focusTitle}
                                                onPress={() => void model.openTitle(title)}
                                            />
                                        );
                                    })}
                                </View>
                            )}
                        />
                    ) : (
                        <Text style={{ color: colours.muted, fontSize: dp(15) }}>{kind === "movies" ? t.noMovies : t.noShows}</Text>
                    )}
                </View>
            </View>
        );
    }

    if (editing) return <ContinueEdit model={model} state={state} kind={kind} titles={watching} onClose={closeEdit} />;
    return (
        <Screen>
            <TopBar model={model} state={state} tab={kind} status={status} />
            {body}
        </Screen>
    );
}
