# Bring-your-own VPN

**What** (Melvin, 2026-12-12): people already run their own VPN app (Nord, Surfshark, WireGuard, the system VPN, and so on). Tuned helps them use it — it does **not** embed WireGuard/OpenVPN configs, partner VPN SDKs, or a built-in VPN client.

**Detect.** Android's `NetworkCapabilities.TRANSPORT_VPN` on the active network says whether a VPN is up (`data/Vpn`). A missing ConnectivityManager or a failed probe counts as not on a VPN, so a missing API never blocks play by itself ([diagnostics](diagnostics.md)).

**Settings › Guide and refresh › Network.** Shows VPN status (Connected / Not connected; refreshes when the screen comes back), **Open VPN settings** (Android's `ACTION_VPN_SETTINGS`, with wireless settings as a fallback), and **Only play when a VPN is connected** (off by default). Tuned never asks for, logs or stores a VPN login or key ([security](security.md)).

**Play gate.** When that switch is on and no VPN is active, opening a provider stream shows a dialog: connect a VPN, **Open VPN settings**, and **Try again** — never a mystery freeze ([player](player.md)). Saved downloads and recordings on the device still play: they open no provider connection. The gate runs in `resolvePlayLaunch` so browse, auto-tune, catch-up, reminders and TV-home play intents all hit it.

**Badge when connected** (Melvin, 2026-12-12: "it would be cool to have a vpn symbol somewhere in the app when it's enabled. maybe on the video player screen and on the homepage"). A quiet VPN key appears only while `TRANSPORT_VPN` is up: beside Home's search row on phones/tablets, under the brand on a TV rail, and beside the player's clock when the controls show. Tapping opens system VPN settings. Hidden otherwise so the chrome stays out of the way.

**Diagnostics.** Device details already listed VPN under network type; they also say whether a VPN is active and whether require-VPN is on, for Report a problem.

**Sync.** `require_vpn` is backed up with the account. On Samsung Tizen and Vega it is pass-through until those apps gate play the same way; Android phones, tablets, Android TV and Fire OS detect `TRANSPORT_VPN` in this app ([tv-parity](tv-parity.md)).

**Website.** Listed under Private and dependable in `devices/site/features.mjs`, with the guide [Use your own VPN with Tuned](../../devices/site/posts/guides/use-your-own-vpn.md) on the blog ([website](website.md)).

**Out of scope.** Built-in VPN protocols, bundling provider apps, multi-view, and forcing a VPN mid-stream if it drops (reconnect stays the person's VPN app's job).
