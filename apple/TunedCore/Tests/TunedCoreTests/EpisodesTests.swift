import Testing
@testable import TunedCore

@Suite("Episodes")
struct EpisodesTests {
    @Test("reads show, season and episode from common title forms")
    func commonForms() {
        #expect(Episodes.parse(title: "The Bear S02 E03", group: "g") == EpisodeInfo(showName: "The Bear", season: 2, episode: 3))
        #expect(Episodes.parse(title: "Severance S01E10 - The We We Are", group: "g") == EpisodeInfo(showName: "Severance", season: 1, episode: 10))
        #expect(Episodes.parse(title: "Dark.S03.E08", group: "g") == EpisodeInfo(showName: "Dark", season: 3, episode: 8))
        #expect(Episodes.parse(title: "Friends 5x14", group: "g") == EpisodeInfo(showName: "Friends", season: 5, episode: 14))
        #expect(Episodes.parse(title: "EN - Shogun S01 E02", group: "g") == EpisodeInfo(showName: "EN - Shogun", season: 1, episode: 2))
    }

    @Test("falls back when there is no numbering")
    func noNumbering() {
        #expect(Episodes.parse(title: "Planet Earth", group: "Docs") == EpisodeInfo(showName: "Planet Earth", season: 1, episode: 1))
        #expect(Episodes.parse(title: "S02 E01", group: "Docs") == EpisodeInfo(showName: "Docs", season: 2, episode: 1))
    }

    @Test("episode title after the number")
    func episodeTitle() {
        #expect(Episodes.title("Severance S01E10 - The We We Are") == "The We We Are")
        #expect(Episodes.title("Show.S01.E01.Pilot") == "Pilot")
        #expect(Episodes.title("Harbour Town S01E01") == nil)
        #expect(Episodes.title("Harbour Town S01E01 -") == nil)
        #expect(Episodes.title("Planet Earth") == "Planet Earth")
    }

    @Test("show keys ignore capitals and punctuation")
    func showKeys() {
        #expect(Episodes.showKey("Grey's Anatomy") == Episodes.showKey("GREY'S  anatomy"))
    }

    @Test("word forms in other languages")
    func wordForms() {
        #expect(Episodes.parse(title: "Dark Season 1 Episode 2", group: "g") == EpisodeInfo(showName: "Dark", season: 1, episode: 2))
        #expect(Episodes.parse(title: "Lupin - Saison 1 Épisode 2", group: "g") == EpisodeInfo(showName: "Lupin", season: 1, episode: 2))
        #expect(Episodes.parse(title: "Élite Temporada 3 Episodio 4", group: "g") == EpisodeInfo(showName: "Élite", season: 3, episode: 4))
        #expect(Episodes.parse(title: "Élite T03E04", group: "g") == EpisodeInfo(showName: "Élite", season: 3, episode: 4))
        #expect(Episodes.parse(title: "Dark Staffel 2 Folge 5", group: "g") == EpisodeInfo(showName: "Dark", season: 2, episode: 5))
        #expect(Episodes.parse(title: "The Bear S01 EP02", group: "g") == EpisodeInfo(showName: "The Bear", season: 1, episode: 2))
    }
}
