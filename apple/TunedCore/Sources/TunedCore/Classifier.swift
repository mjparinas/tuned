/// The three sections a stream can land in.
public enum ContentKind: String, Sendable, Codable {
    case live = "LIVE"
    case movie = "MOVIE"
    case series = "SERIES"

    /// Stable integer code matching Android's `ContentKind.code` (used in `StableId.of`).
    public var code: Int {
        switch self {
        case .live: 0
        case .movie: 1
        case .series: 2
        }
    }
}

/// Sorts a stream into Live TV, Movies or Shows, and spots adult categories. The patterns are the Android app's
/// (`core/Classifier.kt`), word for word, so a playlist sorts the same on every platform.
public enum Classifier {
    private static let movieGroup = Pattern(#"\b(vod|movies?|films?|filmes?|cinema|pel[ií]culas?)\b"#, ignoringCase: true)
    private static let seriesGroup = Pattern(
        #"\b(series|s[ée]ries|serien|shows?|tv shows?|seasons?|temporadas?|staffeln?)\b"#,
        ignoringCase: true
    )

    /// "Movie Channels", "24/7 Cartoons": channels that play films or shows around the clock are still live TV.
    private static let liveGroup = Pattern(#"\b(channels?|24\s*/\s*7|chaines|canales)\b"#, ignoringCase: true)

    /// An Xtream live link as `m3u_plus` writes it, with no section in the path: `http://host:port/user/pass/123.ts`.
    private static let xtreamLive = Pattern(#"^[a-z][a-z0-9+.-]*://[^/]+/[^/]+/[^/]+/\d+(\.(ts|m3u8))?$"#)
    private static let vodFile = Pattern(#"\.(mkv|mp4|avi|mov|m4v|webm|wmv|flv)$"#)

    private static let adultWords = Pattern(
        #"\bxxx\b|\badult(s|os?|es?|i)?\b|\b18\s?\+|\+\s?18\b|\bporn|\bhentai\b|\berot(ic|ik|ique|ica)\b|"#
            + #"\berwachsene|\bvolwassen|\bbrazzers\b|\bhustler\b|\bplayboy\b|\bpenthouse\b|\bdorcel\b|"#
            + #"\bred\s?light\b|\bbabestation\b"#,
        ignoringCase: true
    )

    /// Names that say "adult" but are for everyone.
    private static let notAdult = Pattern(#"\badult\s*swim\b|\byoung\s+adults?\b|\bnew\s+adult\b"#, ignoringCase: true)

    /// Xtream Codes servers put the section in the path (`/live/`, `/movie/`, `/series/`), which is the most reliable
    /// signal; `m3u_plus` writes live links with no section at all (`/user/pass/123.ts`), and those are live whatever
    /// the category says, so "UK| Sky Cinema" stays in Live TV. Plain M3U lists don't, so a film file (`.mkv`, `.mp4`)
    /// is a film or an episode, a category of channels is live, then the category name decides, and anything else is
    /// live.
    public static func kind(url: String, group: String) -> ContentKind {
        let path = Text.beforeFirst(StreamLink.address(url), "?").lowercased()
        if path.contains("/movie/") { return .movie }
        if path.contains("/series/") { return .series }
        if path.contains("/live/") { return .live }
        if xtreamLive.matchesWhole(path) { return .live }
        if vodFile.found(in: path) { return seriesGroup.found(in: group) ? .series : .movie }
        if liveGroup.found(in: group) { return .live }
        if seriesGroup.found(in: group) { return .series }
        if movieGroup.found(in: group) { return .movie }
        return .live
    }

    public static func isAdult(group: String, name: String) -> Bool { adult(group) || adult(name) }

    private static func adult(_ text: String) -> Bool { adultWords.found(in: notAdult.replacing(in: text, with: " ")) }
}

/// A compiled pattern. Word boundaries are the simple kind (a word character beside one that isn't), as on Android,
/// rather than Swift's default Unicode word breaking. A `Regex` is never changed once built, so sharing it is safe.
struct Pattern: @unchecked Sendable {
    private let regex: Regex<AnyRegexOutput>

    init(_ pattern: String, ignoringCase: Bool = false) {
        // swiftlint:disable:next force_try
        regex = try! Regex(pattern).wordBoundaryKind(.simple).ignoresCase(ignoringCase)
    }

    func found(in text: String) -> Bool { text.firstMatch(of: regex) != nil }

    func matchesWhole(_ text: String) -> Bool { text.wholeMatch(of: regex) != nil }

    func replacing(in text: String, with replacement: String) -> String { text.replacing(regex, with: replacement) }

    /// The first capture group of the first match.
    func firstGroup(in text: String) -> String? {
        guard let match = text.firstMatch(of: regex), match.output.count > 1, let range = match.output[1].range else { return nil }
        return String(text[range])
    }

    /// Capture groups 1…n of the first match, plus the match's end offset in `text`, or nil.
    func firstGroups(in text: String, count: Int) -> (groups: [String], endOffset: Int)? {
        guard let match = text.firstMatch(of: regex), match.output.count > count else { return nil }
        var groups: [String] = []
        groups.reserveCapacity(count)
        for i in 1...count {
            guard let range = match.output[i].range else { return nil }
            groups.append(String(text[range]))
        }
        return (groups, text.distance(from: text.startIndex, to: match.range.upperBound))
    }
}
