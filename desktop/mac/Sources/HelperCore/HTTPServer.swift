import Foundation
import Network
import Security

public struct HTTPRequest {
    public var method: String
    /// The path and query, as sent.
    public var target: String
    /// Header names lowercased.
    public var headers: [String: String]
    public var body: Data

    public var path: String { String(target.split(separator: "?", maxSplits: 1).first ?? "") }

    static let headLimit = 16 * 1024
    static let bodyLimit = 16 * 1024

    /// Parses a request head and returns it with how many bytes of body follow, or nil when it's malformed.
    static func parseHead(_ data: Data) -> (HTTPRequest, Int)? {
        guard let text = String(data: data, encoding: .utf8) else { return nil }
        var lines = text.components(separatedBy: "\r\n")
        guard !lines.isEmpty else { return nil }
        let parts = lines.removeFirst().split(separator: " ")
        guard parts.count == 3, parts[2].hasPrefix("HTTP/1.") else { return nil }
        var headers: [String: String] = [:]
        for line in lines where !line.isEmpty {
            guard let colon = line.firstIndex(of: ":") else { return nil }
            let name = line[..<colon].trimmingCharacters(in: .whitespaces).lowercased()
            headers[name] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
        }
        let length = Int(headers["content-length"] ?? "0") ?? -1
        guard length >= 0, length <= bodyLimit else { return nil }
        return (HTTPRequest(method: String(parts[0]), target: String(parts[1]), headers: headers, body: Data()), length)
    }
}

/// One answer on one connection. Every answer closes its connection when it ends (`Connection: close`), which keeps
/// the server small; on loopback the extra handshakes cost nothing that matters.
public final class Responder {
    private let connection: NWConnection
    private var closed = false
    private var headSent = false
    /// Called once, on the server's queue, when the browser hangs up or the answer ends.
    public var onClose: (() -> Void)?

    init(connection: NWConnection) {
        self.connection = connection
    }

    public var isClosed: Bool { closed }

    static let reasons = [200: "OK", 204: "No Content", 206: "Partial Content", 400: "Bad Request", 403: "Forbidden",
                          404: "Not Found", 405: "Method Not Allowed", 409: "Conflict", 413: "Payload Too Large",
                          416: "Range Not Satisfiable", 502: "Bad Gateway", 504: "Gateway Timeout"]

    public func start(status: Int, headers: [(String, String)]) {
        guard !closed, !headSent else { return }
        headSent = true
        var head = "HTTP/1.1 \(status) \(Responder.reasons[status] ?? "Status")\r\n"
        for (name, value) in headers + [("Connection", "close"), ("Cache-Control", "no-store")] {
            head += "\(name): \(value)\r\n"
        }
        head += "\r\n"
        connection.send(content: Data(head.utf8), completion: .contentProcessed { _ in })
    }

    /// Writes part of the body; `done` says whether the browser took it.
    public func write(_ data: Data, done: @escaping (Bool) -> Void) {
        guard !closed else { return done(false) }
        connection.send(content: data, completion: .contentProcessed { error in done(error == nil) })
    }

    public func finish() {
        guard !closed else { return }
        // Held strongly until the send completes, so a one-off error answer still closes its connection.
        connection.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in
            self.close()
        })
    }

    /// A whole answer at once.
    public func send(status: Int, headers: [(String, String)] = [], body: Data = Data()) {
        start(status: status, headers: headers + [("Content-Length", String(body.count))])
        if !body.isEmpty { write(body) { _ in } }
        finish()
    }

    public func json(status: Int = 200, headers: [(String, String)] = [], _ object: [String: Any]) {
        let body = (try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])) ?? Data("{}".utf8)
        send(status: status, headers: headers + [("Content-Type", "application/json")], body: body)
    }

    func close() {
        guard !closed else { return }
        closed = true
        connection.cancel()
        let callback = onClose
        onClose = nil
        callback?()
    }
}

