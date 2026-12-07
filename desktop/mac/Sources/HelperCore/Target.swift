import Darwin
import Foundation

/// Which provider addresses the helper may fetch. It is not an open proxy: never this Mac, never link-local or
/// multicast, and the home network only when the person turns that on. Checked before the first request and at each
/// redirect, as the website's logo relay does (devices/lib/logo-relay.mjs).
public enum Target {
    public enum Kind: Equatable {
        case publicAddress
        case homeNetwork
        case loopback
        case blocked
    }

    public static func classify(_ bytes: [UInt8]) -> Kind {
        if bytes.count == 4 { return classifyV4(bytes) }
        guard bytes.count == 16 else { return .blocked }
        if bytes[0 ..< 10].allSatisfy({ $0 == 0 }), bytes[10] == 0xFF, bytes[11] == 0xFF {
            return classifyV4(Array(bytes[12 ..< 16]))
        }
        if bytes[0 ..< 15].allSatisfy({ $0 == 0 }) { return bytes[15] == 1 ? .loopback : .blocked }
        if bytes[0] == 0xFF { return .blocked } // multicast
        if bytes[0] == 0xFE, bytes[1] & 0xC0 == 0x80 { return .blocked } // link-local
        if bytes[0] & 0xFE == 0xFC { return .homeNetwork } // unique local
        return .publicAddress
    }

    static func classifyV4(_ b: [UInt8]) -> Kind {
        switch (b[0], b[1]) {
        case (127, _): return .loopback
        case (0, _), (169, 254), (224 ... 255, _): return .blocked
        case (10, _), (192, 168), (172, 16 ... 31), (100, 64 ... 127): return .homeNetwork
        default: return .publicAddress
        }
    }

    /// Whether every address the name resolves to may be fetched.
    public static func allowed(_ kinds: [Kind], homeNetwork: Bool, loopbackForTests: Bool = false) -> Bool {
        guard !kinds.isEmpty else { return false }
        return kinds.allSatisfy { kind in
            switch kind {
            case .publicAddress: return true
            case .homeNetwork: return homeNetwork
            case .loopback: return loopbackForTests
            case .blocked: return false
            }
        }
    }

    /// The addresses a host name resolves to, as raw bytes. Blocking; call it off the relay's queue.
    public static func resolve(_ host: String) -> [[UInt8]] {
        let bare = host.hasPrefix("[") && host.hasSuffix("]") ? String(host.dropFirst().dropLast()) : host
        var hints = addrinfo(
            ai_flags: AI_ADDRCONFIG, ai_family: AF_UNSPEC, ai_socktype: SOCK_STREAM,
            ai_protocol: 0, ai_addrlen: 0, ai_canonname: nil, ai_addr: nil, ai_next: nil
        )
        var list: UnsafeMutablePointer<addrinfo>?
        guard getaddrinfo(bare, nil, &hints, &list) == 0, let first = list else { return [] }
        defer { freeaddrinfo(list) }
        var out: [[UInt8]] = []
        var node: UnsafeMutablePointer<addrinfo>? = first
        while let entry = node {
            if let addr = entry.pointee.ai_addr {
                if entry.pointee.ai_family == AF_INET {
                    addr.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { sin in
                        var a = sin.pointee.sin_addr
                        out.append(withUnsafeBytes(of: &a) { Array($0) })
                    }
                } else if entry.pointee.ai_family == AF_INET6 {
                    addr.withMemoryRebound(to: sockaddr_in6.self, capacity: 1) { sin6 in
                        var a = sin6.pointee.sin6_addr
                        out.append(withUnsafeBytes(of: &a) { Array($0) })
                    }
                }
            }
            node = entry.pointee.ai_next
        }
        return out
    }
}
