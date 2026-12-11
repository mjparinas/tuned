import Testing
@testable import TunedCore

@Suite("StreamLink")
struct StreamLinkTests {
    @Test("kodi style headers come off the link")
    func kodiHeaders() {
        let parts = StreamLink.split("https://cdn.example/a.m3u8|User-Agent=Mozilla%2F5.0&Referer=https%3A%2F%2Fsite.example%2F")
        #expect(parts.url == "https://cdn.example/a.m3u8")
        #expect(parts.headers[StreamLink.userAgent] == "Mozilla/5.0")
        #expect(parts.headers[StreamLink.referer] == "https://site.example/")
    }

    @Test("plain links and unknown headers are left alone")
    func plainAndUnknown() {
        let plain = StreamLink.split("http://host/u/p/1.ts")
        #expect(plain.url == "http://host/u/p/1.ts")
        #expect(plain.headers.isEmpty)
        #expect(StreamLink.split("https://cdn.example/a.m3u8|X-Forwarded-For=1.2.3.4").headers.isEmpty)
        #expect(StreamLink.address("https://cdn.example/a.m3u8|referrer=https://site.example/") == "https://cdn.example/a.m3u8")
    }

    @Test("join and split round trip")
    func roundTrip() {
        var headers = StreamLink.Headers()
        headers[StreamLink.userAgent] = "VLC/3.0 (Linux; x86)"
        headers[StreamLink.referer] = "https://site.example/?a=1&b=2"
        let link = StreamLink.join("https://cdn.example/a.m3u8", headers)
        let parts = StreamLink.split(link)
        #expect(parts.url == "https://cdn.example/a.m3u8")
        #expect(parts.headers[StreamLink.userAgent] == "VLC/3.0 (Linux; x86)")
        #expect(parts.headers[StreamLink.referer] == "https://site.example/?a=1&b=2")
        #expect(StreamLink.join("https://cdn.example/a.m3u8", StreamLink.Headers()) == "https://cdn.example/a.m3u8")
    }

    @Test("vlc options name headers")
    func vlcOptions() {
        #expect(StreamLink.vlcOption("#EXTVLCOPT:http-user-agent=Mozilla/5.0")?.name == StreamLink.userAgent)
        #expect(StreamLink.vlcOption("#EXTVLCOPT:http-user-agent=Mozilla/5.0")?.value == "Mozilla/5.0")
        #expect(StreamLink.vlcOption("#EXTVLCOPT:http-referrer=https://site.example/")?.name == StreamLink.referer)
        #expect(StreamLink.vlcOption("#EXTVLCOPT:network-caching=1000") == nil)
    }

    @Test("the playlist keeps headers with the link")
    func playlistKeepsHeaders() {
        let list = M3uParser.parse(
            """
            #EXTM3U
            #EXTINF:-1 group-title="News",Example News
            #EXTVLCOPT:http-user-agent=Mozilla/5.0
            #EXTVLCOPT:http-referrer=https://site.example/
            https://cdn.example/news/index.m3u8
            #EXTINF:-1 group-title="Movies",Example Film
            https://cdn.example/film.mp4|User-Agent=Foo
            #EXTINF:-1 group-title="News",No Headers
            https://cdn.example/plain.m3u8
            """
        )
        #expect(list.count == 3)
        let news = StreamLink.split(list[0].url)
        #expect(news.url == "https://cdn.example/news/index.m3u8")
        #expect(news.headers[StreamLink.userAgent] == "Mozilla/5.0")
        #expect(news.headers[StreamLink.referer] == "https://site.example/")
        #expect(list[1].kind == .movie)
        #expect(StreamLink.split(list[1].url).headers[StreamLink.userAgent] == "Foo")
        #expect(list[2].url == "https://cdn.example/plain.m3u8")
    }
}
