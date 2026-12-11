import Testing
@testable import TunedCore

@Suite("OneConnection")
struct OneConnectionTests {
    @Test("never opens two streams at once")
    func neverTwo() async throws {
        let fake = FakePlayer()
        let guardrail = OneConnection(player: fake)
        try await guardrail.play("http://a/1.ts")
        #expect(await guardrail.openCount == 1)
        #expect(await guardrail.playing == "http://a/1.ts")
        try await guardrail.play("http://a/2.ts")
        #expect(fake.highestConcurrent == 1)
        #expect(await guardrail.highest == 1)
        #expect(await guardrail.playing == "http://a/2.ts")
        await guardrail.stop()
        #expect(await guardrail.openCount == 0)
        #expect(await guardrail.playing == nil)
    }

    @Test("a failed open leaves nothing open")
    func failedOpen() async {
        let fake = FakePlayer(failOn: "http://bad")
        let guardrail = OneConnection(player: fake)
        do {
            try await guardrail.play("http://bad")
            Issue.record("expected throw")
        } catch {
            #expect(await guardrail.openCount == 0)
            #expect(await guardrail.playing == nil)
        }
    }
}

private final class FakePlayer: StreamPlayer, @unchecked Sendable {
    private let failOn: String?
    private(set) var concurrent = 0
    private(set) var highestConcurrent = 0

    init(failOn: String? = nil) {
        self.failOn = failOn
    }

    func open(url: String, headers _: [String: String], startAt _: Double) async throws {
        if url == failOn { throw FakeError.boom }
        concurrent += 1
        highestConcurrent = max(highestConcurrent, concurrent)
    }

    func close() async {
        concurrent = 0
    }

    enum FakeError: Error { case boom }
}
