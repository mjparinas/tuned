import Foundation

/// What the helper passes back. Only media and HLS playlists, so it can't be used to read a web page or an API on
/// the person's network.
public enum Content {
    public enum Kind: Equatable {
        /// An HLS playlist: read whole, rewritten so every address points back at the helper.
        case playlist
        /// Might be a playlist (text/plain is common): read whole, kept only if it starts with #EXTM3U.
        case maybePlaylist
        /// Passed straight through as it arrives.
        case media
        case refused
    }

    static let playlistTypes = ["application/vnd.apple.mpegurl", "application/x-mpegurl", "audio/mpegurl", "audio/x-mpegurl"]
    static let refusedMarkers = ["html", "json", "xml", "javascript", "ecmascript", "css", "svg"]

    public static func classify(contentType: String?, path: String) -> Kind {
        let type = (contentType ?? "").split(separator: ";").first.map { $0.trimmingCharacters(in: .whitespaces).lowercased() } ?? ""
        if playlistTypes.contains(type) { return .playlist }
        if refusedMarkers.contains(where: { type.contains($0) }) { return .refused }
        let lowerPath = path.lowercased()
        if lowerPath.hasSuffix(".m3u8") || lowerPath.hasSuffix(".m3u") { return .maybePlaylist }
        if type.hasPrefix("text/") { return type == "text/plain" ? .maybePlaylist : .refused }
        return .media
    }

    /// Playlists bigger than this aren't HLS; nothing in a real stream comes close.
    public static let playlistLimit = 8 * 1024 * 1024

    public static func looksLikePlaylist(_ data: Data) -> Bool {
        var bytes = data.prefix(64)
        if bytes.starts(with: [0xEF, 0xBB, 0xBF]) { bytes = bytes.dropFirst(3) }
        let text = String(decoding: bytes, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        return text.hasPrefix("#EXTM3U")
    }
}