/// A tiny HTTP/1.1 server bound to 127.0.0.1 only, with TLS when given an identity. Connections from anywhere but
/// this Mac are dropped before a byte is read.
public final class HTTPServer {
    public typealias Handler = (HTTPRequest, Responder) -> Void

    public let queue: DispatchQueue
    private let requestedPort: UInt16
    private let identity: SecIdentity?
    private let handler: Handler
    private var listener: NWListener?

    public private(set) var port: UInt16 = 0

    public init(port: UInt16, identity: SecIdentity? = nil, queue: DispatchQueue, handler: @escaping Handler) {
        requestedPort = port
        self.identity = identity
        self.queue = queue
        self.handler = handler
    }

    /// Starts listening; `ready` gets true once bound, or false when the port is taken.
    public func start(ready: @escaping (Bool) -> Void) {
        let parameters: NWParameters
        if let identity, let secIdentity = sec_identity_create(identity) {
            let tls = NWProtocolTLS.Options()
            sec_protocol_options_set_local_identity(tls.securityProtocolOptions, secIdentity)
            sec_protocol_options_set_min_tls_protocol_version(tls.securityProtocolOptions, .TLSv12)
            parameters = NWParameters(tls: tls, tcp: NWProtocolTCP.Options())
        } else {
            parameters = NWParameters(tls: nil, tcp: NWProtocolTCP.Options())
        }
        let port = NWEndpoint.Port(rawValue: requestedPort) ?? .any
        parameters.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: port)
        parameters.allowLocalEndpointReuse = true
        let listener: NWListener
        do {
            listener = try NWListener(using: parameters)
        } catch {
            return ready(false)
        }
        self.listener = listener
        var reported = false
        listener.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                self?.port = listener.port?.rawValue ?? 0
                if !reported { reported = true; ready(true) }
            case .failed, .cancelled:
                if !reported { reported = true; ready(false) }
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
        listener.start(queue: queue)
    }

    public func stop() {
        listener?.cancel()
        listener = nil
    }

    private func accept(_ connection: NWConnection) {
        guard case let .hostPort(host, _) = connection.endpoint, Gate.peerIsLoopback("\(host)") else {
            connection.cancel()
            return
        }
        connection.start(queue: queue)
        readHead(connection, buffer: Data())
    }

    private func readHead(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, isComplete, error in
            guard let self else { return }
            var buffer = buffer
            if let data { buffer.append(data) }
            if let end = buffer.range(of: Data("\r\n\r\n".utf8)) {
                guard let (request, length) = HTTPRequest.parseHead(buffer.subdata(in: buffer.startIndex ..< end.lowerBound)) else {
                    return Responder(connection: connection).send(status: 400)
                }
                let rest = buffer.subdata(in: end.upperBound ..< buffer.endIndex)
                self.readBody(connection, request: request, length: length, buffer: rest)
            } else if buffer.count > HTTPRequest.headLimit {
                Responder(connection: connection).send(status: 413)
            } else if isComplete || error != nil {
                connection.cancel()
            } else {
                self.readHead(connection, buffer: buffer)
            }
        }
    }

    private func readBody(_ connection: NWConnection, request: HTTPRequest, length: Int, buffer: Data) {
        if buffer.count >= length {
            var request = request
            request.body = buffer.prefix(length)
            let responder = Responder(connection: connection)
            watchForHangUp(connection, responder: responder)
            handler(request, responder)
            return
        }
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, isComplete, error in
            guard let self else { return }
            var buffer = buffer
            if let data { buffer.append(data) }
            if buffer.count < length, isComplete || error != nil { return connection.cancel() }
            self.readBody(connection, request: request, length: length, buffer: buffer)
        }
    }

    /// Notices the browser closing its side, so the provider connection behind it closes at once.
    private func watchForHangUp(_ connection: NWConnection, responder: Responder) {
        connection.stateUpdateHandler = { state in
            switch state {
            case .failed, .cancelled: responder.close()
            default: break
            }
        }
        func next() {
            connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { _, _, isComplete, error in
                if isComplete || error != nil { responder.close() } else if !responder.isClosed { next() }
            }
        }
        next()
    }
}
