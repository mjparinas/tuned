@testable import HelperCore
import SwiftASN1
import X509
import XCTest

final class GateTests: XCTestCase {
    func testOnlyTunedOriginsAreAllowed() {
        let gate = Gate()
        XCTAssertEqual(gate.origin("https://www.tunedplayer.com"), .allowed("https://www.tunedplayer.com"))
        XCTAssertEqual(gate.origin("https://tuned.mjparinas.workers.dev"), .allowed("https://tuned.mjparinas.workers.dev"))
        XCTAssertEqual(gate.origin(nil), .absent)
        XCTAssertEqual(gate.origin("https://evil.example"), .refused)
        XCTAssertEqual(gate.origin("http://www.tunedplayer.com"), .refused)
        XCTAssertEqual(gate.origin("https://www.tunedplayer.com.evil.example"), .refused)
        XCTAssertEqual(gate.origin("null"), .refused)
    }

    func testPreviewsOnlyWithTheSwitchAndOnlyTunedsWorkers() {
        let preview = "https://tuned-staging.mjparinas.workers.dev"
        XCTAssertEqual(Gate().origin(preview), .refused)
        XCTAssertEqual(Gate(allowPreviews: true).origin(preview), .allowed(preview))
        let versioned = "https://abc12345-tuned-staging.mjparinas.workers.dev"
        XCTAssertEqual(Gate(allowPreviews: true).origin(versioned), .allowed(versioned))
        XCTAssertEqual(Gate(allowPreviews: true).origin("https://evil.mjparinas.workers.dev"), .refused)
        XCTAssertEqual(Gate(allowPreviews: true).origin("https://tuned-staging.other.workers.dev"), .refused)
        XCTAssertEqual(Gate(allowPreviews: true).origin("https://tuned-staging.mjparinas.workers.dev.evil.example"), .refused)
    }

    func testHostMustNameLoopbackAndThePort() {
        let gate = Gate()
        XCTAssertTrue(gate.hostAllowed("127.0.0.1:47821", port: 47821))
        XCTAssertTrue(gate.hostAllowed("localhost:47822", port: 47822))
        XCTAssertFalse(gate.hostAllowed("127.0.0.1:47822", port: 47821))
        XCTAssertFalse(gate.hostAllowed("rebind.evil.example:47821", port: 47821))
        XCTAssertFalse(gate.hostAllowed(nil, port: 47821))
    }

    func testPeerMustBeThisMac() {
        XCTAssertTrue(Gate.peerIsLoopback("127.0.0.1"))
        XCTAssertTrue(Gate.peerIsLoopback("::1"))
        XCTAssertFalse(Gate.peerIsLoopback("192.168.1.20"))
        XCTAssertFalse(Gate.peerIsLoopback("10.0.0.1"))
    }

    func testPreflightCarriesPrivateNetworkAccess() {
        let headers = Dictionary(uniqueKeysWithValues: Gate.preflightHeaders("https://www.tunedplayer.com"))
        XCTAssertEqual(headers["Access-Control-Allow-Private-Network"], "true")
        XCTAssertEqual(headers["Access-Control-Allow-Origin"], "https://www.tunedplayer.com")
    }
}

