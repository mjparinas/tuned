/// One stream read from a playlist. `attributes` are its `#EXTINF` attributes and `header` the playlist's own
/// (`#EXTM3U`), kept until the rules that read them (country, episode numbering, guide shift, catch-up) are ported
/// from :core; see `apple/README.md` for what is ported.
public struct PlaylistEntry: Equatable, Sendable {
    public var name: String
    public var url: String
    public var kind: ContentKind
    public var group: String
    public var tvgId: String?
    public var logo: String?
    public var adult: Bool
    public var order: Int
    public var attributes: [String: String]
    public var header: [String: String]
}

/// Reads an extended M3U playlist one line at a time: hand it every line in order and it answers with a stream once
/// its link line arrives, so a playlist with a hundred thousand streams never sits in memory as a whole. Unknown tags
/// are skipped; a broken line never stops the parse. The Swift port of `core/M3uLines.kt`.
public struct M3uLines {
    private var pending: ExtInf?
    private var extGroup: String?
    private var headers = StreamLink.Headers()

    /// The header's attributes (tvg-shift, catch-up), for channels that don't give their own.
    private var header: [String: String] = [:]

    /// How many streams have been read so far.
    public private(set) var count = 0

    public init() {}

    /// Reads one line; the stream it ends, or nil.
    public mutating func line(_ raw: String) -> PlaylistEntry? {
        let line = Text.trim(raw)
        if line.isEmpty { return nil }
        if Text.hasPrefix(line, ignoringCase: "#EXTM3U") {
            header = Self.parseExtInf("#EXTM3U:0 " + line.dropFirst("#EXTM3U".count)).attributes
            return nil
        }
        if Text.hasPrefix(line, ignoringCase: "#EXTINF") {
            pending = Self.parseExtInf(line)
            extGroup = nil
            headers.removeAll()
            return nil
        }
        if Text.hasPrefix(line, ignoringCase: "#EXTVLCOPT:") {
            if let option = StreamLink.vlcOption(line) { headers[option.name] = option.value }
            return nil
        }
        if Text.hasPrefix(line, ignoringCase: "#EXTGRP:") {
            extGroup = Text.trim(line.dropFirst("#EXTGRP:".count))
            return nil
        }
        if line.hasPrefix("#") { return nil }
        // Only a link is a stream. A server that won't send the playlist often answers with an HTML page
        // ("Access denied"); its lines must read as an empty playlist, not as streams called "<html>".
        if !line.contains("://") { return nil }

        // Headers from #EXTVLCOPT lines and from Kodi's "link|User-Agent=…" form, kept in Kodi's form.
        let parts = StreamLink.split(line)
        let link = StreamLink.join(parts.url, headers.merging(parts.headers))
        let info = pending ?? ExtInf(title: Text.afterLast(parts.url, "/"), attributes: [:])
        let entry = Self.entry(info, extGroup: extGroup, url: link, order: count, header: header)
        count += 1
        pending = nil
        extGroup = nil
        headers.removeAll()
        return entry
    }

    struct ExtInf: Equatable {
        let title: String
        let attributes: [String: String]
    }

    /// Reads `#EXTINF:-1 key="value" key2='value2',Title`. Values may hold commas, so this scans, not splits. Every
    /// mark it looks for is ASCII, so it scans the line's bytes.
    static func parseExtInf(_ line: String) -> ExtInf {
        let bytes = Array(line.utf8)
        let end = bytes.count
        func text(_ range: Range<Int>) -> String { Text.trim(String(decoding: bytes[range], as: UTF8.self)) }
        func index(of byte: UInt8, from start: Int) -> Int? {
            guard start < end else { return nil }
            return bytes[start...].firstIndex(of: byte)
        }

        var attributes: [String: String] = [:]
        var i = index(of: colon, from: 0).map { $0 + 1 } ?? end
        // The duration: everything up to the first space or comma.
        while i < end, bytes[i] != space, bytes[i] != comma { i += 1 }
        while i < end {
            let byte = bytes[i]
            if byte == comma { return ExtInf(title: text((i + 1)..<end), attributes: attributes) }
            if byte == space || byte == tab {
                i += 1
                continue
            }
            guard let eq = index(of: equals, from: i) else { break }
            let key = text(i..<eq).lowercased()
            let quote = eq + 1 < end ? bytes[eq + 1] : 0
            if quote == doubleQuote || quote == singleQuote {
                guard let close = index(of: quote, from: eq + 2) else { break }
                attributes[key] = text((eq + 2)..<close)
                i = close + 1
            } else {
                var stop = eq + 1
                while stop < end, bytes[stop] != space, bytes[stop] != comma { stop += 1 }
                attributes[key] = text((eq + 1)..<stop)
                i = stop
            }
        }
        // No comma after the attributes: the title is whatever tvg-name says.
        return ExtInf(title: attributes["tvg-name"] ?? "", attributes: attributes)
    }

    private static func entry(_ info: ExtInf, extGroup: String?, url: String, order: Int, header: [String: String]) -> PlaylistEntry {
        let a = info.attributes
        let name = Text.filled(info.title) ?? Text.filled(a["tvg-name"]) ?? Text.afterLast(StreamLink.address(url), "/")
        let group = Text.filled(a["group-title"]) ?? Text.filled(extGroup) ?? "Uncategorized"
        return PlaylistEntry(
            name: name,
            url: url,
            kind: Classifier.kind(url: url, group: group),
            group: group,
            tvgId: Text.filled(a["tvg-id"]),
            logo: Text.filled(a["tvg-logo"]),
            adult: Classifier.isAdult(group: group, name: name),
            order: order,
            attributes: a,
            header: header
        )
    }

    private static let colon = UInt8(ascii: ":")
    private static let comma = UInt8(ascii: ",")
    private static let space = UInt8(ascii: " ")
    private static let tab = UInt8(ascii: "\t")
    private static let equals = UInt8(ascii: "=")
    private static let doubleQuote = UInt8(ascii: "\"")
    private static let singleQuote = UInt8(ascii: "'")
}

/// A whole playlist's text at once, for tests and small files. A download is read a line at a time with ``M3uLines``.
public enum M3uParser {
    public static func parse(_ text: String) -> [PlaylistEntry] {
        var lines = M3uLines()
        return text.split(omittingEmptySubsequences: true, whereSeparator: \.isNewline).compactMap { lines.line(String($0)) }
    }
}
