import AppKit
import SwiftUI

/// Tuned Helper's only window is its menu-bar menu: no Dock icon (LSUIElement), no onboarding.
@main
struct TunedHelperApp: App {
    @StateObject private var model = HelperModel()

    var body: some Scene {
        MenuBarExtra {
            Text(model.statusLine)
            if model.isPlaying {
                Button(Strings.stopStream) { model.stopStream() }
            }
            Divider()
            Toggle(Strings.openAtLogin, isOn: $model.openAtLogin)
            if !model.trusted {
                Button(Strings.trustMenu) { model.trustCertificate() }
            }
            Menu(Strings.advanced) {
                Toggle(Strings.homeNetwork, isOn: $model.homeNetwork)
                Toggle(Strings.previews, isOn: $model.allowPreviews)
                Button(Strings.copyLog) { model.copyLog() }
            }
            Divider()
            Button(Strings.about) {
                NSApp.activate(ignoringOtherApps: true)
                NSApp.orderFrontStandardAboutPanel(options: [.credits: NSAttributedString(string: Strings.aboutText)])
            }
            Button(Strings.quit) { NSApp.terminate(nil) }
        } label: {
            Image(systemName: model.isPlaying ? "play.tv.fill" : "play.tv")
                .accessibilityLabel(Strings.appName)
        }
    }
}
