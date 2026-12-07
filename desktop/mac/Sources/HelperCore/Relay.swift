import Foundation
import Security

public struct RelaySettings {
    public var allowPreviews = false
    public var homeNetwork = false
    /// Only the tests turn this on, to reach their stand-in provider on 127.0.0.1.
    public var loopbackForTests = false
    public var idleSeconds: TimeInterval = 20
    /// How often idle sessions are looked for and the menu's rate is updated.
    public var tickSeconds: TimeInterval = 5

    public init() {}
}

/// What the menu shows.
public struct RelayStatus: Equatable {
    public var playing: Bool
    public var bitsPerSecond: Double
}

/// The relay behind both listeners. One stream connection, ever (AGENTS.md): at most one session, its provider
/// requests run one at a time, a new session waits for the old one's connection to close before it dials, nothing
/// prefetches, and a session nobody asks for in `idleSeconds` closes. All state lives on `queue`.
public final class Relay {
    public let version: String
    public let queue: DispatchQueue
    public var settings: RelaySettings
    public var gate: Gate { Gate(allowPreviews: settings.allowPreviews) }
    /// Called on `queue` whenever playing starts or stops, and every few seconds while it plays.
    public var onStatus: ((RelayStatus) -> Void)?

    private var session: Session?
    private var closing: [Session] = []
    private var idleTimer: DispatchSourceTimer?
    private var rateBytes = 0
    private var rateSince = Date()
    private let resolveQueue = DispatchQueue(label: "tuned.helper.resolve", attributes: .concurrent)

