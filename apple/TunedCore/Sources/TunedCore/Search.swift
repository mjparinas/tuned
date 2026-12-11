import Foundation

/// Search text: lower case, no accents, single spaces, so "Télé-Québec" matches "tele quebec". The Swift port of
/// `core/Search.kt`. Uses Foundation only for NFD decomposition (available on Linux's swift-corelibs-foundation).
public enum Search {
    private static let marks = Pattern(#"\p{Mn}+"#)
    private static let nonWord = Pattern(#"[^\p{L}\p{N}]+"#)

    public static func normalize(_ text: String) -> String {
        let decomposed = text.decomposedStringWithCanonicalMapping
        return Text.trim(nonWord.replacing(in: marks.replacing(in: decomposed, with: ""), with: " ").lowercased())
    }
}
