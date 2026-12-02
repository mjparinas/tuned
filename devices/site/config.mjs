// The public website's settings (docs/decisions/website.md). One place for the address, so a domain change is one line.
export const SITE = {
    name: "Tuned",
    url: "https://www.tunedplayer.com",
    // The store listings: Google Play is live (Melvin, 2026-12-02: no more GitHub APK link); the rest show "Soon"
    // until each listing exists, when its badge becomes a link.
    stores: {
        googlePlay: "https://play.google.com/store/apps/details?id=com.tunedplayer.app",
        samsungTv: "",
        fireTv: "",
        appStore: "",
    },
    // The posts in "From the blog" on the landing page, for someone new to Tuned rather than release notes (Melvin,
    // 2026-11-20). A path missing from posts/ is skipped, and the newest guides fill any gap.
    homePosts: ["guides/set-up-iptv-on-tv.md", "roundups/best-iptv-player-android-phone.md", "roundups/best-iptv-player-android-tv.md"],
    // Built from docs/privacy.md by devices/build-site.mjs.
    privacy: "/privacy/",
};
