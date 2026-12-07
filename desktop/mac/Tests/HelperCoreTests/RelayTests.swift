@testable import HelperCore
import XCTest

/// A stand-in provider on the loopback that counts its open stream connections, as :fakeprovider does for the app.
final class FakeProvider {
    let queue = DispatchQueue(label: "test.provider")
    private(set) var server: HTTPServer!
    private let lock = NSLock()
    private var active = 0
    private var maxActiveValue = 0
    private var log: [(String, Date)] = []

    var port: UInt16 { server.port }
    var base: String { "http://127.0.0.1:\(port)" }

    init() {
        server = HTTPServer(port: 0, queue: queue) { [unowned self] request, responder in self.handle(request, responder) }
        let ready = DispatchSemaphore(value: 0)
        server.start { _ in ready.signal() }
        ready.wait()
    }

    var activeStreams: Int { locked { active } }
    var maxActive: Int { locked { maxActiveValue } }
    func time(of event: String) -> Date? { locked { log.first { $0.0 == event }?.1 } }

    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    private func record(_ event: String, delta: Int) {
        locked {
            active += delta
            maxActiveValue = max(maxActiveValue, active)
            log.append((event, Date()))
        }
    }

    private func handle(_ request: HTTPRequest, _ responder: Responder) {
        let path = request.path
        if path.hasSuffix("/1.m3u8") {
            let body = """
            #EXTM3U
            #EXT-X-TARGETDURATION:2
            #EXT-X-KEY:METHOD=AES-128,URI="key.bin"
            #EXTINF:2.0,
            seg1.ts
            #EXTINF:2.0,
            \(base)/live/alice/s3cret/seg2.ts
            """
            responder.send(status: 200, headers: [("Content-Type", "application/vnd.apple.mpegurl")], body: Data(body.utf8))
        } else if path.hasSuffix("/seg1.ts") {
            responder.send(status: 200, headers: [("Content-Type", "video/mp2t")], body: Data("SEGMENT1".utf8))
        } else if path == "/page" {
            responder.send(status: 200, headers: [("Content-Type", "text/html")], body: Data("<html>router</html>".utf8))
        } else if path.hasSuffix(".ts") {
            let name = String(path.split(separator: "/").last ?? "")
            record("open \(name)", delta: 1)
            responder.onClose = { [weak self] in self?.record("close \(name)", delta: -1) }
            responder.start(status: 200, headers: [("Content-Type", "video/mp2t")])
            func pump() {
                guard !responder.isClosed else { return }
                responder.write(Data(repeating: 0x47, count: 188 * 10)) { _ in }
                queue.asyncAfter(deadline: .now() + 0.05, execute: pump)
            }
            pump()
        } else {
            responder.send(status: 404)
        }
    }
}

final class RelayTests: XCTestCase {
    static let origin = "https://www.tunedplayer.com"
    var provider: FakeProvider!
    var relay: Relay!
    var server: HTTPServer!
    var base: String { "http://127.0.0.1:\(server.port)" }
    let client = URLSession(configuration: .ephemeral)

    override func setUp() {
        provider = FakeProvider()
        var settings = RelaySettings()
        settings.loopbackForTests = true
        settings.idleSeconds = 0.5
        settings.tickSeconds = 0.2
        makeRelay(settings)
    }

    func makeRelay(_ settings: RelaySettings) {
        server?.stop()
        relay = Relay(version: "1.0.0", settings: settings)
        var box: HTTPServer?
        let relay = relay!
        box = HTTPServer(port: 0, queue: relay.queue) { request, responder in relay.handle(request, responder, port: box?.port ?? 0) }
        server = box
        let ready = DispatchSemaphore(value: 0)
        server.start { _ in ready.signal() }
        ready.wait()
    }

    override func tearDown() {
        server.stop()
        provider.server.stop()
    }

    func call(_ method: String, _ path: String, origin: String? = origin, json: [String: Any]? = nil) -> (Int, Data) {
        var request = URLRequest(url: URL(string: base + path)!)
        request.httpMethod = method
        request.timeoutInterval = 5
        if let origin { request.setValue(origin, forHTTPHeaderField: "Origin") }
        if let json {
            request.httpBody = try? JSONSerialization.data(withJSONObject: json)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let done = expectation(description: path)
        var result = (0, Data())
        client.dataTask(with: request) { data, response, _ in
            result = ((response as? HTTPURLResponse)?.statusCode ?? 0, data ?? Data())
            done.fulfill()
        }.resume()
        wait(for: [done], timeout: 8)
        return result
    }

    func open(_ url: String) throws -> (id: String, path: String) {
        let (status, data) = call("POST", "/open", json: ["url": url])
        XCTAssertEqual(status, 200)
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        return (try XCTUnwrap(body["id"] as? String), try XCTUnwrap(body["path"] as? String))
    }

    func waitUntil(_ timeout: TimeInterval = 3, _ condition: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(timeout)
        while Date() < end {
            if condition() { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.02))
        }
        return condition()
    }

