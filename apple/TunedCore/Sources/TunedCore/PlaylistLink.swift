/// What a pasted playlist link really is. Many providers hand out their Xtream login as a `get.php` link; reading the
/// server, username and password back out of it signs in properly, so catch-up and account status work too. Anything
/// else that looks like a web address is a plain M3U link.
public enum PlaylistLink: Equatable, Sendable {
    case xtream(server: String, username: String, password: String)
    case m3u(url: String)

    private static let xtreamPaths: Set<String> = ["get.php", "player_api.php", "xmltv.php", "panel_api.php"]

    /// Nil when `text` isn't a web address at all.
    public static func parse(_ text: String) -> PlaylistLink? {
        let trimmed = Text.trim(text)
        if trimmed.isEmpty || trimmed.contains(where: \.isWhitespace) { return nil }
        let withScheme = trimmed.contains("://") ? trimmed : "http://\(trimmed)"
        guard let address = Address(withScheme) else { return nil }
        guard address.scheme == "http" || address.scheme == "https" else { return nil }
        let host = address.host
        if !host.contains("."), host != "localhost", !host.contains(":") { return nil }
        return xtream(address) ?? .m3u(url: withScheme)
    }

    /// The login inside an Xtream `get.php` (or `player_api.php`, `xmltv.php`) link, or nil for any other link.
    private static func xtream(_ address: Address) -> PlaylistLink? {
        let file = Text.afterLast(address.path, "/").lowercased()
        guard xtreamPaths.contains(file) else { return nil }
        let query = query(address.query)
        guard let user = query["username"], let pass = query["password"], !user.isEmpty, !pass.isEmpty else { return nil }
        let base = address.path.lastIndex(of: "/").map { String(address.path[..<$0]) } ?? address.path
        return .xtream(server: "\(address.scheme)://\(address.host)\(address.port.map { ":\($0)" } ?? "")\(base)", username: user, password: pass)
    }

    private static let headerGuidePattern = Pattern(#"(?:x-tvg-url|url-tvg|tvg-url)\s*=\s*["']([^"']+)["']"#, ignoringCase: true)

    /// The guide an M3U file names in its `#EXTM3U` line (`x-tvg-url`, `url-tvg` or `tvg-url`), so a plain link gets
    /// its guide without the person finding it. Several links separated by commas: the first.
    public static func headerGuide(_ firstLine: String) -> String? {
        let start = String(firstLine.drop(while: \.isWhitespace))
        guard Text.hasPrefix(start, ignoringCase: "#EXTM3U") else { return nil }
        guard let value = headerGuidePattern.firstGroup(in: firstLine) else { return nil }
        return value
            .split(separator: ",", omittingEmptySubsequences: false)
            .map { Text.trim($0) }
            .first { Text.hasPrefix($0, ignoringCase: "http://") || Text.hasPrefix($0, ignoringCase: "https://") }
    }

    private static func query(_ raw: String) -> [String: String] {
        var out: [String: String] = [:]
        for pair in raw.split(separator: "&") {
            guard let eq = pair.firstIndex(of: "=") else { continue }
            guard let key = try? FormCoding.decode(String(pair[..<eq])),
                  let value = try? FormCoding.decode(String(pair[pair.index(after: eq)...]))
            else { continue }
            out[key.lowercased()] = value
        }
        return out
    }

    /// A web address taken apart by hand, so a provider's odd host name or path reads the same on every system.
    private struct Address {
        let scheme: String
        let host: String
        let port: Int?
        let path: String
        let query: String

        init?(_ text: String) {
            // Hand-parsed so Linux CI (no Foundation bridge on String) matches Apple.
            guard let schemeMark = Text.indexOf(text, "://") else { return nil }
            scheme = String(text[..<schemeMark]).lowercased()
            let afterScheme = text[text.index(schemeMark, offsetBy: 3)...]
            let authorityEnd = afterScheme.firstIndex(where: { $0 == "/" || $0 == "?" || $0 == "#" }) ?? afterScheme.endIndex
            var authority = afterScheme[..<authorityEnd]
            if let at = authority.lastIndex(of: "@") {
                authority = authority[authority.index(after: at)...]
            }
            if authority.first == "[" {
                // An IPv6 address keeps its brackets: "[::1]:8080".
                guard let close = authority.firstIndex(of: "]") else { return nil }
                host = String(authority[...close])
                let after = authority[authority.index(after: close)...]
                if after.first == ":" {
                    let digits = after.dropFirst()
                    if digits.isEmpty {
                        port = nil
                    } else {
                        guard let number = Int(digits) else { return nil }
                        port = number
                    }
                } else {
                    port = nil
                }
            } else if let colon = authority.lastIndex(of: ":") {
                host = String(authority[..<colon])
                let digits = authority[authority.index(after: colon)...]
                if digits.isEmpty {
                    port = nil
                } else {
                    guard let number = Int(digits) else { return nil }
                    port = number
                }
            } else {
                host = String(authority)
                port = nil
            }
            if host.isEmpty { return nil }
            let afterAuthority = afterScheme[authorityEnd...]
            let withoutFragment: Substring
            if let hash = afterAuthority.firstIndex(of: "#") {
                withoutFragment = afterAuthority[..<hash]
            } else {
                withoutFragment = afterAuthority
            }
            if let mark = withoutFragment.firstIndex(of: "?") {
                path = String(withoutFragment[..<mark])
                query = String(withoutFragment[withoutFragment.index(after: mark)...])
            } else {
                path = String(withoutFragment)
                query = ""
            }
        }
    }
}
