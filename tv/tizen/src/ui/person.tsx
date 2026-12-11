// An actor's page: photo, biography, then every movie and show they were in, oldest first, with what's in the
// playlist marked and openable (docs/decisions/people.md). Cast OK on a movie or show page opens this.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { searchAll } from "@tuned/shared/search";
import { creditKey, findCreditInPlaylist, type Credit, type PersonPage } from "@tuned/shared/tmdb";
import { kindItems, shows, visibleItems } from "../app.ts";
import { tmdb } from "../tmdb-client.ts";
import { open } from "./nav.ts";
import { Screen, Spinner } from "./parts.tsx";
import { t } from "../strings.ts";

type InPlaylist = { kind: "movie"; item: Item } | { kind: "show"; item: Item };

export function PersonPageScreen(props: { personId: number; name: string }) {
    const [page, setPage] = useState<PersonPage | null>(null);
    const [loading, setLoading] = useState(true);
    const [playable, setPlayable] = useState<Record<string, InPlaylist>>({});
    const [onlyPlayable, setOnlyPlayable] = useState(false);

    useEffect(() => {
        let live = true;
        setLoading(true);
        setPage(null);
        setPlayable({});
        void (async () => {
            try {
                const id = props.personId > 0 ? props.personId : ((await tmdb.searchPerson(props.name)) ?? 0);
                if (!id || !live) {
                    if (live) setLoading(false);
                    return;
                }
                const found = await tmdb.person(id);
                if (!live) return;
                setPage(found);
                if (found)
                    void matchCredits(found.credits).then((map) => {
                        if (live) setPlayable(map);
                    });
            } catch {
                if (live) setPage(null);
            } finally {
                if (live) setLoading(false);
            }
        })();
        return () => {
            live = false;
        };
    }, [props.personId, props.name]);

    const credits = useMemo(() => {
        if (!page) return [];
        return onlyPlayable ? page.credits.filter((c) => creditKey(c) in playable) : page.credits;
    }, [page, onlyPlayable, playable]);

    return (
        <Screen class="detail person">
            <div class="detail-text person-body">
                <h1>{page?.name || props.name}</h1>
                {loading && !page ? (
                    <p class="muted">
                        <Spinner small /> {t.gettingDetails}
                    </p>
                ) : !page ? (
                    <p class="muted">{tmdb.enabled ? t.personUnavailable : t.detailsFailed}</p>
                ) : (
                    <>
                        <div class="person-header">
                            {page.photo ? (
                                <img class="person-photo" src={page.photo} alt="" />
                            ) : (
                                <div class="person-photo empty">{page.name.slice(0, 1)}</div>
                            )}
                            {page.biography ? <p class="plot person-bio">{page.biography}</p> : null}
                        </div>
                        <div class="groups" data-row>
                            <button
                                type="button"
                                class={onlyPlayable ? "chip picked" : "chip"}
                                data-focus
                                data-start
                                onClick={() => setOnlyPlayable((v) => !v)}
                            >
                                {t.personInPlaylist(Object.keys(playable).length)}
                            </button>
                        </div>
                        <div class="person-credits" data-row>
                            {credits.map((credit) => {
                                const target = playable[creditKey(credit)];
                                return (
                                    <CreditRow
                                        key={creditKey(credit)}
                                        credit={credit}
                                        playable={!!target}
                                        onOpen={() => {
                                            if (!target) return;
                                            open(
                                                target.kind === "movie"
                                                    ? { name: "movie", item: target.item }
                                                    : { name: "show", item: target.item },
                                            );
                                        }}
                                    />
                                );
                            })}
                        </div>
                        {!credits.length ? <p class="muted">{onlyPlayable ? t.personNoneInPlaylist : t.personNoCredits}</p> : null}
                        <p class="muted person-source">{t.detailsSource}</p>
                    </>
                )}
            </div>
        </Screen>
    );
}

function CreditRow(props: { credit: Credit; playable: boolean; onOpen: () => void }) {
    const { credit, playable } = props;
    const year = credit.date?.slice(0, 4) || t.personUpcoming;
    const kind = credit.tv ? t.personShow : t.personMovie;
    const episodes = credit.episodes != null ? t.personEpisodes(credit.episodes) : null;
    const meta = [year, kind, episodes].filter(Boolean).join(" · ");
    return (
        <button
            type="button"
            class={`person-credit${playable ? "" : " dimmed"}`}
            data-focus
            disabled={!playable}
            aria-label={playable ? `${credit.title}, ${t.personInYourPlaylist}` : credit.title}
            onClick={() => playable && props.onOpen()}
        >
            {credit.poster ? <img class="person-poster" src={credit.poster} alt="" /> : <div class="person-poster empty" />}
            <div class="person-credit-text">
                <div class="name">{credit.title}</div>
                <div class="muted">{meta}</div>
                {credit.character ? <div class="muted">{t.personAs(credit.character)}</div> : null}
            </div>
            {playable ? (
                <span class="person-play" aria-hidden="true">
                    ▶
                </span>
            ) : null}
        </button>
    );
}

async function matchCredits(credits: readonly Credit[]): Promise<Record<string, InPlaylist>> {
    const [movies, series] = await Promise.all([kindItems("movie"), kindItems("series")]);
    const movieList = visibleItems(movies);
    const showList = visibleItems(shows(series));
    const found: Record<string, InPlaylist> = {};
    for (const credit of credits) {
        if (credit.tv) {
            const narrowed = searchAll(showList, credit.title, (i) => i.showName ?? i.name, 50);
            const hit = findCreditInPlaylist(credit, narrowed.length ? narrowed : showList, (i) => i.showName ?? i.name);
            if (hit) found[creditKey(credit)] = { kind: "show", item: hit };
        } else {
            const narrowed = searchAll(movieList, credit.title, (i) => i.name, 50);
            const hit = findCreditInPlaylist(credit, narrowed.length ? narrowed : movieList, (i) => i.name);
            if (hit) found[creditKey(credit)] = { kind: "movie", item: hit };
        }
    }
    return found;
}