final class TargetTests: XCTestCase {
    func testClassifiesAddresses() {
        XCTAssertEqual(Target.classify([8, 8, 8, 8]), .publicAddress)
        XCTAssertEqual(Target.classify([127, 0, 0, 1]), .loopback)
        XCTAssertEqual(Target.classify([10, 1, 2, 3]), .homeNetwork)
        XCTAssertEqual(Target.classify([192, 168, 0, 10]), .homeNetwork)
        XCTAssertEqual(Target.classify([172, 20, 0, 1]), .homeNetwork)
        XCTAssertEqual(Target.classify([172, 32, 0, 1]), .publicAddress)
        XCTAssertEqual(Target.classify([169, 254, 169, 254]), .blocked)
        XCTAssertEqual(Target.classify([224, 0, 0, 251]), .blocked)
        XCTAssertEqual(Target.classify([0, 0, 0, 0]), .blocked)
        var v6Loopback = [UInt8](repeating: 0, count: 16)
        v6Loopback[15] = 1
        XCTAssertEqual(Target.classify(v6Loopback), .loopback)
        let mapped: [UInt8] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xFF, 0xFF, 192, 168, 1, 1]
        XCTAssertEqual(Target.classify(mapped), .homeNetwork)
        XCTAssertEqual(Target.classify([0xFE, 0x80] + [UInt8](repeating: 0, count: 14)), .blocked)
        XCTAssertEqual(Target.classify([0xFD, 0x00] + [UInt8](repeating: 0, count: 14)), .homeNetwork)
        XCTAssertEqual(Target.classify([0x26, 0x06, 0x47, 0x00] + [UInt8](repeating: 1, count: 12)), .publicAddress)
    }

    func testAllowedNeedsEveryAddressToPass() {
        XCTAssertTrue(Target.allowed([.publicAddress], homeNetwork: false))
        XCTAssertFalse(Target.allowed([.publicAddress, .loopback], homeNetwork: true))
        XCTAssertFalse(Target.allowed([.homeNetwork], homeNetwork: false))
        XCTAssertTrue(Target.allowed([.homeNetwork], homeNetwork: true))
        XCTAssertFalse(Target.allowed([.blocked], homeNetwork: true, loopbackForTests: true))
        XCTAssertFalse(Target.allowed([], homeNetwork: true))
    }

    func testResolvesLiterals() {
        XCTAssertEqual(Target.resolve("127.0.0.1").map(Target.classify), [.loopback])
    }
}

final class ContentTests: XCTestCase {
    func testOnlyStreamsPass() {
        XCTAssertEqual(Content.classify(contentType: "application/vnd.apple.mpegurl", path: "/x"), .playlist)
        XCTAssertEqual(Content.classify(contentType: "video/mp2t", path: "/live/1.ts"), .media)
        XCTAssertEqual(Content.classify(contentType: "application/octet-stream", path: "/live/1.ts"), .media)
        XCTAssertEqual(Content.classify(contentType: nil, path: "/movie/1.mp4"), .media)
        XCTAssertEqual(Content.classify(contentType: "text/plain", path: "/live/1.m3u8"), .maybePlaylist)
        XCTAssertEqual(Content.classify(contentType: "text/html; charset=utf-8", path: "/live/1.m3u8"), .refused)
        XCTAssertEqual(Content.classify(contentType: "application/json", path: "/player_api.php"), .refused)
        XCTAssertEqual(Content.classify(contentType: "text/xml", path: "/xmltv.php"), .refused)
        XCTAssertEqual(Content.classify(contentType: "image/svg+xml", path: "/a"), .refused)
        XCTAssertEqual(Content.classify(contentType: "text/csv", path: "/a"), .refused)
    }

    func testPlaylistSniffing() {
        XCTAssertTrue(Content.looksLikePlaylist(Data("#EXTM3U\n".utf8)))
        XCTAssertTrue(Content.looksLikePlaylist(Data([0xEF, 0xBB, 0xBF] + Array("\n#EXTM3U".utf8))))
        XCTAssertFalse(Content.looksLikePlaylist(Data("<html>".utf8)))
    }
}

final class StreamLinkTests: XCTestCase {
    func testKodiHeadersAreKeptAndOthersDropped() throws {
        let link = try XCTUnwrap(
            StreamLink.parse("http://p.example/live/u/p/1.ts|User-Agent=VLC%2F3.0&Referer=http://p.example/&Cookie=x&Origin=http://p.example")
        )
        XCTAssertEqual(link.url.absoluteString, "http://p.example/live/u/p/1.ts")
        XCTAssertEqual(link.headers, ["User-Agent": "VLC/3.0", "Referer": "http://p.example/"])
    }

    func testReferrerAliasIsAccepted() throws {
        let fromKodi = try XCTUnwrap(StreamLink.parse("http://p.example/live/1.ts|referrer=https%3A%2F%2Fsite.example%2F"))
        XCTAssertEqual(fromKodi.headers, ["Referer": "https://site.example/"])
        let fromExtra = try XCTUnwrap(StreamLink.parse("https://p.example/1.m3u8", extra: ["referrer": "https://site.example/"]))
        XCTAssertEqual(fromExtra.headers, ["Referer": "https://site.example/"])
    }

