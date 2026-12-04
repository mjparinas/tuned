import assert from "node:assert/strict";
import { test } from "node:test";
import {
    EMPTY_STREAM_PILLS,
    hasAnyPill,
    parseFrameRate,
    pillsFromAvPlayTracks,
    resolutionName,
    soundCodecName,
    speakersFromChannels,
    streamPills,
} from "./stream-info.ts";

test("resolutionName uses everyday names and falls back to WxH", () => {
    assert.equal(resolutionName(3840, 2160), "4K");
    assert.equal(resolutionName(4096, 2160), "4K");
    assert.equal(resolutionName(1920, 1080), "1080p");
    assert.equal(resolutionName(1920, 800), "1080p");
    assert.equal(resolutionName(1280, 720), "720p");
    assert.equal(resolutionName(720, 576), "576p");
    assert.equal(resolutionName(720, 480), "480p");
    assert.equal(resolutionName(1904, 800), "1904x800");
    assert.equal(resolutionName(0, 1080), null);
    assert.equal(resolutionName(1920, 0), null);
});

test("soundCodecName normalizes MIME, RFC 6381 and AVPlay codec names", () => {
    assert.equal(soundCodecName("audio/mp4a-latm"), "AAC");
    assert.equal(soundCodecName("mp4a.40.2"), "AAC");
    assert.equal(soundCodecName("audio/ac3"), "AC-3");
    assert.equal(soundCodecName("ac-3"), "AC-3");
    assert.equal(soundCodecName("audio/eac3"), "E-AC-3");
    assert.equal(soundCodecName("ec-3"), "E-AC-3");
    assert.equal(soundCodecName("audio/eac3-joc"), "DOLBY ATMOS");
    assert.equal(soundCodecName("audio/vnd.dts"), "DTS");
    assert.equal(soundCodecName("dtsc"), "DTS");
    assert.equal(soundCodecName("audio/opus"), "OPUS");
    assert.equal(soundCodecName(""), null);
    assert.equal(soundCodecName(null), null);
});

test("parseFrameRate handles decimals, rationals and AVPlay milli-fps", () => {
    assert.equal(parseFrameRate(23.976), 24);
    assert.equal(parseFrameRate(59.94), 60);
    assert.equal(parseFrameRate("29.97"), 30);
    assert.equal(parseFrameRate("24000/1001"), 24);
    assert.equal(parseFrameRate("29970"), 30);
    assert.equal(parseFrameRate("50"), 50);
    assert.equal(parseFrameRate(0), null);
    assert.equal(parseFrameRate(""), null);
});

test("speakersFromChannels maps channel counts like Android", () => {
    assert.equal(speakersFromChannels(0), null);
    assert.equal(speakersFromChannels(1), "MONO");
    assert.equal(speakersFromChannels(2), "STEREO");
    assert.equal(speakersFromChannels(6), "SURROUND_5_1");
    assert.equal(speakersFromChannels(8), "SURROUND_7_1");
    assert.equal(speakersFromChannels(4), "OTHER");
});

test("streamPills leaves unknown fields null", () => {
    assert.deepEqual(streamPills({ width: 1920, height: 1080 }), {
        resolution: "1080p",
        frameRate: null,
        codec: null,
        speakers: null,
        channels: 0,
    });
    assert.equal(hasAnyPill(EMPTY_STREAM_PILLS), false);
    assert.equal(hasAnyPill(streamPills({ width: 1280, height: 720 })), true);
});

test("pillsFromAvPlayTracks parses Samsung AVPlay extra_info JSON", () => {
    const pills = pillsFromAvPlayTracks(
        [
            { index: 0, type: "VIDEO", extra_info: JSON.stringify({ Width: "1920", Height: "1080", FrameRate: "29970" }) },
            { index: 1, type: "AUDIO", extra_info: JSON.stringify({ language: "eng", codec: "EAC3", channels: "6" }) },
            { index: 2, type: "AUDIO", extra_info: JSON.stringify({ language: "spa", codec: "AAC", channels: "2" }) },
        ],
        2,
    );
    assert.deepEqual(pills, {
        resolution: "1080p",
        frameRate: 30,
        codec: "AAC",
        speakers: "STEREO",
        channels: 2,
    });
});
