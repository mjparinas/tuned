/// Where an Xtream Codes server keeps its playlist and guide, and how to keep login details out of logs.
public enum XtreamUrls {
    public static func normalizeServer(_ server: String) -> String {
        var trimmed = Text.trim(server)
        while trimmed.hasSuffix("/") { trimmed.removeLast() }
        let lower = trimmed.lowercased()
        return lower.hasPrefix("http://") || lower.hasPrefix("https://") ? trimmed : "http://\(trimmed)"
    }

    /// `m3u_plus` carries the categories, logos and guide ids. `output` is the form of the live links: `ts` as on
    /// Android, or `m3u8` where the player wants HLS.
    public static func playlist(server: String, username: String, password: String, output: String = "ts") -> String {
        "\(normalizeServer(server))/get.php?username=\(enc(username))&password=\(enc(password))&type=m3u_plus&output=\(output)"
    }

    public static func guide(server: String, username: String, password: String) -> String {
        "\(normalizeServer(server))/xmltv.php?username=\(enc(username))&password=\(enc(password))"
    }

    /// The account check: a small JSON answer whose `user_info.auth` is 1 for a good login.
    public static func account(server: String, username: String, password: String) -> String {
        "\(normalizeServer(server))/player_api.php?username=\(enc(username))&password=\(enc(password))"
    }

    /// Every live channel with its catch-up details (`tv_archive`, `tv_archive_duration`).
    public static func liveStreams(server: String, username: String, password: String) -> String {
        account(server: server, username: username, password: password) + "&action=get_live_streams"
    }

    /// Replaces the username and password wherever they appear (query or path), for error messages and logs.
    public static func redact(_ text: String, username: String, password: String) -> String {
        var out = text
        for secret in [password, enc(password), username, enc(username)] where secret.count >= 2 {
            out = Text.replace(out, secret, with: "•••")
        }
        return out
    }

    static func enc(_ value: String) -> String { FormCoding.encode(value) }
}
