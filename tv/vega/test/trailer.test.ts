import { youtubeId, trailerSource, trailerAllowSystemKeyEvents } from "../src/ui/trailer";

describe("YouTube trailer embed", () => {
    it("only accepts an 11-character YouTube id", () => {
        expect(youtubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
        expect(youtubeId("  dQw4w9WgXcQ  ")).toBe("dQw4w9WgXcQ");
        expect(youtubeId("short")).toBeNull();
        expect(youtubeId("https://youtu.be/dQw4w9WgXcQ")).toBeNull();
        expect(youtubeId("")).toBeNull();
    });

    it("builds the official embed with Tuned's site as Referer and on-screen controls", () => {
        expect(trailerSource("dQw4w9WgXcQ")).toEqual({
            uri: "https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&modestbranding=1&playsinline=1&controls=1",
            headers: { Referer: "https://www.tunedplayer.com/" },
        });
    });

    it("keeps the stick's Back key with Tuned, not the WebView", () => {
        // Amazon: allowSystemKeyEvents true makes WebView always consume Back even when the page ignores it.
        expect(trailerAllowSystemKeyEvents).toBe(false);
    });
});