    func testPageHeadersAreFilteredToo() throws {
        let link = try XCTUnwrap(StreamLink.parse("https://p.example/1.m3u8", extra: ["user-agent": "Box", "Host": "evil", "Referer": "a\r\nX: y"]))
        XCTAssertEqual(link.headers, ["User-Agent": "Box"])
    }

    func testOnlyWebAddresses() {
        XCTAssertNil(StreamLink.parse("file:///etc/passwd"))
        XCTAssertNil(StreamLink.parse("rtmp://p.example/live"))
        XCTAssertNil(StreamLink.parse("not a link"))
    }

    func testRedactKeepsOnlyTheHost() throws {
        let url = try XCTUnwrap(URL(string: "http://p.example:8080/live/alice/s3cret/1.ts?token=abc"))
        let line = Redact.describe(url)
        XCTAssertEqual(line, "http://p.example:8080/…")
        XCTAssertFalse(line.contains("alice"))
        XCTAssertFalse(line.contains("s3cret"))
        XCTAssertFalse(line.contains("abc"))
    }
}

final class PlaylistTests: XCTestCase {
    func testEveryAddressPointsBackAtTheHelper() throws {
        let base = try XCTUnwrap(URL(string: "http://p.example/live/alice/s3cret/1.m3u8"))
        let text = """
        #EXTM3U
        #EXT-X-KEY:METHOD=AES-128,URI="key.bin",IV=0x1
        #EXT-X-MAP:URI="init.mp4"
        #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="audio/en.m3u8"
        #EXT-X-STREAM-INF:BANDWIDTH=1
        hd/index.m3u8
        #EXTINF:2.0,
        seg1.ts
        https://cdn.example/abs/seg2.ts?sig=1
        """
        var seen: [URL] = []
        let out = Playlist.rewrite(text, base: base) { url in
            seen.append(url)
            return "/p/x/r/\(seen.count - 1).\(Playlist.pathExtension(of: url))"
        }
        XCTAssertFalse(out.contains("s3cret"))
        XCTAssertFalse(out.contains("cdn.example"))
        XCTAssertTrue(out.contains(#"URI="/p/x/r/0.bin""#))
        XCTAssertTrue(out.contains(#"URI="/p/x/r/1.mp4""#))
        XCTAssertTrue(out.contains(#"URI="/p/x/r/2.m3u8""#))
        XCTAssertTrue(out.contains("IV=0x1"))
        XCTAssertEqual(seen.map(\.absoluteString), [
            "http://p.example/live/alice/s3cret/key.bin",
            "http://p.example/live/alice/s3cret/init.mp4",
            "http://p.example/live/alice/s3cret/audio/en.m3u8",
            "http://p.example/live/alice/s3cret/hd/index.m3u8",
            "http://p.example/live/alice/s3cret/seg1.ts",
            "https://cdn.example/abs/seg2.ts?sig=1",
        ])
    }

    func testDataKeysStayAsTheyAre() throws {
        let base = try XCTUnwrap(URL(string: "http://p.example/a.m3u8"))
        let out = Playlist.rewrite("#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"data:text/plain;base64,AAAA\"\n", base: base) { _ in "/x" }
        XCTAssertTrue(out.contains("data:text/plain;base64,AAAA"))
    }
}

final class CertificateTests: XCTestCase {
    func testLeafForThisMacOnly() throws {
        let (der, _) = try LocalCertificate.make()
        let certificate = try Certificate(derEncoded: der)
        let constraints = try XCTUnwrap(certificate.extensions.basicConstraints)
        XCTAssertEqual(constraints, .notCertificateAuthority)
        let names = try XCTUnwrap(certificate.extensions.subjectAlternativeNames)
        XCTAssertTrue(names.contains(.ipAddress(ASN1OctetString(contentBytes: [127, 0, 0, 1]))))
        XCTAssertTrue(names.contains(.dnsName("localhost")))
        XCTAssertEqual(names.count, 2)
        XCTAssertLessThan(certificate.notValidAfter.timeIntervalSince(certificate.notValidBefore), 825 * 86400)
    }
}