    public init(version: String, settings: RelaySettings = RelaySettings(), queue: DispatchQueue = DispatchQueue(label: "tuned.helper.relay")) {
        self.version = version
        self.settings = settings
        self.queue = queue
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now() + settings.tickSeconds, repeating: settings.tickSeconds)
        timer.setEventHandler { [weak self] in self?.tick() }
        timer.resume()
        idleTimer = timer
    }

    deinit {
        idleTimer?.cancel()
    }

    /// The handler both servers call, on `queue`. `port` is the port the request came in on, for the Host check.
    public func handle(_ request: HTTPRequest, _ responder: Responder, port: UInt16) {
        guard gate.hostAllowed(request.headers["host"], port: port) else { return responder.send(status: 403) }
        let origin = gate.origin(request.headers["origin"])
        if origin == .refused { return responder.send(status: 403) }
        var cors: [(String, String)] = []
        if case let .allowed(value) = origin { cors = Gate.corsHeaders(value) }
        let parts = request.path.split(separator: "/").map(String.init)

        switch (request.method, parts.first) {
        case ("OPTIONS", _):
            guard case let .allowed(value) = origin else { return responder.send(status: 403) }
            responder.send(status: 204, headers: Gate.preflightHeaders(value))
        case ("GET", "hello"):
            if cors.isEmpty {
                return responder.send(
                    status: 200, headers: [("Content-Type", "text/plain; charset=utf-8")], body: Data("Tuned Helper is running.\n".utf8)
                )
            }
            responder.json(headers: cors, ["app": "tuned-helper", "version": version, "api": 1, "playing": session != nil])
        case ("POST", "open"):
            guard !cors.isEmpty else { return responder.send(status: 403) }
            open(request, responder, cors: cors)
        case ("DELETE", "p"):
            guard !cors.isEmpty else { return responder.send(status: 403) }
            if parts.count >= 2, session?.id == parts[1] { closeSession(reason: "closed by the page") }
            responder.send(status: 204, headers: cors)
        case ("GET", "p"), ("HEAD", "p"):
            media(request, responder, parts: parts, cors: cors)
        default:
            responder.send(status: 404, headers: cors)
        }
    }

    /// Stops whatever is playing (the menu's Stop stream).
    public func stopAll() {
        queue.async { self.closeSession(reason: "stopped from the menu") }
    }

    // MARK: Sessions

    private func open(_ request: HTTPRequest, _ responder: Responder, cors: [(String, String)]) {
        guard let body = try? JSONSerialization.jsonObject(with: request.body) as? [String: Any],
              let text = body["url"] as? String
        else { return responder.send(status: 400, headers: cors) }
        let extra = (body["headers"] as? [String: String]) ?? [:]
        guard let link = StreamLink.parse(text, extra: extra) else { return responder.send(status: 400, headers: cors) }
        closeSession(reason: "a new stream opened")
        let next = Session(link: link, relay: self)
        session = next
        rateBytes = 0
        rateSince = Date()
        HelperLog.shared.add("open \(next.id) \(Redact.describe(link.url))")
        report()
        let ext = Playlist.pathExtension(of: link.url)
        responder.json(headers: cors, ["id": next.id, "path": "/p/\(next.id)/stream.\(ext == "bin" ? "ts" : ext)"])
    }

    private func closeSession(reason: String) {
        guard let current = session else { return }
        session = nil
        HelperLog.shared.add("close \(current.id): \(reason)")
        closing.append(current)
        current.close { [weak self, weak current] in
            guard let self, let current else { return }
            self.closing.removeAll { $0 === current }
        }
        report()
    }

    /// Runs `body` once every old session's connection has closed, or after three seconds whatever happens, so a
    /// stuck socket can't block playing for ever.
    func whenQuiet(_ body: @escaping () -> Void) {
        waitQuiet(until: Date().addingTimeInterval(3), body)
    }

    private func waitQuiet(until deadline: Date, _ body: @escaping () -> Void) {
        if closing.isEmpty || Date() >= deadline { return body() }
        queue.asyncAfter(deadline: .now() + 0.05) { [weak self] in self?.waitQuiet(until: deadline, body) }
    }

    private func media(_ request: HTTPRequest, _ responder: Responder, parts: [String], cors: [(String, String)]) {
        guard parts.count >= 3, let current = session, current.id == parts[1] else { return responder.send(status: 404, headers: cors) }
        let url: URL?
        let isRoot: Bool
        if parts[2].hasPrefix("stream") {
            url = current.link.url
            isRoot = true
        } else if parts[2] == "r", parts.count >= 4, let index = Int(parts[3].split(separator: ".").first ?? "") {
            url = current.resource(index)
            isRoot = false
        } else {
            url = nil
            isRoot = false
        }
        guard let url else { return responder.send(status: 404, headers: cors) }
        current.enqueue(Fetch(url: url, method: request.method, range: request.headers["range"], responder: responder, cors: cors), preempt: isRoot)
    }

    private func tick() {
        if let current = session, current.idle(for: settings.idleSeconds) { closeSession(reason: "idle") }
        report()
    }

    func countBytes(_ count: Int) {
        rateBytes += count
    }

    private func report() {
        let elapsed = max(Date().timeIntervalSince(rateSince), 0.001)
        let status = RelayStatus(playing: session != nil, bitsPerSecond: session == nil ? 0 : Double(rateBytes * 8) / elapsed)
        rateBytes = 0
        rateSince = Date()
        onStatus?(status)
    }

    /// Whether the host may be fetched, resolved off the relay's queue; `done` runs on it.
    func checkHost(_ url: URL, done: @escaping (Bool) -> Void) {
        guard let host = url.host else { return done(false) }
        let settings = settings
        resolveQueue.async { [queue] in
            let kinds = Target.resolve(host).map(Target.classify)
            let ok = Target.allowed(kinds, homeNetwork: settings.homeNetwork, loopbackForTests: settings.loopbackForTests)
            queue.async { done(ok) }
        }
    }
}

/// One request the browser made, waiting its turn for the provider.
struct Fetch {
    var url: URL
    var method: String
    var range: String?
    var responder: Responder
    var cors: [(String, String)]
}

/// One channel being played: its provider link, the addresses its playlists named, and the one URLSession its
/// requests share (one connection per host, nothing cached, no cookies kept).
final class Session: NSObject, URLSessionDataDelegate {
    let id: String
    let link: StreamLink
    private weak var relay: Relay?
    private var urlSession: URLSession!
    private var resources: [URL] = []
    private var resourceIndex: [URL: Int] = [:]
    private var resourceBase = 0
    private var queue: [Fetch] = []
    private var current: Running?
    private var lastUse = Date()
    private var closed = false
    private var onInvalid: (() -> Void)?

    static let resourceLimit = 4000

