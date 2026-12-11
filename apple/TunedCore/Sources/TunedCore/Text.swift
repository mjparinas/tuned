/// The few string helpers the rules need, written out so they behave the same on Apple platforms and on Linux (CI)
/// without leaning on Foundation's bridged `NSString` calls.
enum Text {
    static func trim(_ text: some StringProtocol) -> String {
        var slice = Substring(text)
        while let first = slice.first, first.isWhitespace { slice.removeFirst() }
        while let last = slice.last, last.isWhitespace { slice.removeLast() }
        return String(slice)
    }

    static func isBlank(_ text: String) -> Bool { text.allSatisfy(\.isWhitespace) }

    /// `text` when it has something in it, or nil.
    static func filled(_ text: String?) -> String? {
        guard let text, !isBlank(text) else { return nil }
        return text
    }

    /// Whether `text` starts with `prefix`, whatever the case. `prefix` is ASCII.
    static func hasPrefix(_ text: String, ignoringCase prefix: String) -> Bool {
        var bytes = text.utf8.makeIterator()
        for wanted in prefix.utf8 {
            guard let byte = bytes.next(), lower(byte) == lower(wanted) else { return false }
        }
        return true
    }

    /// Every `target` in `text` replaced, matching bytes exactly (no Unicode folding), as Kotlin's `replace` does.
    static func replace(_ text: String, _ target: String, with replacement: String) -> String {
        let haystack = Array(text.utf8)
        let needle = Array(target.utf8)
        guard !needle.isEmpty, haystack.count >= needle.count else { return text }
        var out = [UInt8]()
        out.reserveCapacity(haystack.count)
        var i = 0
        while i < haystack.count {
            if i + needle.count <= haystack.count, haystack[i] == needle[0], haystack[i..<(i + needle.count)].elementsEqual(needle) {
                out.append(contentsOf: replacement.utf8)
                i += needle.count
            } else {
                out.append(haystack[i])
                i += 1
            }
        }
        return String(decoding: out, as: UTF8.self)
    }

    /// What follows the last `separator`, or all of `text` when there is none.
    static func afterLast(_ text: String, _ separator: Character) -> String {
        guard let index = text.lastIndex(of: separator) else { return text }
        return String(text[text.index(after: index)...])
    }

    /// What comes before the first `separator`, or all of `text` when there is none.
    static func beforeFirst(_ text: String, _ separator: Character) -> String {
        guard let index = text.firstIndex(of: separator) else { return text }
        return String(text[..<index])
    }

    /// The start index of the first exact match of `needle` in `text`, or nil. ASCII-safe byte scan so Linux and
    /// Apple agree without Foundation's `range(of:)`.
    static func indexOf(_ text: String, _ needle: String) -> String.Index? {
        guard !needle.isEmpty else { return text.startIndex }
        var start = text.startIndex
        while start < text.endIndex {
            var a = start
            var b = needle.startIndex
            var matched = true
            while b < needle.endIndex {
                guard a < text.endIndex, text[a] == needle[b] else {
                    matched = false
                    break
                }
                a = text.index(after: a)
                b = needle.index(after: b)
            }
            if matched { return start }
            start = text.index(after: start)
        }
        return nil
    }

    private static func lower(_ byte: UInt8) -> UInt8 {
        byte >= UInt8(ascii: "A") && byte <= UInt8(ascii: "Z") ? byte + 32 : byte
    }
}
