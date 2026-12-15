// The simulator's player (docs/decisions/website.md#the-simulator-2026-12-14): only video until a tap, its tools as
// buttons in the top row (never behind a three-dot menu), the panels they open, skip buttons, reconnecting to a
// backup copy, the mini player, casting with the phone as the remote, and Tune finding a working stream.
import { CAST_DEVICES, CHANNEL, CHANNELS, FILM, SHOW } from "./data.js";
import { eventById, eventChannels, onNow } from "./model.js";
import { btn, clock, duration, esc, ic, logo } from "./ui.js";

/** What's playing, in words: the title, the line under it, the picture's colour and the stream's pills. */
export function nowPlaying(p) {
    if (p.kind === "live" || p.kind === "radio") {
        const c = CHANNEL[p.id];
        const now = onNow(c);
        return {
            title: c.name,
            sub: p.catchup ? `Catch-up · ${p.catchup}` : (now?.title ?? (c.radio ? "Radio" : "Live")),
            hue: c.hue,
            pills: c.radio
                ? ["AAC", "STEREO"]
                : [{ "4K": "2160p", FHD: "1080p", HD: "720p", SD: "576p" }[p.quality] ?? "1080p", "50 FPS", "AAC", "STEREO"],
            ch: c,
        };
    }
    if (p.kind === "film") {
        const f = FILM[p.id];
        return { title: f.title, sub: `${f.year} · ${f.genres.join(", ")}`, hue: f.art[0], pills: ["1080p", "24 FPS", "EAC3", "5.1"] };
    }
    const x = SHOW[p.id];
    return {
        title: x.seasons[p.season][p.ep],
        sub: `${x.title} · S${p.season + 1} E${p.ep + 1}`,
        hue: x.art[0],
        pills: ["1080p", "24 FPS", "AAC", "STEREO"],
    };
}

const tool = (a, v, icon, label, t, on = false) =>
    btn(a, v, ic(icon), { label, t, cls: `pl-tool${on ? " on" : ""}`, pressed: on ? "true" : null });

