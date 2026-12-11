import Testing
@testable import TunedCore

@Suite("XtreamUrls")
struct XtreamUrlsTests {
    @Test("builds playlist and guide urls with encoded login")
    func buildsUrls() {
        #expect(
            XtreamUrls.playlist(server: "iptv.example.net/", username: "a b", password: "p&w")
                == "http://iptv.example.net/get.php?username=a+b&password=p%26w&type=m3u_plus&output=ts"
        )
        #expect(XtreamUrls.guide(server: "https://h:8080", username: "u", password: "p") == "https://h:8080/xmltv.php?username=u&password=p")
    }

    @Test("redacts the login from text")
    func redacts() {
        let url = "http://h/live/myuser/secret99/1.ts?password=secret99"
        let redacted = XtreamUrls.redact(url, username: "myuser", password: "secret99")
        #expect(!redacted.contains("secret99"))
        #expect(!redacted.contains("myuser"))
    }

    @Test("account and live stream helpers share the player_api base")
    func accountHelpers() {
        let account = XtreamUrls.account(server: "http://h", username: "u", password: "p")
        #expect(account == "http://h/player_api.php?username=u&password=p")
        #expect(XtreamUrls.liveStreams(server: "http://h", username: "u", password: "p") == account + "&action=get_live_streams")
    }
}
