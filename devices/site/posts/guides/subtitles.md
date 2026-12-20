---
title: How to use subtitles and captions in Tuned
seoTitle: "How to use IPTV subtitles and captions in Tuned"
description: Turn captions on, style them, fix their timing, and find subtitles for films and episodes that don't have any.
date: 2026-11-19
updated: 2026-12-16
kind: guide
---

<figure class="cover"><img src="/blog/img/posts/subtitles.jpg" alt="Tuned's Captions settings with a live preview on a phone and a TV" width="1200" height="760"></figure>

## Turn captions on

Tap the screen while something plays and tap **CC**. It changes captions for that video only. To have them on by default, and pick the language, go to **Settings › Captions**.

## Make them easier to read

**Settings › Captions** sets the size, font, bold, text colour, edge style and colour, background colour and opacity, and distance from the bottom, with a live preview. You can also tell Tuned to ignore the stream's own styling.

On Android you can pick a ready-made **caption preset**, or save your own style to use again. Presets sit beside the same size and colour controls.

## Find subtitles for a film or episode

Some streams carry **PGS**, **VobSub** or **DVB** captions as pictures. Tuned's Android player can display those tracks, and the CC list labels their format. Font and colour controls apply to text captions; they cannot recolour letters baked into an image. Image captions can still use subtitle timing adjustments when the stream format supports them.

Many streams come without subtitles. The **subtitle search** button, just before CC in the player, finds them on OpenSubtitles.com:

- Matches are in your caption language, best first: ones written by a person before machine translations, then the most downloaded.
- Pick one and the video reloads at the same spot with it.
- With captions on, Tuned finds the best match by itself for a video with no subtitles (**Settings › Playback › Subtitles › Find subtitles automatically**, on by default).

Each file is kept on your device, so reopening a film shows its subtitles with no download. OpenSubtitles allows a few downloads a day without an account; sign in to an OpenSubtitles account in **Settings › Playback › Subtitles** for more. That sign-in is stored encrypted.

When you pick an OpenSubtitles file for a show on Android, Tuned remembers that choice to help find a matching file for the **next episode** when the stream itself has no captions.

Subtitle search works for films and episodes, not live TV.

## Fix subtitles that don't match the voices

Tap the **subtitle timing** button beside CC to move captions earlier or later, in steps of 0.1 or 1 second, up to 30 seconds either way. The change lasts until you close the player, since a bad match belongs to one file. It works on SRT, WebVTT, SSA, TTML and image PGS, VobSub and DVB captions, including supported tracks inside MKV, MP4 and HLS. CEA-608 captions carried inside a live TS stream cannot be moved.

<img src="/blog/img/guides/player-controls.webp" alt="Tuned's player controls, with subtitle search, subtitle timing, CC and settings at the bottom right" width="640" height="295" loading="lazy">

## On a TV

Subtitles found with subtitle search go to a Chromecast with the video. See [casting](/blog/guides/casting/).

## Audio and caption languages in your order

Manual audio and caption choices are remembered for each profile and show, so the next episode uses a compatible track when one exists. **Settings › Captions › Replay with captions** can briefly show available subtitles after you skip back, then restore the previous choice when playback catches up.

On Android, **Settings › Playback** lets you rank preferred **audio** and **caption** languages. The first available match in your list wins when a stream offers several. The player's settings button still switches tracks while you watch.

Captions, TalkBack, large text and the remote: [accessible IPTV](/blog/guides/accessible-iptv/).
