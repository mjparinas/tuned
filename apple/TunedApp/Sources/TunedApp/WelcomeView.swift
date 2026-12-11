import SwiftUI

/// First screen: Tuned provides no content; add a playlist. Matches the Android / TV onboarding rule.
struct WelcomeView: View {
    var body: some View {
        VStack(spacing: 24) {
            Text("Tuned")
                .font(.largeTitle.bold())
            Text(L10n.noContent)
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
            Text(L10n.addPlaylist)
                .font(.headline)
        }
        .padding(32)
        .frame(maxWidth: 560)
    }
}

#Preview {
    WelcomeView()
}
