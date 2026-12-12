---
title: Use your own VPN with Tuned
seoTitle: Use your own VPN with Tuned — status, settings, and optional play gate
description: Tuned works with whatever VPN app you already use. See when a VPN is connected, open Android's VPN settings, and optionally play only while it is up — without embedding a VPN client.
date: 2026-12-12
kind: guide
---

<figure class="cover"><img src="/blog/img/posts/vpn-guide.jpg" alt="Bring your own VPN: your VPN app, Android reports connected, Tuned plays when you allow" width="1200" height="760"></figure>

Tuned is a player, not a VPN. It never embeds Nord, Surfshark, WireGuard, OpenVPN or any partner VPN SDK. If you already run a VPN on the phone or TV box, Tuned can see whether Android says one is connected, open the system VPN page, and optionally wait until it is before opening a stream.

## What Tuned does with a VPN

In **Settings › Guide and refresh › Network**:

1. **VPN** shows **Connected** or **Not connected**, from Android's own network status. It refreshes when you come back to the screen.
2. **Open VPN settings** jumps to Android's VPN page (or wireless settings when that page is missing), so you can connect whatever app you already use.
3. **Only play when a VPN is connected** is off by default. Turn it on if you want Tuned to refuse a provider stream until a VPN is up.

When that switch is on and no VPN is active, tapping a channel shows a clear dialog: connect your VPN, **Open VPN settings**, or **Try again**. It never freezes with no explanation.

Saved downloads and recordings on the device still play with the gate on: they open no provider connection.

## What Tuned never does

- **Never asks for a VPN login, key or config.** Your VPN app keeps those.
- **Never logs or stores VPN credentials.**
- **Never ships a built-in VPN protocol** or bundles a provider's app.

Any VPN that Android reports as a system VPN works the same way: NordVPN, Surfshark, WireGuard, OpenVPN for Android, a profile you typed into Android's settings, and others.

## When a VPN helps — and when it hurts

Some people use a VPN because their provider or network needs it. Others find a VPN adds buffering because the stream takes a longer path. If channels stall with a VPN on, try a server closer to you, or turn the VPN off and see [fixing buffering](/blog/guides/buffering/). Tuned's require-VPN switch is there only when you want the gate; leave it off if you connect a VPN by hand only when you need it.

## Where to find it

**Settings › Guide and refresh**, under the **Network** heading, beside Wi-Fi only for refreshes and downloads.

<figure><img src="/blog/img/guides/settings-page-guide.webp" alt="Tuned's Guide and refresh settings, where Network and Wi-Fi only live" width="270" height="586" loading="lazy"><figcaption>Settings › Guide and refresh: refreshes, Wi-Fi only, and Network for VPN.</figcaption></figure>

Keeping your playlist login private: [what Tuned stores](/blog/guides/privacy/) and [is that IPTV app safe?](/blog/guides/is-my-iptv-app-safe/).
