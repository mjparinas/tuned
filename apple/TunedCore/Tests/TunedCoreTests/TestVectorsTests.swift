import Foundation
import Testing
@testable import TunedCore

/// Shared language-agnostic test vectors in `core/test-vectors/`, run by both Kotlin `:core` and Swift
/// `apple/TunedCore` so cross-platform rules stay bit-for-bit identical.
@Suite("Shared Test Vectors")
struct TestVectorsTests {
    private static let vectorsDir: URL = {
        // apple/TunedCore/Tests/TunedCoreTests/TestVectorsTests.swift -> repo root -> core/test-vectors
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("core")
            .appendingPathComponent("test-vectors")
    }()

    private func load<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
        let data = try Data(contentsOf: Self.vectorsDir.appendingPathComponent(name))
        return try JSONDecoder().decode(T.self, from: data)
    }

    @Test("Classifier vectors")
    func classifierVectors() throws {
        struct KindCase: Decodable { let url, group, expected: String }
        struct AdultCase: Decodable { let group, name: String; let expected: Bool }
        struct Vectors: Decodable { let kind: [KindCase]; let isAdult: [AdultCase] }

        let v = try load("classifier.json", as: Vectors.self)
        for c in v.kind {
            #expect(Classifier.kind(url: c.url, group: c.group).rawValue == c.expected, "\(c.url) / \(c.group)")
        }
        for c in v.isAdult {
            #expect(Classifier.isAdult(group: c.group, name: c.name) == c.expected, "\(c.group) / \(c.name)")
        }
    }

    @Test("Episodes vectors")
    func episodesVectors() throws {
        struct ParseCase: Decodable { let title, group, showName: String; let season, episode: Int }
        struct TitleCase: Decodable { let input: String; let expected: String? }
        struct KeyCase: Decodable { let input, expected: String }
        struct Vectors: Decodable { let parse: [ParseCase]; let title: [TitleCase]; let showKey: [KeyCase] }

        let v = try load("episodes.json", as: Vectors.self)
        for c in v.parse {
            let expected = EpisodeInfo(showName: c.showName, season: c.season, episode: c.episode)
            #expect(Episodes.parse(title: c.title, group: c.group) == expected, "\(c.title)")
        }
        for c in v.title {
            #expect(Episodes.title(c.input) == c.expected, "\(c.input)")
        }
        for c in v.showKey {
            #expect(Episodes.showKey(c.input) == c.expected, "\(c.input)")
        }
    }

    @Test("M3uLines vectors")
    func m3uLinesVectors() throws {
        struct EntryCase: Decodable {
            let name, url, kind, group: String
            let tvgId, logo: String?
            let adult: Bool
            let order: Int
        }
        struct PlaylistCase: Decodable { let name, m3u: String; let entries: [EntryCase] }
        struct Vectors: Decodable { let playlists: [PlaylistCase] }

        let v = try load("m3u_lines.json", as: Vectors.self)
        for p in v.playlists {
            let parsed = M3uParser.parse(p.m3u)
            #expect(parsed.count == p.entries.count, "\(p.name)")
            for (i, exp) in p.entries.enumerated() {
                let act = parsed[i]
                #expect(act.name == exp.name, "\(p.name)[\(i)].name")
                #expect(act.url == exp.url, "\(p.name)[\(i)].url")
                #expect(act.kind.rawValue == exp.kind, "\(p.name)[\(i)].kind")
                #expect(act.group == exp.group, "\(p.name)[\(i)].group")
                #expect(act.tvgId == exp.tvgId, "\(p.name)[\(i)].tvgId")
                #expect(act.logo == exp.logo, "\(p.name)[\(i)].logo")
                #expect(act.adult == exp.adult, "\(p.name)[\(i)].adult")
                #expect(act.order == exp.order, "\(p.name)[\(i)].order")
            }
        }
    }

    @Test("PlaylistLink vectors")
    func playlistLinkVectors() throws {
        struct ParseCase: Decodable {
            let input, kind: String
            let server, username, password, url: String?
        }
        struct GuideCase: Decodable { let line: String; let expected: String? }
        struct Vectors: Decodable { let parse: [ParseCase]; let headerGuide: [GuideCase] }

        let v = try load("playlist_link.json", as: Vectors.self)
        for c in v.parse {
            let expected: PlaylistLink?
            switch c.kind {
            case "xtream":
                expected = .xtream(server: c.server ?? "", username: c.username ?? "", password: c.password ?? "")
            case "m3u":
                expected = .m3u(url: c.url ?? "")
            case "null":
                expected = nil
            default:
                Issue.record("Unknown PlaylistLink kind: \(c.kind)")
                continue
            }
            #expect(PlaylistLink.parse(c.input) == expected, "\(c.input)")
        }
        for c in v.headerGuide {
            #expect(PlaylistLink.headerGuide(c.line) == c.expected, "\(c.line)")
        }
    }

    @Test("Search vectors")
    func searchVectors() throws {
        struct StrCase: Decodable { let input, expected: String }
        struct BoolCase: Decodable { let input: String; let expected: Bool }
        struct MatchCase: Decodable { let query, name: String; let expected: Bool }
        struct Vectors: Decodable {
            let normalize: [StrCase]
            let ready: [BoolCase]
            let indexText: [StrCase]
            let matches: [MatchCase]
        }

        let v = try load("search.json", as: Vectors.self)
        for c in v.normalize {
            #expect(Search.normalize(c.input) == c.expected, "\(c.input)")
        }
        for c in v.ready {
            #expect(Search.ready(c.input) == c.expected, "\(c.input)")
        }
        for c in v.indexText {
            #expect(Search.indexText(c.input) == c.expected, "\(c.input)")
        }
        for c in v.matches {
            #expect(Search.matches(c.query, c.name) == c.expected, "\(c.query) / \(c.name)")
        }
    }

    @Test("StableId vectors")
    func stableIdVectors() throws {
        struct FnvCase: Decodable { let input, expected: String }
        struct ShowCase: Decodable { let showKey, expected: String }
        struct OfCase: Decodable { let name, url, kind, expected: String }
        struct Vectors: Decodable { let fnv64: [FnvCase]; let show: [ShowCase]; let of: [OfCase] }

        let v = try load("stable_id.json", as: Vectors.self)
        for c in v.fnv64 {
            #expect(StableId.fnv64(c.input) == Int64(c.expected), "\(c.input)")
        }
        for c in v.show {
            #expect(StableId.show(c.showKey) == Int64(c.expected), "\(c.showKey)")
        }
        for c in v.of {
            let kind = try #require(ContentKind(rawValue: c.kind))
            let entry = PlaylistEntry(
                name: c.name,
                url: c.url,
                kind: kind,
                group: "Group",
                tvgId: nil,
                logo: nil,
                adult: false,
                order: 0,
                attributes: [:],
                header: [:]
            )
            #expect(StableId.of(entry) == Int64(c.expected), "\(c.url)")
        }
    }

    @Test("StreamLink vectors")
    func streamLinkVectors() throws {
        struct HeaderCase: Decodable { let name, value: String }
        struct SplitCase: Decodable { let input, url: String; let headers: [HeaderCase] }
        struct JoinCase: Decodable { let url: String; let headers: [HeaderCase]; let expected: String }
        struct VlcCase: Decodable { let line: String; let name, value: String? }
        struct Vectors: Decodable { let split: [SplitCase]; let join: [JoinCase]; let vlcOption: [VlcCase] }

        let v = try load("stream_link.json", as: Vectors.self)
        for c in v.split {
            let parts = StreamLink.split(c.input)
            #expect(parts.url == c.url, "\(c.input)")
            #expect(StreamLink.address(c.input) == c.url, "\(c.input)")
            #expect(parts.headers.list.map(\.name) == c.headers.map(\.name), "\(c.input)")
            #expect(parts.headers.list.map(\.value) == c.headers.map(\.value), "\(c.input)")
        }
        for c in v.join {
            var headers = StreamLink.Headers()
            for h in c.headers { headers[h.name] = h.value }
            #expect(StreamLink.join(c.url, headers) == c.expected, "\(c.url)")
        }
        for c in v.vlcOption {
            let actual = StreamLink.vlcOption(c.line)
            #expect(actual?.name == c.name, "\(c.line)")
            #expect(actual?.value == c.value, "\(c.line)")
        }
    }

    @Test("XtreamUrls vectors")
    func xtreamUrlsVectors() throws {
        struct NormCase: Decodable { let input, expected: String }
        struct UrlCase: Decodable { let server, username, password, playlist, guide, account, liveStreams: String }
        struct RedactCase: Decodable { let text, username, password, expected: String }
        struct Vectors: Decodable { let normalizeServer: [NormCase]; let urls: [UrlCase]; let redact: [RedactCase] }

        let v = try load("xtream_urls.json", as: Vectors.self)
        for c in v.normalizeServer {
            #expect(XtreamUrls.normalizeServer(c.input) == c.expected, "\(c.input)")
        }
        for c in v.urls {
            #expect(XtreamUrls.playlist(server: c.server, username: c.username, password: c.password) == c.playlist)
            #expect(XtreamUrls.guide(server: c.server, username: c.username, password: c.password) == c.guide)
            #expect(XtreamUrls.account(server: c.server, username: c.username, password: c.password) == c.account)
            #expect(XtreamUrls.liveStreams(server: c.server, username: c.username, password: c.password) == c.liveStreams)
        }
        for c in v.redact {
            #expect(XtreamUrls.redact(c.text, username: c.username, password: c.password) == c.expected)
        }
    }
}
