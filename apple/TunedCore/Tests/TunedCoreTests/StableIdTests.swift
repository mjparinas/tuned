import Testing
@testable import TunedCore

@Suite("StableId")
struct StableIdTests {
    @Test("show ids match Android's FNV-1a values")
    func showIdsMatchAndroid() {
        #expect(StableId.show("breaking bad") == -8280274774364748610)
        #expect(StableId.show(Episodes.showKey("Breaking Bad")) == StableId.show(Episodes.showKey("breaking  bad")))
        #expect(StableId.show("breaking bad") != StableId.show("better call saul"))
        #expect(StableId.fnv64("breaking bad") != StableId.show("breaking bad"))
    }

    @Test("stream ids ignore the login in the url")
    func streamIdsIgnoreLogin() {
        let a = entry("http://h/live/u1/p1/101.ts")
        let b = entry("http://h/live/u2/p2/101.ts")
        #expect(StableId.of(a) == StableId.of(b))
        #expect(StableId.of(a) != StableId.of(entry("http://h/live/u1/p1/102.ts")))
    }

    @Test("headers on the link do not change the id")
    func headersIgnored() {
        let film = PlaylistEntry(
            name: "Example Film",
            url: "https://cdn.example/film.mp4|User-Agent=Foo",
            kind: .movie,
            group: "Movies",
            tvgId: nil,
            logo: nil,
            adult: false,
            order: 0,
            attributes: [:],
            header: [:]
        )
        let plain = PlaylistEntry(
            name: film.name,
            url: "https://cdn.example/film.mp4",
            kind: film.kind,
            group: film.group,
            tvgId: nil,
            logo: nil,
            adult: false,
            order: 0,
            attributes: [:],
            header: [:]
        )
        #expect(StableId.of(film) == StableId.of(plain))
    }

    private func entry(_ url: String) -> PlaylistEntry {
        PlaylistEntry(
            name: "CNN",
            url: url,
            kind: .live,
            group: "News",
            tvgId: nil,
            logo: nil,
            adult: false,
            order: 0,
            attributes: [:],
            header: [:]
        )
    }
}
