import Testing
@testable import TunedCore

@Suite("M3uParser")
struct M3uParserTests {
    @Test("reads Xtream m3u_plus entries into the right sections")
    func xtreamSections() {
        let list = M3uParser.parse(
            """
            #EXTM3U
            #EXTINF:-1 tvg-id="cnn.us" tvg-name="US: CNN HD" tvg-logo="http://x/cnn.png" group-title="US| NEWS",US: CNN HD
            http://host:8080/live/user/pass/101.ts
            #EXTINF:-1 tvg-id="" tvg-name="Dune: Part Two (2024)" group-title="EN - MOVIES 2024",Dune: Part Two (2024)
            http://host:8080/movie/user/pass/202.mkv
            #EXTINF:-1 tvg-name="The Bear S02 E03" group-title="EN - SERIES",The Bear S02 E03
            http://host:8080/series/user/pass/303.mp4
            """
        )
        #expect(list.count == 3)
        #expect(list[0].kind == .live)
        #expect(list[0].tvgId == "cnn.us")
        #expect(list[0].logo == "http://x/cnn.png")
        #expect(list[1].kind == .movie)
        #expect(list[1].name == "Dune: Part Two (2024)")
        #expect(list[1].tvgId == nil)
        #expect(list[2].kind == .series)
        #expect(Episodes.parse(title: list[2].name, group: list[2].group) == EpisodeInfo(showName: "The Bear", season: 2, episode: 3))
        #expect(list.map(\.order) == [0, 1, 2])
    }

    @Test("titles and attribute values may hold commas and the title may be missing")
    func commasAndMissingTitle() {
        let info = M3uLines.parseExtInf(#"#EXTINF:-1 tvg-name="Love, Actually" group-title="Movies, Romance",Love, Actually"#)
        #expect(info.title == "Love, Actually")
        #expect(info.attributes["group-title"] == "Movies, Romance")
        let noTitle = M3uLines.parseExtInf(#"#EXTINF:-1 tvg-name="Only Name" group-title="X""#)
        #expect(noTitle.title == "Only Name")
    }

    @Test("unquoted attributes, EXTGRP and plain urls without EXTINF still parse")
    func extgrpAndPlain() {
        let list = M3uParser.parse(
            """
            #EXTM3U
            #EXTINF:0 tvg-id=abc,Channel A
            #EXTGRP:Sports
            http://a/1.m3u8
            http://a/raw-stream.ts
            """
        )
        #expect(list.count == 2)
        #expect(list[0].tvgId == "abc")
        #expect(list[0].group == "Sports")
        #expect(list[1].name == "raw-stream.ts")
        #expect(list[1].group == "Uncategorized")
    }

    @Test("junk lines never stop the parse")
    func junk() {
        let list = M3uParser.parse("garbage\n#EXTINF:-1 tvg-id=\"unclosed,Bad\nhttp://a/1.ts\n#EXTINF\nhttp://a/2.ts\n")
        #expect(list.map(\.url) == ["http://a/1.ts", "http://a/2.ts"])
    }

    @Test("an html error page instead of a playlist has no streams")
    func htmlErrorPage() {
        let page = "<!DOCTYPE html>\n<html><head><title>403 Forbidden</title></head>\n<body>Access denied</body></html>\n"
        #expect(M3uParser.parse(page).isEmpty)
    }

    @Test("categories decide the section when the url does not")
    func categories() {
        #expect(Classifier.kind(url: "http://a/1.ts", group: "VOD | Action") == .movie)
        #expect(Classifier.kind(url: "http://a/1.ts", group: "TV Shows") == .series)
        #expect(Classifier.kind(url: "http://a/1.ts", group: "Sports") == .live)
        #expect(Classifier.kind(url: "http://a/film.mp4", group: "Misc") == .movie)
        #expect(Classifier.isAdult(group: "XXX | Adults", name: "x"))
    }
}