function panel(s, p) {
    const opt = (a, v, label, on, t) =>
        btn(a, v, `${on ? ic("check", 18) : '<span class="ic-space"></span>'}<span>${label}</span>`, {
            cls: `opt${on ? " on" : ""}`,
            t,
            k: `opt-${a}-${v}`,
            pressed: String(on),
        });
    const head = (title) =>
        `<div class="panel-head"><b>${title}</b>${btn("panel", "", ic("close"), { label: "Close", cls: "icon-btn", t: "panel-close" })}</div>`;
    const c = s.captions;
    switch (p.panel) {
        case "captions":
            return `${head("Captions")}
${opt("ccTrack", "Off", "Off", !c.on, "cc-off")}${opt("ccTrack", "English", "English", c.on && c.track === "English", "cc-en")}${opt("ccTrack", "English (SDH)", "English (SDH)", c.on && c.track === "English (SDH)", "cc-sdh")}${opt("ccTrack", "Français (PGS)", "Français · picture captions (PGS)", c.on && c.track === "Français (PGS)", "cc-pgs")}
${btn("panel", "subsearch", `${ic("search", 18)}<span>Search subtitles on OpenSubtitles</span>`, { cls: "opt", t: "cc-search" })}
<div class="stepper" role="group" aria-label="Caption timing">${btn("ccOffset", -1, ic("minus", 18), { label: "Captions earlier", cls: "icon-btn", t: "cc-earlier" })}<span>Timing ${c.offset > 0 ? "+" : ""}${(c.offset / 10).toFixed(1)} s</span>${btn("ccOffset", 1, ic("plus", 18), { label: "Captions later", cls: "icon-btn", t: "cc-later" })}</div>
${btn("go", "captionSettings", `${ic("palette", 18)}<span>Style: ${c.size}, ${c.colour}, ${c.edge}</span>`, { cls: "opt", t: "cc-style" })}`;
        case "subsearch":
            return `${head("Subtitle search")}
<p class="muted small">Matches for ${esc(nowPlaying(p).sub)}, best first.</p>
${["English · 1080p WEB · ★ 9.4", "English · hearing impaired · ★ 8.8", "Français · ★ 8.1"].map((x, i) => btn("subPick", x, `${ic("sub", 18)}<span>${x}</span>`, { cls: "opt", t: `sub-${i}`, k: `sub-${i}` })).join("")}
<p class="muted small">Tuned remembers your pick for this show and looks for the same kind next episode.</p>`;
        case "audio":
            return `${head("Audio")}
${opt("audioTrack", "English", "English · Dolby Digital Plus 5.1", s.audio.lang === "English", "au-en")}${opt("audioTrack", "Français", "Français · stereo", s.audio.lang === "Français", "au-fr")}${opt("audioTrack", "Español", "Español · stereo", s.audio.lang === "Español", "au-es")}
<div class="stepper" role="group" aria-label="Sound delay">${btn("audioDelay", -50, ic("minus", 18), { label: "Sound earlier", cls: "icon-btn", t: "au-earlier" })}<span>Sound delay ${s.audio.delay} ms</span>${btn("audioDelay", 50, ic("plus", 18), { label: "Sound later", cls: "icon-btn", t: "au-later" })}</div>
<p class="muted small">Dolby and DTS play through Tuned's own decoder when this device can't.</p>`;
        case "quality": {
            const c2 = CHANNEL[p.id];
            const copies = c2?.name.startsWith("Rink Sports") ? ["4K", "FHD", "HD", "SD"] : ["FHD", "HD", "SD"];
            return `${head("Quality")}${copies.map((q) => opt("quality", q, `${q} copy`, p.quality === q, `q-${q}`)).join("")}<p class="muted small">Each is another copy of this channel. The old stream closes before the next one opens.</p>`;
        }
        case "sleep":
            return `${head("Sleep timer")}${[15, 30, 45, 60, 90, 120].map((m) => opt("sleep", m, `${m} min`, p.sleep === m, `sleep-${m}`)).join("")}${opt("sleep", "end", "End of this programme", p.sleep === "end", "sleep-end")}${opt("sleep", "off", "Off", !p.sleep, "sleep-off")}`;
        case "fit":
            return `${head("Picture")}${["Fit", "Fill", "Stretch", "Zoom"].map((f) => opt("fit", f, f, p.fit === f, `fit-${f}`)).join("")}`;
        case "speed":
            return `${head("Playback speed")}${[0.5, 0.75, 1, 1.25, 1.5, 2].map((x) => opt("speed", x, `${x}×`, p.speed === x, `speed-${x}`)).join("")}`;
        case "cast":
            return `${head("Cast to")}${CAST_DEVICES.map((d) => btn("castTo", d.id, `${ic(d.kind === "DLNA" ? "tv" : "cast", 18)}<span>${d.name}<small> · ${d.kind}</small></span>`, { cls: "opt", t: `cast-${d.id}` })).join("")}<p class="muted small">The phone becomes the remote. The stream still makes one connection.</p>`;
        case "miniguide":
            return `${head("Channels")}${CHANNELS.slice(0, 9)
                .map((c3) =>
                    btn(
                        "switchChannel",
                        c3.id,
                        `${logo(c3, 28)}<span>${c3.id} ${esc(c3.name)}<small> · ${esc(onNow(c3)?.title ?? "")}</small></span>`,
                        { cls: `opt${c3.id === p.id ? " on" : ""}`, t: `mg-${c3.id}`, k: `mg-${c3.id}` },
                    ),
                )
                .join("")}`;
        default:
            return "";
    }
}

