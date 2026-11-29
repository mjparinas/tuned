import { youtubeId, trailerSource } from "../src/ui/trailer";

describe("YouTube trailer embed", () => {
    it("only accepts an 11-character YouTube id", () => {
        expect(youtubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
        expect(youtubeId("  dQw4w9WgXcQ  ")).toBe("dQw4w9WgXcQ");
        expect(youtubeId("short")).toBeNull();
        expect(youtubeId("https://youtu.be/dQw4w9WgXcQ")).toBeNull();
        expect(youtubeId("")).toBeNull();
    });

    it("builds the official embed with Tuned's site as Referer", () => {
        expect(trailerSource("dQw4w9WgXcQ")).toEqual({
            uri: "https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&modestbranding=1&playsinline=1",
            headers: { Referer: "https://www.tunedplayer.com/" },
        });
    });
});
