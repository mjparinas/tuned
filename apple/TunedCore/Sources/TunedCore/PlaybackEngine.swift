/// Which engine should try a link first. AVPlayer for HLS/MP4; FFmpeg fallback for MPEG-TS and containers AVPlayer
/// rejects. No picker — Tuned chooses (docs/decisions/apple.md).
public enum PlaybackEngine: String, Sendable, Equatable {
    case avPlayer
    case ffmpeg
}

public enum PlaybackEngineChoice {
    /// The engine to open with first for this link (headers stripped).
    public static func preferred(for link: String) -> PlaybackEngine {
        let path = Text.beforeFirst(StreamLink.address(link), "?").lowercased()
        if path.hasSuffix(".m3u8") || path.hasSuffix(".mp4") || path.hasSuffix(".m4v") || path.hasSuffix(".mov") {
            return .avPlayer
        }
        // Xtream live `.ts`, MKV and unknown extensions: FFmpeg first would also work, but AVPlayer sometimes plays
        // progressive HTTP MP4 without an extension; try AVPlayer only when the path clearly looks like HLS/MP4.
        if path.hasSuffix(".ts") || path.hasSuffix(".mkv") || path.hasSuffix(".avi") || path.hasSuffix(".flv")
            || path.hasSuffix(".webm") || path.hasSuffix(".wmv")
        {
            return .ffmpeg
        }
        // No extension (Xtream live as `/user/pass/123`): treat as MPEG-TS.
        if path.split(separator: "/").last.map({ !$0.contains(".") }) == true {
            return .ffmpeg
        }
        return .avPlayer
    }

    /// The other engine, for the one automatic retry after the preferred fails as unsupported.
    public static func fallback(after preferred: PlaybackEngine) -> PlaybackEngine {
        preferred == .avPlayer ? .ffmpeg : .avPlayer
    }
}