export function player(s) {
    const p = s.player;
    const np = nowPlaying(p);
    const live = p.kind === "live" || p.kind === "radio";
    const vod = !live;
    const caption =
        s.captions.on && vod
            ? `<span class="caption-line ${s.captions.size.toLowerCase()} ${s.captions.colour.toLowerCase()}">${s.captions.track?.includes("PGS") ? "<i>[picture caption]</i> Le phare est éteint." : "The lighthouse has been dark for three nights."}</span>`
            : "";
    const video = `${btn("video", null, `<span class="video${p.paused ? " paused" : ""}${p.kind === "radio" ? " radio" : ""}" style="--h:${np.hue}" aria-hidden="true">${p.kind === "radio" ? `<span class="radio-face">${logo(np.ch, 120)}<b>${esc(np.title)}</b><span class="eq"><span></span><span></span><span></span><span></span><span></span></span></span>` : `<span class="video-title${p.controls ? " under" : ""}">${esc(np.sub)}</span>`}</span>`, { t: "video", cls: "video-btn", label: p.controls ? "Hide the controls" : "Show the controls" })}${caption}`;
    if (p.locked)
        return `<div class="player">${video}<div class="pl-locked">${btn("lock", null, `${ic("lock")} Tap to unlock`, { t: "pl-unlock", cls: "tonal" })}</div></div>`;
    const tools = live
        ? [
              p.kind === "radio" ? "" : tool("panel", "miniguide", "list", "Channels", "pl-guide", p.panel === "miniguide"),
              tool("panel", "audio", "audio", "Audio", "pl-audio", p.panel === "audio"),
              p.kind === "radio" ? "" : tool("panel", "captions", "cc", "Captions", "pl-cc", p.panel === "captions"),
              p.kind === "radio" ? "" : tool("panel", "quality", "hd", "Quality", "pl-quality", p.panel === "quality"),
              tool("panel", "sleep", "moon", "Sleep timer", "pl-sleep", p.panel === "sleep" || !!p.sleep),
              tool("record", null, "rec", p.recording ? "Stop recording" : "Record", "pl-record", p.recording),
              s.device === "tv" ? "" : tool("panel", "cast", "cast", "Cast", "pl-cast", p.panel === "cast"),
              s.device === "tv" ? "" : tool("pip", null, "pip", "Picture-in-picture", "pl-pip"),
              tool("panel", "fit", "fit", "Picture size", "pl-fit", p.panel === "fit"),
              s.device === "tv" ? "" : tool("lock", null, "lock", "Lock the screen", "pl-lock"),
          ]
        : [
              tool("panel", "audio", "audio", "Audio", "pl-audio", p.panel === "audio"),
              tool("panel", "captions", "cc", "Captions", "pl-cc", p.panel === "captions"),
              tool("panel", "speed", "speed", "Playback speed", "pl-speed", p.panel === "speed"),
              tool("panel", "sleep", "moon", "Sleep timer", "pl-sleep", p.panel === "sleep" || !!p.sleep),
              s.device === "tv" ? "" : tool("panel", "cast", "cast", "Cast", "pl-cast", p.panel === "cast"),
              s.device === "tv" ? "" : tool("pip", null, "pip", "Picture-in-picture", "pl-pip"),
              tool("panel", "fit", "fit", "Picture size", "pl-fit", p.panel === "fit"),
              s.device === "tv" ? "" : tool("lock", null, "lock", "Lock the screen", "pl-lock"),
          ];
    const centre = live
        ? `${btn("channelStep", -1, ic("prev", 30), { label: "Previous channel", cls: "pl-big", t: "pl-prev" })}${btn("pause", null, ic(p.paused ? "play" : "pause", 34), { label: p.paused ? "Play" : "Pause", cls: "pl-big main", t: "pl-pause" })}${btn("channelStep", 1, ic("next", 30), { label: "Next channel", cls: "pl-big", t: "pl-next" })}`
        : `${btn("toast", "Previous episode.", ic("prev", 28), { label: "Previous", cls: "pl-big", k: "pl-prevep" })}${btn("seekBy", -10, ic("replay", 30), { label: `Back ${s.settings.seekStep} seconds`, cls: "pl-big", t: "pl-rew" })}${btn("pause", null, ic(p.paused ? "play" : "pause", 34), { label: p.paused ? "Play" : "Pause", cls: "pl-big main", t: "pl-pause" })}${btn("seekBy", 10, ic("forward", 30), { label: `Forward ${s.settings.seekStep} seconds`, cls: "pl-big", t: "pl-fwd" })}${btn("nextEpisode", null, ic("next", 28), { label: "Next episode", cls: "pl-big", t: "pl-nextep" })}`;
    const pct = vod ? (p.pos / p.dur) * 100 : 100 - Math.min(100, (p.behind / 3600) * 100);
    const preview =
        p.seekPreview && vod
            ? `<span class="seek-preview" style="left:${pct}%;--h:${np.hue}" aria-hidden="true"><span></span><small>${duration(p.pos)}</small></span>`
            : "";
    const bottom = live
        ? `<div class="pl-bottom">${preview}<span class="seek live-seek">${btn("seekLive", null, `<span class="seek-track" aria-hidden="true"><span style="width:${pct}%"></span><span class="knob" style="left:${pct}%"></span></span>`, { label: "Rewind live TV", t: "pl-seek", cls: "seek-btn" })}</span><span class="pl-times">${p.behind ? `<span>−${duration(p.behind)}</span>${btn("goLive", null, "Jump to live", { cls: "live-btn", t: "pl-golive" })}` : `<span class="live-badge">LIVE</span>`}${p.sleep ? `<span class="sleep-chip">${ic("moon", 14)} ${p.sleep === "end" ? "Stops at the end of this programme" : `Stops in ${p.sleep} min`}</span>` : ""}</span></div>`
        : `<div class="pl-bottom">${preview}<span class="seek">${btn("seekTo", null, `<span class="seek-track" aria-hidden="true"><span style="width:${pct}%"></span><span class="knob" style="left:${pct}%"></span></span>`, { label: "Seek", t: "pl-seek", cls: "seek-btn" })}</span><span class="pl-times"><span>${duration(p.pos)} · ${duration(p.dur)}</span>${p.speed !== 1 ? `<span class="sleep-chip">${p.speed}×</span>` : ""}${p.sleep ? `<span class="sleep-chip">${ic("moon", 14)} ${p.sleep === "end" ? "Stops when this ends" : `Stops in ${p.sleep} min`}</span>` : ""}</span></div>`;
    const controls = p.controls
        ? `<div class="pl-controls">
<div class="pl-top">${btn("playerBack", null, ic("back"), { label: "Back", t: "pl-back", cls: "pl-tool" })}<span class="pl-title"><b>${esc(np.title)}</b><small>${esc(np.sub)}</small><span class="pills">${np.pills.map((x) => `<span>${x}</span>`).join("")}</span></span><span class="pl-clock">${clock(new Date())}</span><span class="pl-tools" role="group" aria-label="Player tools">${tools.join("")}</span></div>
<div class="pl-centre">${centre}</div>
${bottom}
</div>`
        : "";
    const skip =
        p.skip === "intro"
            ? btn("skip", null, `${ic("skip", 18)} Skip intro`, { cls: "skip-btn", t: "skip-intro" })
            : p.skip === "recap"
              ? btn("skip", null, `${ic("skip", 18)} Skip recap`, { cls: "skip-btn", t: "skip-recap" })
              : p.skip === "next"
                ? btn("nextEpisode", null, `${ic("next", 18)} Next episode in ${p.countdown ?? 10}`, { cls: "skip-btn", t: "next-episode" })
                : "";
    const rec = p.recording ? `<span class="rec-badge"><span class="rec-dot"></span>REC ${duration(p.recSec ?? 0)}</span>` : "";
    const reconnect = p.reconnect
        ? `<div class="banner"><span class="s-spinner" aria-hidden="true"></span>The stream dropped. Trying backup copy ${p.reconnect.copy} of ${p.reconnect.of}…</div>`
        : "";
    const error = p.error
        ? `<div class="pl-error"><b>Can't play this channel</b><p>${esc(p.error)}</p><span>${btn("retry", null, "Try again", { cls: "filled small", t: "pl-retry" })}${btn("panel", "quality", "Another copy", { cls: "tonal small", k: "pl-other" })}</span></div>`
        : "";
    const card = p.card
        ? `<div class="ch-card">${logo(np.ch, 48)}<span><b>${np.ch.id} ${esc(np.title)}</b><small>${esc(np.sub)}</small></span></div>`
        : "";
    const dial = p.dial
        ? `<div class="dial" aria-live="polite">${esc(p.dial)}<span class="caret">_</span><small>Type a channel number</small></div>`
        : "";
    const gestures = p.gestures
        ? `<div class="gestures" aria-hidden="true"><span class="g-left">${ic("bright", 28)}<small>Swipe up or down for brightness</small></span><span class="g-mid">${ic("touch", 28)}<small>Double-tap a side to skip · swipe sideways to change channel</small></span><span class="g-right">${ic("audio", 28)}<small>Swipe up or down for volume</small></span></div>`
        : "";
    const side = p.panel ? `<div class="pl-panel" role="dialog" aria-label="Player options">${panel(s, p)}</div>` : "";
    return `<div class="player${p.fit !== "Fit" ? ` fit-${p.fit.toLowerCase()}` : ""}">${video}${controls}${skip}${rec}${reconnect}${error}${card}${dial}${gestures}${side}</div>`;
}

