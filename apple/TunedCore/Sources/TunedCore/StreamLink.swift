/// A stream link and the HTTP headers its server wants. Some providers only serve a stream to a given player or page:
/// the playlist says so with `#EXTVLCOPT:http-user-agent=…` or `#EXTVLCOPT:http-referrer=…` before the link, or with
/// Kodi's form, headers after a `|` (`https://cdn/a.m3u8|User-Agent=Foo&Referer=https%3A%2F%2Fsite%2F`). Both are kept
/// in the stored link in Kodi's form, so nothing else needs a column; whatever opens a connection reads them back
/// with ``split(_:)``, and whatever only needs the address uses ``address(_:)``.
public enum StreamLink {
    /// Headers in the order the playlist gave them, one value per name, so the stored link is always written the same.
    public struct Headers: Equatable, Sendable, ExpressibleByDictionaryLiteral {
        public struct Header: Equatable, Sendable {
            public let name: String
            public let value: String
        }

        public private(set) var list: [Header] = []

        public init() {}

        public init(dictionaryLiteral elements: (String, String)...) {
            for (name, value) in elements { self[name] = value }
        }

        public var isEmpty: Bool { list.isEmpty }

        public subscript(name: String) -> String? {
            get { list.first { $0.name == name }?.value }
            set {
                let index = list.firstIndex { $0.name == name }
                switch (index, newValue) {
                case let (index?, value?): list[index] = Header(name: name, value: value)
                case let (nil, value?): list.append(Header(name: name, value: value))
                case let (index?, nil): list.remove(at: index)
                case (nil, nil): break
                }
            }
        }

        /// These headers with `other`'s added; a name in both keeps its place and takes `other`'s value.
        public func merging(_ other: Headers) -> Headers {
            var out = self
            for header in other.list { out[header.name] = header.value }
            return out
        }

        public mutating func removeAll() { list.removeAll(keepingCapacity: true) }
    }

    public struct Parts: Equatable, Sendable {
        public let url: String
        public let headers: Headers

        public init(url: String, headers: Headers) {
            self.url = url
            self.headers = headers
        }
    }

    public static let userAgent = "User-Agent"
    public static let referer = "Referer"
    public static let origin = "Origin"
    public static let cookie = "Cookie"

    /// The headers Tuned sends; others are dropped rather than passed to every request.
    private static let allowed = [
        "user-agent": userAgent,
        "referer": referer,
        "referrer": referer,
        "origin": origin,
        "cookie": cookie,
    ]

    public static func split(_ link: String) -> Parts {
        guard let bar = link.firstIndex(of: "|"), link[bar...].contains("=") else { return Parts(url: link, headers: [:]) }
        var headers = Headers()
        for pair in link[link.index(after: bar)...].split(separator: "&", omittingEmptySubsequences: false) {
            guard let eq = pair.firstIndex(of: "="), eq != pair.startIndex else { continue }
            guard let name = allowed[Text.trim(pair[..<eq]).lowercased()] else { continue }
            let value = Text.trim(decode(String(pair[pair.index(after: eq)...])))
            if !value.isEmpty { headers[name] = value }
        }
        return Parts(url: Text.trim(link[..<bar]), headers: headers)
    }

    /// The link without any headers: what to show, cast or match on.
    public static func address(_ link: String) -> String { split(link).url }

    public static func join(_ url: String, _ headers: Headers) -> String {
        if headers.isEmpty { return url }
        let pairs = headers.list.map { "\($0.name)=\(Text.replace(FormCoding.encode($0.value), "+", with: "%20"))" }
        return url + "|" + pairs.joined(separator: "&")
    }

    /// A header from an `#EXTVLCOPT:` line, or nil for any other option.
    public static func vlcOption(_ line: String) -> Headers.Header? {
        guard let colon = line.firstIndex(of: ":") else { return nil }
        let option = line[line.index(after: colon)...]
        guard let eq = option.firstIndex(of: "="), eq != option.startIndex else { return nil }
        let name: String
        switch Text.trim(option[..<eq]).lowercased() {
        case "http-user-agent": name = userAgent
        case "http-referrer", "http-referer": name = referer
        case "http-origin": name = origin
        default: return nil
        }
        let value = Text.trim(option[option.index(after: eq)...])
        return value.isEmpty ? nil : Headers.Header(name: name, value: value)
    }

    private static func decode(_ value: String) -> String {
        // Not encoded after all ("Mozilla/5.0 (X11; Linux)") when the escape is broken.
        (try? FormCoding.decode(Text.replace(value, "+", with: "%2B"))) ?? value
    }
}
