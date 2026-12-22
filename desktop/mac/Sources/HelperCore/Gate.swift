import Foundation

/// The ports /watch probes, in order: https (the local certificate, which Safari needs) then plain http (Chrome and
/// Firefox treat http://127.0.0.1 as secure). The page's list is `HELPER_PORTS` in devices/public/watch/helper.mjs.
public enum HelperPorts {
    public static let pairs: [(https: UInt16, http: UInt16)] = [(47821, 47822), (47831, 47832), (47841, 47842)]
}

public enum OriginStatus: Equatable {
    /// No Origin header: a plain `<video src>` load, or a person opening the address themselves.
    case absent
    case allowed(String)
    case refused
}

/// Who may talk to the helper. Only the person's own browser on Tuned's own pages: the listener is bound to loopback,
/// the Host header must name loopback (so a DNS-rebinding page can't reach it), and the Origin must be Tuned's.
public struct Gate {
    public static let productionOrigins: Set<String> = [
        "https://www.tunedplayer.com",
        "https://tunedplayer.com",
        "https://tuned.mjparinas.workers.dev",
    ]

    /// Preview and staging Workers on Tuned's Cloudflare account only, never any `*.workers.dev` site.
    static let previewPattern = #"^https://(?:[a-z0-9-]+-)?tuned(?:-staging)?\.mjparinas\.workers\.dev$"#

    public var allowPreviews: Bool

    public init(allowPreviews: Bool = false) {
        self.allowPreviews = allowPreviews
    }

    public func hostAllowed(_ host: String?, port: UInt16) -> Bool {
        guard let host = host?.lowercased() else { return false }
        return host == "127.0.0.1:\(port)" || host == "localhost:\(port)"
    }

    public func origin(_ value: String?) -> OriginStatus {
        guard let value, !value.isEmpty else { return .absent }
        if Gate.productionOrigins.contains(value) { return .allowed(value) }
        if allowPreviews, value.range(of: Gate.previewPattern, options: .regularExpression) != nil { return .allowed(value) }
        return .refused
    }

    /// Whether a connection's far end is this Mac. The listener only binds 127.0.0.1; this checks again.
    public static func peerIsLoopback(_ host: String) -> Bool {
        let bare = host.split(separator: "%").first.map(String.init) ?? host
        if bare.hasPrefix("127.") { return true }
        return bare == "::1" || bare == "::ffff:127.0.0.1"
    }

    /// Headers every answer to an allowed origin carries.
    public static func corsHeaders(_ origin: String) -> [(String, String)] {
        [
            ("Access-Control-Allow-Origin", origin),
            ("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges"),
            ("Vary", "Origin"),
        ]
    }

    /// The answer to a CORS preflight, including Chrome's Private Network Access header.
    public static func preflightHeaders(_ origin: String) -> [(String, String)] {
        corsHeaders(origin) + [
            ("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS"),
            ("Access-Control-Allow-Headers", "Content-Type, Range"),
            ("Access-Control-Allow-Private-Network", "true"),
            ("Access-Control-Max-Age", "600"),
        ]
    }
}
