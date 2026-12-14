import Foundation

/// Search text: lower case, no accents, single spaces, so "Télé-Québec" matches "tele quebec". The Swift port of
/// `core/Search.kt`. Uses Foundation only for NFD decomposition (available on Linux's swift-corelibs-foundation).
public enum Search {
    private static let nonWord = Pattern(#"[^\p{L}\p{N}]+"#)
    private static let apostrophes = Pattern(#"[''`´’‘ʼ]"#)
    private static let stop: Set<String> = [
        "the", "a", "an", "and", "of", "le", "la", "les", "el", "los", "las", "un", "une",
        "der", "die", "das", "und", "de", "des", "du", "del", "di", "il", "lo",
    ]

    public static func normalize(_ text: String) -> String {
        // Filter combining marks at the Unicode scalar level: Swift's default grapheme-cluster Regex won't match
        // a combining mark inside a decomposed grapheme cluster (e.g. "e" + U+0301).
        let stripped = String(String.UnicodeScalarView(
            text.decomposedStringWithCanonicalMapping.unicodeScalars.filter {
                $0.properties.generalCategory != .nonspacingMark
            }
        ))
        return Text.trim(nonWord.replacing(in: stripped, with: " ").lowercased())
    }

    /// Live catalogue search waits until the normalised query has this many characters (Android TV Search everything;
    /// Melvin, 2026-12-12), so one- and two-letter typing does not thrash huge playlists.
    public static let minQuery = 3

    /// True once `text` is long enough to run a live search (spaces do not count toward the floor).
    public static func ready(_ text: String) -> Bool {
        normalize(text).reduce(0) { $0 + ($1 == " " ? 0 : 1) } >= minQuery
    }

    public static func indexText(_ text: String) -> String {
        let base = normalize(text)
        if base.isEmpty { return base }
        let words = split(base)
        var extra: [String] = []
        func add(_ value: String) {
            if !value.isEmpty && !extra.contains(value) { extra.append(value) }
        }
        let compact = normalize(apostrophes.replacing(in: text, with: ""))
        if !compact.isEmpty && compact != base {
            add(compact)
            split(compact).forEach(add)
        }
        if words.count >= 2 {
            for i in 0..<(words.count - 1) {
                add(words[i] + words[i + 1])
                if words[i + 1] == "s" { add(words[i] + "s") }
            }
        }
        var run = ""
        func flush() {
            if run.count >= 2 { add(run) }
            run = ""
        }
        for word in words {
            if word.count == 1 { run += word } else { flush() }
        }
        flush()
        if words.count >= 2 && words.count <= 10 { add(words.joined()) }
        extra.removeAll { words.contains($0) }
        return extra.isEmpty ? base : base + " " + extra.joined(separator: " ")
    }

    public static func matches(_ query: String, _ name: String) -> Bool {
        let tokens = split(normalize(query))
        if tokens.isEmpty { return false }
        let content = tokens.filter { !stop.contains($0) }
        let need = content.isEmpty ? tokens : content
        let hay = split(indexText(name))
        if hay.isEmpty { return false }
        if need.allSatisfy({ wordHits($0, hay) }) { return true }
        let joined = need.joined()
        return !joined.isEmpty && wordHits(joined, hay)
    }

    private static func split(_ text: String) -> [String] {
        text.split(separator: " ").map(String.init).filter { !$0.isEmpty }
    }

    private static func wordHits(_ word: String, _ hay: [String]) -> Bool {
        if hay.contains(where: { $0.hasPrefix(word) }) { return true }
        for i in hay.indices {
            var joined = ""
            for j in i..<hay.count {
                joined += hay[j]
                if joined.hasPrefix(word) { return true }
                if joined.count >= word.count { break }
            }
        }
        if word.count >= 4 && word.hasSuffix("s") {
            let stem = String(word.dropLast())
            if hay.count >= 2 {
                for i in 0..<(hay.count - 1) where hay[i].hasPrefix(stem) && hay[i + 1] == "s" {
                    return true
                }
            }
        }
        return false
    }
}
