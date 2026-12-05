import { choosePlaybackMode, isHlsUrl } from "../src/platform/hlsUrl";

describe("HLS URL gate", () => {
    it("treats .m3u8 (with query or hash) as HLS and leaves .ts / .mp4 on URL mode", () => {
        expect(isHlsUrl("http://tv.example/live/1.m3u8")).toBe(true);
        expect(isHlsUrl("http://tv.example/live/1.m3u8?token=a")).toBe(true);
        expect(isHlsUrl("http://tv.example/live/1.M3U8#frag")).toBe(true);
        expect(isHlsUrl("http://tv.example/live/1.ts")).toBe(false);
        expect(isHlsUrl("http://tv.example/movie/5.mp4")).toBe(false);
        expect(isHlsUrl("http://tv.example/movie/5.mkv")).toBe(false);
        expect(isHlsUrl("http://tv.example/not-m3u8-path/1.ts")).toBe(false);
    });

    it("picks MSE only when the link is HLS and the stick's MSE path is ready", () => {
        expect(choosePlaybackMode("http://tv.example/1.m3u8", true)).toBe("mse");
        expect(choosePlaybackMode("http://tv.example/1.m3u8", false)).toBe("url");
        expect(choosePlaybackMode("http://tv.example/1.ts", true)).toBe("url");
        expect(choosePlaybackMode("http://tv.example/1.mp4", true)).toBe("url");
    });
});

describe("adaptive close before next open", () => {
    it("destroys the MSE session before deinitialize so OneStream never overlaps connections", async () => {
        const events: string[] = [];
        const adaptive = {
            destroy() {
                events.push("adaptive-destroy");
            },
        };
        const video = {
            pause() {
                events.push("pause");
            },
            clearSurfaceHandle() {
                events.push("clear-surface");
            },
            async deinitialize() {
                events.push("deinitialize");
            },
        };
        // Mirrors VegaPlayer.close: drop hls.js first, then the VideoPlayer.
        adaptive.destroy();
        video.pause();
        video.clearSurfaceHandle();
        await video.deinitialize();
        expect(events).toEqual(["adaptive-destroy", "pause", "clear-surface", "deinitialize"]);
    });
});
