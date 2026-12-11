import Foundation

/// A channel's link and the headers its playlist asked for. Tuned keeps those in Kodi's form after a `|`
/// (`link|User-Agent=…&Referer=…`, core `StreamLink`), and the page may also send them alongside.
public struct StreamLink: Equatable {
    public var url: URL
    public var headers: [String: String]

    static let allowedHeaders = ["user-agent": "User-Agent", "referer": "Referer"]

    public static func parse(_ text: String, extra: [String: String] = [:]) -> StreamLink? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        var link = trimmed
        var headers: [String: String] = [:]
        if let bar = trimmed.firstIndex(of: "|") {
            link = String(trimmed[..<bar])
            for pair in trimmed[trimmed.index(after: bar)...].split(separator: "&") {
                let parts = pair.split(separator: "=", maxSplits: 1).map(String.init)
                guard parts.count == 2 else { continue }
                let value = parts[1].removingPercentEncoding ?? parts[1]
                add(parts[0], value, to: &headers)
            }
        }
        for (name, value) in extra { add(name, value, to: &headers) }
        guard let url = URL(string: link), let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
              url.host != nil
        else { return nil }
        return StreamLink(url: url, headers: headers)
    }

    /// Only User-Agent and Referer, printable and short, so a page can't smuggle anything else to the provider.
    static func add(_ name: String, _ value: String, to headers: inout [String: String]) {
        guard let canonical = allowedHeaders[name.lowercased().trimmingCharacters(in: .whitespaces)] else { return }
        guard !value.isEmpty, value.count <= 512, value.unicodeScalars.allSatisfy({ $0.value >= 0x20 && $0.value < 0x7F }) else { return }
        headers[canonical] = value
    }
}

/// What may be written about a provider address: its scheme, host and port. Never the path or query, where Xtream
/// keeps the username and password, and never a Kodi header suffix.
public enum Redact {
    public static func describe(_ url: URL) -> String {
        guard let scheme = url.scheme, let host = url.host else { return "(a link)" }
        let port = url.port.map { ":\($0)" } ?? ""
        return "\(scheme)://\(host)\(port)/…"
    }
}

/// The helper's log: the last 300 lines in memory only, copied from the menu when someone needs it. Lines hold
/// session ids, statuses, byte counts and `Redact.describe` hosts, nothing else.
public final class HelperLog {
    public static let shared = HelperLog()
    private var lines: [String] = []
    private let lock = NSLock()
    private let limit = 300

    public func add(_ line: String) {
        let stamp = ISO8601DateFormatter().string(from: Date())
        lock.lock()
        lines.append("\(stamp) \(line)")
        if lines.count > limit { lines.removeFirst(lines.count - limit) }
        lock.unlock()
    }

    public var text: String {
        lock.lock()
        defer { lock.unlock() }
        return lines.joined(separator: "\n")
    }
}