/** Back on live TV, a film or an episode shrinks the player so you can browse while it plays. */
export function miniBar(s) {
    if (!s.mini || s.player) return "";
    const np = nowPlaying({ ...s.mini, season: s.mini.season ?? 0, ep: s.mini.ep ?? 0 });
    return `<div class="mini">${btn("miniOpen", null, `<span class="video small${s.mini.paused ? " paused" : ""}" style="--h:${np.hue}" aria-hidden="true"></span><span class="row-text"><b>${esc(np.title)}</b><small>${esc(np.sub)}</small></span>`, { t: "mini-open", cls: "mini-main", label: `Open the player: ${np.title}` })}${btn("miniPause", null, ic(s.mini.paused ? "play" : "pause"), { label: s.mini.paused ? "Play" : "Pause", cls: "icon-btn", t: "mini-pause" })}${btn("miniClose", null, ic("close"), { label: "Close the mini player", cls: "icon-btn", t: "mini-close" })}</div>`;
}

/** While a TV plays, the phone is a remote for it: what the TV is doing in words, the controls always up. */
export function castRemote(s) {
    const c = s.cast;
    const d = CAST_DEVICES.find((x) => x.id === c.device);
    const np = nowPlaying({ kind: c.kind, id: c.id, season: 0, ep: 1, quality: "FHD" });
    return `<div class="cast-remote">
<div class="topbar">${btn("back", null, ic("back"), { label: "Back", t: "back", cls: "icon-btn" })}<span class="topbar-title">Casting</span></div>
<div class="cast-body">
<span class="cast-tv">${ic("cast", 40)}</span>
<p class="h2">Playing on ${esc(d.name)}</p>
<p class="muted">${c.paused ? "Paused" : "Playing"}: <b>${esc(np.title)}</b> · ${esc(np.sub)}</p>
<div class="pl-centre s-static">${btn("castStep", -1, ic("prev", 30), { label: "Previous channel", cls: "pl-big", t: "cast-prev" })}${btn("castPause", null, ic(c.paused ? "play" : "pause", 34), { label: c.paused ? "Play on the TV" : "Pause the TV", cls: "pl-big main", t: "cast-pause" })}${btn("castStep", 1, ic("next", 30), { label: "Next channel", cls: "pl-big", t: "cast-next" })}</div>
<label class="volume" for="sim-vol">${ic("audio")}<span class="visually-hidden">TV volume</span><input id="sim-vol" type="range" min="0" max="100" value="${c.volume}" data-a="castVolume" data-k="cast-vol"></label>
${btn("stopCast", null, `${ic("close", 18)} Stop casting`, { cls: "tonal", t: "stop-cast" })}
<p class="muted small">Keeps playing on the TV when you leave the app. Downloads wait until it stops.</p>
</div>
</div>`;
}

/** Tune: try a live event's channels one at a time until one plays (auto-tune). */
export function tuneOverlay(s) {
    const t = s.tune;
    if (!t) return "";
    const e = eventById(t.id);
    const chans = eventChannels(e);
    const i = Math.min(chans.length - 1, Math.floor(t.t / 3));
    const failed = t.t >= 3 && chans.length > 1 ? 1 : 0;
    return `<div class="scrim"><div class="dialog" role="dialog" aria-label="Finding a working stream">
<span class="s-spinner" aria-hidden="true"></span>
<p class="h2">Finding a working stream</p>
<p class="muted">${esc(e.home)} v ${esc(e.away)}</p>
<ol class="tune-steps">${chans
        .map(
            (c, n) =>
                `<li class="${n < i ? "failed" : n === i ? "active" : ""}">${logo(c, 28)}<span>${esc(c.name)}</span><small>${n < i ? "Didn't play" : n === i ? "Trying…" : "Next"}</small></li>`,
        )
        .join("")}</ol>
<p class="muted small">One connection at a time. ${failed ? "The last one closed before this one opened." : ""}</p>
${btn("tuneCancel", null, "Cancel", { cls: "text-btn", k: "tune-cancel" })}
</div></div>`;
}

export { clock };
