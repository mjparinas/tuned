/// Show name, season and episode from a series entry's title.
public struct EpisodeInfo: Equatable, Sendable {
    public var showName: String
    public var season: Int
    public var episode: Int

    public init(showName: String, season: Int, episode: Int) {
        self.showName = showName
        self.season = season
        self.episode = episode
    }
}

/// Reads the show, season and episode out of a series entry's title. The Swift port of `core/Episodes.kt`.
public enum Episodes {
    // "Show S01 E02", "Show S01E02 - Title", "Show.S1.E2", "Show S01 EP02", "Show 1x02", "Show T01E02" (Spanish).
    private static let sxe = Pattern(#"^(.*?)[\s._\-|:]*\b[ST](\d{1,4})[\s._]*EP?\.?\s*(\d{1,4})\b"#, ignoringCase: true)

    // "Show Season 1 Episode 2", "Saison 1 Épisode 2", "Temporada 1 Episodio 2", "Staffel 1 Folge 2".
    private static let words = Pattern(
        #"^(.*?)[\s._\-|:]*\b(?:season|saison|temporada|staffel|stagione|seizoen)\s*(\d{1,4})[\s._\-,:]*"#
            + #"(?:episode|[ée]pisode|episodio|epis[oó]dio|folge|aflevering|ep)\.?\s*(\d{1,4})"#,
        ignoringCase: true
    )
    private static let nxn = Pattern(#"^(.*?)[\s._\-|:]*\b(\d{1,2})x(\d{1,3})\b"#, ignoringCase: true)
    private static let trailingJunk = Pattern(#"[\s._\-|:(\[]+$"#)
    private static let leadingJunk = Pattern(#"^[\s._\-|:)\]]+"#)

    public static func parse(title: String, group: String) -> EpisodeInfo {
        if let match = firstMatch(in: title) {
            let show = clean(match.show).isEmpty ? group : clean(match.show)
            return EpisodeInfo(showName: show, season: match.season, episode: match.episode)
        }
        // No numbering: the title is the show, so it still lists (as one episode) instead of vanishing.
        let show = clean(title).isEmpty ? group : clean(title)
        return EpisodeInfo(showName: show, season: 1, episode: 1)
    }

    /// The episode's own name from the provider's title, or nil when the title is only the show and its number.
    public static func title(_ title: String) -> String? {
        guard let match = firstMatch(in: title) else {
            let trimmed = Text.trim(title)
            return trimmed.isEmpty ? nil : trimmed
        }
        let after = title[title.index(title.startIndex, offsetBy: match.endOffset)...]
        let rest = Text.trim(trailingJunk.replacing(in: leadingJunk.replacing(in: Text.replace(String(after), ".", with: " "), with: ""), with: ""))
        return rest.contains(where: \.isLetter) || rest.contains(where: \.isNumber) ? rest : nil
    }

    /// A stable key for grouping episodes into one show, whatever the capitals and punctuation.
    public static func showKey(_ showName: String) -> String { Search.normalize(showName) }

    private struct Match {
        let show: String
        let season: Int
        let episode: Int
        let endOffset: Int
    }

    private static func firstMatch(in title: String) -> Match? {
        for pattern in [sxe, words, nxn] {
            guard let found = pattern.firstGroups(in: title, count: 3),
                  let season = Int(found.groups[1]),
                  let episode = Int(found.groups[2])
            else { continue }
            return Match(show: found.groups[0], season: season, episode: episode, endOffset: found.endOffset)
        }
        return nil
    }

    private static func clean(_ name: String) -> String {
        Text.trim(trailingJunk.replacing(in: Text.replace(name, ".", with: " "), with: ""))
    }
}