    init(link: StreamLink, relay: Relay) {
        id = Session.makeId()
        self.link = link
        self.relay = relay
        super.init()
        let config = URLSessionConfiguration.ephemeral
        config.httpMaximumConnectionsPerHost = 1
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.timeoutIntervalForRequest = 15
        let delegateQueue = OperationQueue()
        delegateQueue.underlyingQueue = relay.queue
        delegateQueue.maxConcurrentOperationCount = 1
        urlSession = URLSession(configuration: config, delegate: self, delegateQueue: delegateQueue)
    }

    static func makeId() -> String {
        var bytes = [UInt8](repeating: 0, count: 16)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    func idle(for seconds: TimeInterval) -> Bool {
        current == nil && queue.isEmpty && Date().timeIntervalSince(lastUse) > seconds
    }

    /// The helper path standing for a provider address, given out once per address.
    func path(for url: URL) -> String {
        if let index = resourceIndex[url] { return "/p/\(id)/r/\(index).\(Playlist.pathExtension(of: url))" }
        let index = resourceBase + resources.count
        resources.append(url)
        resourceIndex[url] = index
        if resources.count > Session.resourceLimit {
            let drop = resources.count - Session.resourceLimit
            for old in resources.prefix(drop) { resourceIndex[old] = nil }
            resources.removeFirst(drop)
            resourceBase += drop
        }
        return "/p/\(id)/r/\(index).\(Playlist.pathExtension(of: url))"
    }

    func resource(_ index: Int) -> URL? {
        let offset = index - resourceBase
        return resources.indices.contains(offset) ? resources[offset] : nil
    }

    /// Queues a request. A request for the stream itself (a seek in a film, or the player starting over) replaces
    /// the one in flight rather than waiting behind it; everything else waits its turn.
    func enqueue(_ fetch: Fetch, preempt: Bool) {
        guard !closed else { return fetch.responder.send(status: 404, headers: fetch.cors) }
        lastUse = Date()
        fetch.responder.onClose = { [weak self, weak responder = fetch.responder] in
            guard let self, let responder else { return }
            self.queue.removeAll { $0.responder === responder }
            if let running = self.current, running.fetch.responder === responder { self.drop(running) }
        }
        if preempt {
            for waiting in queue { waiting.responder.send(status: 404, headers: waiting.cors) }
            queue.removeAll()
            if let running = current {
                running.fetch.responder.finish()
                drop(running)
            }
        }
        queue.append(fetch)
        next()
    }

    /// Lets go of the request in flight at once, whether or not its provider request has started. Callbacks for
    /// it check `current === running`, so a late one does nothing.
    private func drop(_ running: Running) {
        running.task?.cancel()
        if current === running { current = nil }
        next()
    }

    private func next() {
        guard !closed, current == nil, !queue.isEmpty, let relay else { return }
        let fetch = queue.removeFirst()
        if fetch.responder.isClosed { return next() }
        let running = Running(fetch: fetch)
        current = running
        relay.whenQuiet { [weak self] in
            guard let self, self.current === running else { return }
            relay.checkHost(fetch.url) { [weak self] ok in
                guard let self, self.current === running else { return }
                guard ok else {
                    HelperLog.shared.add("refused \(self.id): \(Redact.describe(fetch.url)) is not a public address")
                    return self.end(running, status: 403)
                }
                // Always GET: a HEAD from the browser is answered from the provider's GET headers, then cancelled.
                var request = URLRequest(url: fetch.url)
                request.httpMethod = "GET"
                for (name, value) in self.link.headers { request.setValue(value, forHTTPHeaderField: name) }
                if let range = fetch.range { request.setValue(range, forHTTPHeaderField: "Range") }
                let task = self.urlSession.dataTask(with: request)
                running.task = task
                task.resume()
            }
        }
    }

    private func end(_ running: Running, status: Int? = nil) {
        if let status, !running.started {
            running.fetch.responder.send(status: status, headers: running.fetch.cors)
        } else {
            running.fetch.responder.finish()
        }
        lastUse = Date()
        drop(running)
    }

    func close(_ done: @escaping () -> Void) {
        guard !closed else { return done() }
        closed = true
        onInvalid = done
        for waiting in queue { waiting.responder.send(status: 404, headers: waiting.cors) }
        queue.removeAll()
        current?.fetch.responder.finish()
        current = nil
        urlSession.invalidateAndCancel()
    }

    // MARK: URLSession

    func urlSession(_: URLSession, didBecomeInvalidWithError _: Error?) {
        let done = onInvalid
        onInvalid = nil
        done?()
    }

    func urlSession(_: URLSession, task: URLSessionTask, willPerformHTTPRedirection _: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void)
    {
        guard let running = current, running.task === task, let url = request.url, running.redirects < 3 else { return completionHandler(nil) }
        running.redirects += 1
        relay?.checkHost(url) { ok in completionHandler(ok ? request : nil) }
    }

    func urlSession(_: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void)
    {
        guard let running = current, running.task === dataTask, let http = response as? HTTPURLResponse else { return completionHandler(.cancel) }
        let fetch = running.fetch
        if http.statusCode >= 300 {
            HelperLog.shared.add("provider answered \(http.statusCode) for \(id)")
            end(running, status: http.statusCode >= 400 && http.statusCode < 600 ? http.statusCode : 502)
            return completionHandler(.cancel)
        }
        let kind = Content.classify(contentType: http.value(forHTTPHeaderField: "Content-Type"), path: (http.url ?? fetch.url).path)
        running.kind = kind
        running.finalURL = http.url ?? fetch.url
        switch kind {
        case .refused:
            HelperLog.shared.add("refused \(id): the provider sent something that isn't a stream")
            end(running, status: 502)
            return completionHandler(.cancel)
        case .playlist, .maybePlaylist:
            completionHandler(.allow)
        case .media:
            var headers = fetch.cors
            headers.append(("Content-Type", http.value(forHTTPHeaderField: "Content-Type") ?? "application/octet-stream"))
            for name in ["Content-Length", "Content-Range", "Accept-Ranges"] {
                if let value = http.value(forHTTPHeaderField: name) { headers.append((name, value)) }
            }
            running.started = true
            fetch.responder.start(status: http.statusCode == 206 ? 206 : 200, headers: headers)
            if fetch.method == "HEAD" {
                end(running)
                return completionHandler(.cancel)
            }
            completionHandler(.allow)
        }
    }

    func urlSession(_: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard let running = current, running.task === dataTask else { return }
        lastUse = Date()
        switch running.kind {
        case .media:
            relay?.countBytes(data.count)
            running.pending += data.count
            if running.pending > 4 * 1024 * 1024, !running.suspended {
                running.suspended = true
                dataTask.suspend()
            }
            running.fetch.responder.write(data) { [weak self, weak running] ok in
                guard let self, let running else { return }
                running.pending -= data.count
                if !ok {
                    running.task?.cancel()
                    return
                }
                if running.suspended, running.pending < 1024 * 1024, self.current === running {
                    running.suspended = false
                    running.task?.resume()
                }
            }
        default:
            running.body.append(data)
            if running.body.count > Content.playlistLimit {
                end(running, status: 502)
            }
        }
    }

    func urlSession(_: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let running = current, running.task === task else { return }
        if let error {
            let timedOut = (error as? URLError)?.code == .timedOut
            if (error as? URLError)?.code != .cancelled { HelperLog.shared.add("provider request failed for \(id)\(timedOut ? " (timed out)" : "")") }
            return end(running, status: timedOut ? 504 : 502)
        }
        guard running.kind == .playlist || running.kind == .maybePlaylist else { return end(running) }
        guard Content.looksLikePlaylist(running.body) else {
            HelperLog.shared.add("refused \(id): not an HLS playlist")
            return end(running, status: 502)
        }
        let text = String(decoding: running.body, as: UTF8.self)
        let rewritten = Playlist.rewrite(text, base: running.finalURL ?? running.fetch.url) { path(for: $0) }
        running.started = true
        let body = running.fetch.method == "HEAD" ? Data() : Data(rewritten.utf8)
        running.fetch.responder.send(
            status: 200, headers: running.fetch.cors + [("Content-Type", "application/vnd.apple.mpegurl")], body: body
        )
        relay?.countBytes(running.body.count)
        if current === running { current = nil }
        lastUse = Date()
        next()
    }
}

/// The request in flight to the provider.
final class Running {
    let fetch: Fetch
    var task: URLSessionDataTask?
    var kind: Content.Kind = .media
    var finalURL: URL?
    var body = Data()
    var started = false
    var redirects = 0
    var pending = 0
    var suspended = false

    init(fetch: Fetch) {
        self.fetch = fetch
    }
}
