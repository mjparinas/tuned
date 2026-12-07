import Foundation

/// Every line a person reads, translated in Resources/<language>.lproj/Localizable.strings (the app's 11 languages;
/// "Tuned" is never translated). The packaging script copies those into the app's Resources.
enum Strings {
    private static func text(_ key: String, _ english: String) -> String {
        NSLocalizedString(key, tableName: nil, bundle: .main, value: english, comment: "")
    }

    static var appName: String { text("app.name", "Tuned Helper") }
    static var starting: String { text("status.starting", "Starting…") }
    static var ready: String { text("status.ready", "Ready for Tuned in your browser") }
    static var playing: String { text("status.playing", "Relaying one stream, %.1f Mbit/s") }
    static var failed: String { text("status.failed", "Couldn't start: other apps are using Tuned Helper's ports") }
    static var stopStream: String { text("menu.stop", "Stop stream") }
    static var openAtLogin: String { text("menu.openAtLogin", "Open at login") }
    static var trustMenu: String { text("menu.trust", "Let Safari use Tuned Helper…") }
    static var advanced: String { text("menu.advanced", "Advanced") }
    static var homeNetwork: String { text("menu.homeNetwork", "Allow providers on my home network") }
    static var previews: String { text("menu.previews", "Allow Tuned preview sites") }
    static var copyLog: String { text("menu.copyLog", "Copy log") }
    static var about: String { text("menu.about", "About Tuned Helper") }
    static var quit: String { text("menu.quit", "Quit Tuned Helper") }
    static var aboutText: String {
        text("about.text", "Plays your provider's streams in Tuned's web player, from this Mac only. Tuned's servers never see your streams.")
    }

    static var trustTitle: String { text("trust.title", "Let Safari use Tuned Helper?") }
    static var trustExplain: String {
        text(
            "trust.explain",
            "Tuned Helper made a certificate that only covers this Mac (127.0.0.1). Trusting it lets Safari play through Tuned Helper. macOS will ask for your password."
        )
    }

    static var trustContinue: String { text("trust.continue", "Continue") }
    static var notNow: String { text("trust.notNow", "Not now") }
    static var trustFailed: String {
        text("trust.failed", "macOS didn't trust the certificate, so Safari can't use Tuned Helper yet. Chrome and Firefox still can.")
    }
}
