import Testing
@testable import TunedCore

@Suite("PlaybackEngineChoice")
struct PlaybackEngineTests {
    @Test("HLS and MP4 prefer AVPlayer")
    func avPlayerPreferred() {
        #expect(PlaybackEngineChoice.preferred(for: "https://cdn/a.m3u8") == .avPlayer)
        #expect(PlaybackEngineChoice.preferred(for: "https://cdn/film.mp4|User-Agent=Foo") == .avPlayer)
    }

    @Test("MPEG-TS and MKV prefer FFmpeg")
    func ffmpegPreferred() {
        #expect(PlaybackEngineChoice.preferred(for: "http://h/live/u/p/1.ts") == .ffmpeg)
        #expect(PlaybackEngineChoice.preferred(for: "http://h/movie/u/p/2.mkv") == .ffmpeg)
        #expect(PlaybackEngineChoice.preferred(for: "http://h/u/p/123") == .ffmpeg)
    }

    @Test("fallback is the other engine")
    func fallback() {
        #expect(PlaybackEngineChoice.fallback(after: .avPlayer) == .ffmpeg)
        #expect(PlaybackEngineChoice.fallback(after: .ffmpeg) == .avPlayer)
    }
}
