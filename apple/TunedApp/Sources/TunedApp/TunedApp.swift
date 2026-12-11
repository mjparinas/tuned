import SwiftUI

/// Entry point for iPhone, iPad and Apple TV. Bundle id `com.tunedplayer.app` (docs/decisions/apple.md).
@main
struct TunedApp: App {
    var body: some Scene {
        WindowGroup {
            WelcomeView()
        }
    }
}
