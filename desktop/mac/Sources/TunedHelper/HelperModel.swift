import AppKit
import Foundation
import HelperCore
import Security
import ServiceManagement

/// Runs the relay and its listeners, and holds what the menu shows.
@MainActor
final class HelperModel: ObservableObject {
    enum State: Equatable {
        case starting
        case ready
        case playing(Double)
        case failed
    }

    @Published private(set) var state: State = .starting
    @Published private(set) var trusted = false
    @Published var openAtLogin: Bool {
        didSet { setOpenAtLogin(openAtLogin) }
    }

    @Published var homeNetwork: Bool {
        didSet {
            defaults.set(homeNetwork, forKey: "homeNetwork")
            applySettings()
        }
    }

    @Published var allowPreviews: Bool {
        didSet {
            defaults.set(allowPreviews, forKey: "allowPreviews")
            applySettings()
        }
    }

    private let defaults = UserDefaults.standard
    private let relay: Relay
    private var servers: [HTTPServer] = []
    private var identity: SecIdentity?

    static var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "dev"
    }

    init() {
        homeNetwork = defaults.bool(forKey: "homeNetwork")
        allowPreviews = defaults.bool(forKey: "allowPreviews")
        openAtLogin = SMAppService.mainApp.status == .enabled
        relay = Relay(version: HelperModel.version)
        applySettings()
        relay.onStatus = { [weak self] status in
            Task { @MainActor in
                guard let self, self.state != .failed, self.state != .starting else { return }
                self.state = status.playing ? .playing(status.bitsPerSecond) : .ready
            }
        }
        firstLaunchDefaults()
        start()
    }

    private func applySettings() {
        var settings = RelaySettings()
        settings.homeNetwork = homeNetwork
        settings.allowPreviews = allowPreviews
        relay.queue.async { [relay] in relay.settings = settings }
    }

    /// Open at login is on unless the person turns it off (docs/decisions/web.md).
    private func firstLaunchDefaults() {
        guard !defaults.bool(forKey: "didFirstLaunch") else { return }
        defaults.set(true, forKey: "didFirstLaunch")
        setOpenAtLogin(true)
        openAtLogin = SMAppService.mainApp.status == .enabled
    }

    private func setOpenAtLogin(_ on: Bool) {
        do {
            if on, SMAppService.mainApp.status != .enabled { try SMAppService.mainApp.register() }
            if !on, SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() }
        } catch {
            HelperLog.shared.add("couldn't change Open at login")
        }
    }

    /// Binds the first pair of ports that is free: https with the local certificate, and plain http beside it.
    private func start() {
        identity = LocalCertificate.identity()
        if let identity { trusted = LocalCertificate.isTrusted(identity) }
        tryPair(0)
    }

    private func tryPair(_ index: Int) {
        guard index < HelperPorts.pairs.count else {
            state = .failed
            HelperLog.shared.add("every port pair is taken")
            return
        }
        let pair = HelperPorts.pairs[index]
        let relay = relay
        let wanted: [(UInt16, SecIdentity?)] = identity.map { [(pair.https, $0), (pair.http, nil)] } ?? [(pair.http, nil)]
        let servers = wanted.map { port, identity in
            HTTPServer(port: port, identity: identity, queue: relay.queue) { request, responder in
                relay.handle(request, responder, port: port)
            }
        }
        let attempt = PairAttempt(expected: servers.count)
        for server in servers {
            server.start { ok in
                Task { @MainActor in
                    guard let allOK = attempt.answer(ok) else { return }
                    if allOK {
                        self.servers = servers
                        self.state = .ready
                        HelperLog.shared.add("listening on 127.0.0.1:\(pair.https) (https) and :\(pair.http) (http)")
                        self.askToTrustOnce()
                    } else {
                        servers.forEach { $0.stop() }
                        self.tryPair(index + 1)
                    }
                }
            }
        }
    }

    func stopStream() {
        relay.stopAll()
    }

    /// Asks once, the first time, so Safari works without a trip to the menu; afterwards it's a menu item.
    private func askToTrustOnce() {
        guard identity != nil, !trusted, !defaults.bool(forKey: "askedToTrust") else { return }
        defaults.set(true, forKey: "askedToTrust")
        trustCertificate()
    }

    func trustCertificate() {
        guard let identity else { return }
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = Strings.trustTitle
        alert.informativeText = Strings.trustExplain
        alert.addButton(withTitle: Strings.trustContinue)
        alert.addButton(withTitle: Strings.notNow)
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        Task.detached {
            let ok = LocalCertificate.trust(identity)
            await MainActor.run {
                self.trusted = ok
                if !ok {
                    let failed = NSAlert()
                    failed.messageText = Strings.trustFailed
                    failed.runModal()
                }
            }
        }
    }

    func copyLog() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(HelperLog.shared.text, forType: .string)
    }

    var statusLine: String {
        switch state {
        case .starting: Strings.starting
        case .ready: Strings.ready
        case let .playing(bits): String(format: Strings.playing, bits / 1_000_000)
        case .failed: Strings.failed
        }
    }

    var isPlaying: Bool {
        if case .playing = state { return true }
        return false
    }
}

/// Counts the listeners of one port pair as they answer; the last answer says whether all of them bound.
@MainActor
final class PairAttempt {
    private let expected: Int
    private var answers = 0
    private var allOK = true

    init(expected: Int) {
        self.expected = expected
    }

    func answer(_ ok: Bool) -> Bool? {
        answers += 1
        allOK = allOK && ok
        return answers == expected ? allOK : nil
    }
}
