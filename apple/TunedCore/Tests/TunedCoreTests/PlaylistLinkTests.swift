import Testing
@testable import TunedCore

@Suite("PlaylistLink")
struct PlaylistLinkTests {
    @Test("an xtream get link becomes a login")
    func xtreamGet() {
        #expect(
            PlaylistLink.parse("http://tv.example.com:8080/get.php?username=me&password=p%26w&type=m3u_plus&output=ts")
                == .xtream(server: "http://tv.example.com:8080", username: "me", password: "p&w")
        )
    }

    @Test("player api and a path prefix are understood")
    func playerApi() {
        #expect(
            PlaylistLink.parse(" https://example.com/iptv/player_api.php?password=b&username=a ")
                == .xtream(server: "https://example.com/iptv", username: "a", password: "b")
        )
    }

    @Test("a get link without a password stays a plain link")
    func getWithoutPassword() {
        #expect(PlaylistLink.parse("http://h.com/get.php?username=me") == .m3u(url: "http://h.com/get.php?username=me"))
    }

    @Test("other links are plain m3u, with http added when missing")
    func plainM3u() {
        let link = "https://iptv-org.github.io/iptv/index.m3u"
        #expect(PlaylistLink.parse(link) == .m3u(url: link))
        #expect(PlaylistLink.parse("example.com/list.m3u8") == .m3u(url: "http://example.com/list.m3u8"))
    }

    @Test("text that is not a link is refused")
    func refused() {
        #expect(PlaylistLink.parse("") == nil)
        #expect(PlaylistLink.parse("my playlist") == nil)
        #expect(PlaylistLink.parse("ftp://example.com/a.m3u") == nil)
        #expect(PlaylistLink.parse("notalink") == nil)
    }

    @Test("reads the guide named in the playlist header")
    func headerGuide() {
        let several = #"#EXTM3U x-tvg-url="https://epg.example.com/a.xml.gz,https://b.xml""#
        #expect(PlaylistLink.headerGuide(several) == "https://epg.example.com/a.xml.gz")
        let single = #"#EXTM3U url-tvg='http://g.example.com/guide.xml' refresh="3600""#
        #expect(PlaylistLink.headerGuide(single) == "http://g.example.com/guide.xml")
        #expect(PlaylistLink.headerGuide("#EXTM3U") == nil)
        #expect(PlaylistLink.headerGuide(#"#EXTINF:-1 tvg-url="http://x.com/g.xml",Channel"#) == nil)
    }
}
