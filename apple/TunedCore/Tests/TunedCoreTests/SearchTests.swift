import Testing
@testable import TunedCore

@Suite("Search")
struct SearchTests {
    @Test("normalises accents, case and punctuation")
    func normalisesText() {
        #expect(Search.normalize("Télé-Québec") == "tele quebec")
        #expect(Search.normalize("  \"UFC\" 310 -* ") == "ufc 310")
        #expect(Search.normalize("  ()*  ") == "")
    }

    @Test("articles are optional when another word remains")
    func articlesAreOptional() {
        #expect(Search.matches("The Santa Clause", "EN - The Santa Clause 1 (1994)"))
        #expect(Search.matches("The Santa Clause", "Santa Clause"))
        #expect(Search.matches("santa clause", "EN - The Santa Clause 1 (1994)"))
        #expect(Search.matches("The", "The Wire"))
    }

    @Test("apostrophes and joined words still match")
    func apostrophesAndJoinedWords() {
        #expect(Search.matches("Oceans Eleven", "Ocean's Eleven"))
        #expect(Search.matches("Ocean's Eleven", "Oceans Eleven"))
        #expect(Search.matches("spiderman", "Spider-Man"))
        #expect(Search.matches("Spider Man", "SpiderMan"))
        #expect(Search.matches("swat", "S.W.A.T."))
        #expect(Search.matches("Law and Order", "Law & Order"))
        #expect(!Search.matches("gun", "Topgun"))
        #expect(!Search.matches("wirex", "The Wire"))
    }

    @Test("indexText keeps the name and adds joined forms")
    func indexTextKeepsAndJoins() {
        #expect(Search.indexText("Spider-Man") == "spider man spiderman")
        #expect(Search.indexText("Ocean's Eleven").split(separator: " ").contains("oceans"))
        #expect(Search.indexText("S.W.A.T.").split(separator: " ").contains("swat"))
        #expect(Search.indexText("Heat") == "heat")
    }

    @Test("live search waits for three characters")
    func liveSearchWaitsForThreeCharacters() {
        #expect(Search.minQuery == 3)
        #expect(!Search.ready(""))
        #expect(!Search.ready("ab"))
        #expect(!Search.ready("a b"))
        #expect(!Search.ready("a-b"))
        #expect(Search.ready("abc"))
        #expect(Search.ready("UFC"))
        #expect(Search.ready("  HBO  "))
        #expect(Search.ready("a b c"))
        #expect(Search.ready("Été"))
    }
}
