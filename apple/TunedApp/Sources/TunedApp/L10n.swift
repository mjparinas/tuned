import Foundation

/// Strings the person reads. Keys match the language files under `Resources/`; the device's language picks one
/// ([languages](../../../docs/decisions/languages.md)). "Tuned" is never translated.
enum L10n {
    static var noContent: String { text("no_content") }
    static var addPlaylist: String { text("add_playlist") }
    static var liveTv: String { text("live_tv") }
    static var movies: String { text("movies") }
    static var shows: String { text("shows") }
    static var settings: String { text("settings") }
    static var tryAgain: String { text("try_again") }
    static var xtream: String { text("xtream") }
    static var playlistLink: String { text("playlist_link") }
    static var server: String { text("server") }
    static var username: String { text("username") }
    static var password: String { text("password") }

    private static func text(_ key: String) -> String {
        String(localized: String.LocalizationValue(key), bundle: .main)
    }
}
