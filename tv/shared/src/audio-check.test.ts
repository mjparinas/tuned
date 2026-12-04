import assert from "node:assert/strict";
import { test } from "node:test";
import { audioCodecDisplayName, audioCodecMime, checkAudioTracks, tizenAvPlayAudioSupported } from "./audio-check.ts";

test("checkAudioTracks leaves a supported or unknown selected track alone", () => {
    assert.deepEqual(checkAudioTracks([]), { action: "ok" });
    assert.deepEqual(checkAudioTracks([{ index: 0, codec: "ac-3", supported: true, selected: true }]), { action: "ok" });
    assert.deepEqual(checkAudioTracks([{ index: 0, codec: null, supported: null, selected: true }]), { action: "ok" });
});

test("checkAudioTracks switches to a playable track when the selected one is unsupported", () => {
    const decision = checkAudioTracks([
        { index: 1, codec: "DTS", supported: false, selected: true },
        { index: 2, codec: "AAC", supported: true, selected: false },
    ]);
    assert.deepEqual(decision, { action: "switch", index: 2 });
});

test("checkAudioTracks reports no-sound with the friendly codec name when no track is playable", () => {
    assert.deepEqual(checkAudioTracks([{ index: 1, codec: "DTS", supported: false, selected: true }]), {
        action: "no-sound",
        codec: "DTS",
    });
    assert.deepEqual(checkAudioTracks([{ index: 0, codec: "audio/eac3", supported: false, selected: true }]), {
        action: "no-sound",
        codec: "Dolby Digital Plus (E-AC-3)",
    });
    assert.deepEqual(checkAudioTracks([{ index: 0, codec: "audio/ac3", supported: false, selected: true }]), {
        action: "no-sound",
        codec: "Dolby Digital (AC-3)",
    });
});

test("tizenAvPlayAudioSupported treats DTS/TrueHD as unsupported and Dolby/AAC as supported", () => {
    assert.equal(tizenAvPlayAudioSupported("DTS"), false);
    assert.equal(tizenAvPlayAudioSupported("dtshd"), false);
    assert.equal(tizenAvPlayAudioSupported("TrueHD"), false);
    assert.equal(tizenAvPlayAudioSupported("AC3"), true);
    assert.equal(tizenAvPlayAudioSupported("EAC3"), true);
    assert.equal(tizenAvPlayAudioSupported("AAC"), true);
    assert.equal(tizenAvPlayAudioSupported(""), null);
});

test("audioCodecDisplayName and audioCodecMime format common codecs", () => {
    assert.equal(audioCodecDisplayName("audio/ac4"), "Dolby AC-4");
    assert.equal(audioCodecDisplayName("audio/true-hd"), "Dolby TrueHD");
    assert.equal(audioCodecDisplayName(null), "?");
    assert.equal(audioCodecMime("mp4a.40.2"), 'audio/mp4; codecs="mp4a.40.2"');
    assert.equal(audioCodecMime("ec-3"), 'audio/mp4; codecs="ec-3"');
    assert.equal(audioCodecMime("audio/ac3"), "audio/ac3");
    assert.equal(audioCodecMime(""), null);
});
