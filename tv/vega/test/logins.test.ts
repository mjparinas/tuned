import { backupLogins } from "../src/app/logins";

describe("backupLogins", () => {
    const playlist = { server: "http://tv.example", username: "u", password: "p", playlistUrl: "" };

    it("reads playlists from a sync copy", () => {
        expect(backupLogins({ version: 3, playlists: [playlist] })).toMatchObject([
            { kind: "xtream", server: "http://tv.example", username: "u" },
        ]);
    });

    it("unwraps the /api/backup envelope so welcome account sign-in finds playlists", () => {
        // Production backup body is { fingerprint, changedAt, copy }; playlists live inside copy.
        expect(
            backupLogins({
                fingerprint: "f",
                changedAt: 1,
                copy: { version: 3, playlists: [playlist] },
            }),
        ).toMatchObject([{ kind: "xtream", server: "http://tv.example", username: "u" }]);
    });

    it("returns nothing when the envelope has no openable playlist", () => {
        expect(backupLogins({ fingerprint: "f", changedAt: 1, copy: { version: 3, playlists: [] } })).toEqual([]);
        expect(backupLogins(null)).toEqual([]);
    });
});