    func testHelloAnswersTunedAndRefusesOthers() throws {
        let (status, data) = call("GET", "/hello")
        XCTAssertEqual(status, 200)
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(body["app"] as? String, "tuned-helper")
        XCTAssertEqual(body["api"] as? Int, 1)
        XCTAssertEqual(call("GET", "/hello", origin: "https://evil.example").0, 403)
        XCTAssertEqual(call("POST", "/open", origin: nil, json: ["url": "\(provider.base)/x.ts"]).0, 403)
        XCTAssertEqual(call("POST", "/open", origin: "https://evil.example", json: ["url": "\(provider.base)/x.ts"]).0, 403)
    }

    func testHlsIsRewrittenAndSegmentsComeThrough() throws {
        let session = try open("\(provider.base)/live/alice/s3cret/1.m3u8")
        XCTAssertTrue(session.path.hasSuffix("/stream.m3u8"))
        let (status, data) = call("GET", session.path)
        XCTAssertEqual(status, 200)
        let text = String(decoding: data, as: UTF8.self)
        XCTAssertFalse(text.contains("s3cret"), text)
        XCTAssertFalse(text.contains("127.0.0.1:\(provider.port)"), text)
        XCTAssertTrue(text.contains("/p/\(session.id)/r/0.bin"), text)
        XCTAssertTrue(text.contains("/p/\(session.id)/r/1.ts"), text)
        let segment = call("GET", "/p/\(session.id)/r/1.ts", origin: nil)
        XCTAssertEqual(segment.0, 200)
        XCTAssertEqual(String(decoding: segment.1, as: UTF8.self), "SEGMENT1")
        XCTAssertEqual(call("GET", "/p/\(session.id)/r/99.ts").0, 404)
        XCTAssertEqual(call("GET", "/p/notasession/stream.ts").0, 404)
    }

    func testRefusesWebPages() throws {
        let session = try open("\(provider.base)/page")
        XCTAssertEqual(call("GET", session.path).0, 502)
    }

    func testRefusesThisMacWithoutTheTestSwitch() throws {
        makeRelay(RelaySettings())
        let session = try open("\(provider.base)/live/alice/s3cret/1.m3u8")
        XCTAssertEqual(call("GET", session.path).0, 403)
    }

    func testOneConnectionAcrossAChannelChange() throws {
        let first = try open("\(provider.base)/live/alice/s3cret/A.ts")
        let streamA = client.dataTask(with: URLRequest(url: URL(string: base + first.path)!))
        streamA.resume()
        XCTAssertTrue(waitUntil { self.provider.activeStreams == 1 })

        let second = try open("\(provider.base)/live/alice/s3cret/B.ts")
        let streamB = client.dataTask(with: URLRequest(url: URL(string: base + second.path)!))
        streamB.resume()
        XCTAssertTrue(waitUntil { self.provider.time(of: "open B.ts") != nil })
        XCTAssertTrue(waitUntil { self.provider.activeStreams == 1 })
        let closedA = try XCTUnwrap(provider.time(of: "close A.ts"))
        let openedB = try XCTUnwrap(provider.time(of: "open B.ts"))
        // The helper hangs up A before it dials B; the provider may read A's hang-up a moment after B arrives.
        XCTAssertLessThan(closedA.timeIntervalSince(openedB), 0.25)
        XCTAssertEqual(call("GET", first.path).0, 404)
        streamA.cancel()
        streamB.cancel()
    }

    func testClosingThePlayerClosesTheProviderConnection() throws {
        let session = try open("\(provider.base)/live/alice/s3cret/C.ts")
        let stream = client.dataTask(with: URLRequest(url: URL(string: base + session.path)!))
        stream.resume()
        XCTAssertTrue(waitUntil { self.provider.activeStreams == 1 })
        stream.cancel()
        XCTAssertTrue(waitUntil(2) { self.provider.activeStreams == 0 })
    }

    func testDeleteClosesTheSession() throws {
        let session = try open("\(provider.base)/live/alice/s3cret/D.ts")
        let stream = client.dataTask(with: URLRequest(url: URL(string: base + session.path)!))
        stream.resume()
        XCTAssertTrue(waitUntil { self.provider.activeStreams == 1 })
        XCTAssertEqual(call("DELETE", "/p/\(session.id)").0, 204)
        XCTAssertTrue(waitUntil(2) { self.provider.activeStreams == 0 })
        stream.cancel()
    }

    func testAnIdleSessionCloses() throws {
        let session = try open("\(provider.base)/live/alice/s3cret/1.m3u8")
        XCTAssertEqual(call("GET", session.path).0, 200)
        XCTAssertTrue(waitUntil(3) { self.call("GET", "/hello").1.range(of: Data("\"playing\":false".utf8)) != nil })
        XCTAssertEqual(call("GET", session.path).0, 404)
    }
}
