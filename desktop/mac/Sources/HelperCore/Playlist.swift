import Foundation

/// Rewrites an HLS playlist so every address in it (variants, segments, keys, maps, renditions) points back at the
/// helper. The browser never sees a provider address, so the login in it never reaches a media request.
public enum Playlist {
    static let uriAttribute = try! NSRegularExpression(pattern: #"URI="([^"]*)""#)

    /// `map` turns a provider address into the helper path that stands for it.
    public static func rewrite(_ text: String, base: URL, map: (URL) -> String) -> String {
        var out: [String] = []
        for rawLine in text.components(separatedBy: .newlines) {
            let line = rawLine.trimmingCharacters(in: .whitespaces)
            if line.isEmpty {
                out.append(line)
            } else if line.hasPrefix("#") {
                out.append(rewriteAttributes(line, base: base, map: map))
            } else if let url = resolve(line, base: base) {
                out.append(map(url))
            } else {
                out.append(line)
            }
        }
        while out.last == "" { out.removeLast() }
        return out.joined(separator: "\n") + "\n"
    }

    static func rewriteAttributes(_ line: String, base: URL, map: (URL) -> String) -> String {
        let ns = line as NSString
        var result = line
        for match in uriAttribute.matches(in: line, range: NSRange(location: 0, length: ns.length)).reversed() {
            let value = ns.substring(with: match.range(at: 1))
            guard let url = resolve(value, base: base) else { continue }
            let range = Range(match.range(at: 1), in: result)!
            result.replaceSubrange(range, with: map(url))
        }
        return result
    }

    /// An absolute http or https address, or nil (data: keys and the like stay as they are).
    static func resolve(_ value: String, base: URL) -> URL? {
        guard let url = URL(string: value, relativeTo: base)?.absoluteURL,
              let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https"
        else { return nil }
        return url
    }

    /// The extension a helper path keeps, so Safari's own player can tell a playlist from a segment.
    public static func pathExtension(of url: URL) -> String {
        let ext = url.pathExtension.lowercased()
        guard (1 ... 5).contains(ext.count), ext.allSatisfy({ $0.isLetter || $0.isNumber }), ext.allSatisfy(\.isASCII) else { return "bin" }
        return ext
    }
}
