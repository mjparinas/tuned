/// One stream connection, ever (Melvin, 2026-11-17: "i dont want to get banned"; docs/decisions/scope.md). The app's
/// player (AVPlayer, then FFmpeg fallback) sits behind this guard: the old stream is closed, and that close has
/// finished, before the next one opens. Nothing prefetches and nothing previews. Swift twin of `tv/shared` OneConnection.
public protocol StreamPlayer: AnyObject, Sendable {
    func open(url: String, headers: [String: String], startAt: Double) async throws
    /// Resolves only once the old connection is really shut.
    func close() async
}

/// Serialises play and stop so channel changes never overlap.
public actor OneConnection {
    private let player: any StreamPlayer
    private var current: String?
    /// Opens in flight or playing: never more than 1.
    public private(set) var openCount = 0
    /// The most connections ever open at once, for tests.
    public private(set) var highest = 0

    public init(player: any StreamPlayer) {
        self.player = player
    }

    /// What's playing, or nil.
    public var playing: String? { current }

    /// Closes whatever plays, then opens `url`. Calls run in order on the actor, so channel up pressed five times
    /// quickly closes and opens one after another and never overlaps. A failed open leaves nothing open and throws.
    public func play(_ url: String, headers: [String: String] = [:], startAt: Double = 0) async throws {
        await shut()
        openCount += 1
        highest = max(highest, openCount)
        do {
            try await player.open(url: url, headers: headers, startAt: startAt)
            current = url
        } catch {
            await player.close()
            openCount = 0
            current = nil
            throw error
        }
    }

    /// Closes the stream.
    public func stop() async {
        await shut()
    }

    private func shut() async {
        guard openCount > 0 else { return }
        await player.close()
        openCount = 0
        current = nil
    }
}
