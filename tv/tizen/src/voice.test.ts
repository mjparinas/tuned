import assert from "node:assert/strict";
import { test } from "node:test";
import { spokenFromSearchTerm } from "./voice-term.ts";

test("spokenFromSearchTerm prefers SEARCH_TERM_UTTERANCE from the VoiceInteraction helper", () => {
    const api = {
        getDataFromSearchTerm(_term: unknown, key: string) {
            if (key === "SEARCH_TERM_UTTERANCE") return "  CNN  ";
            if (key === "SEARCH_TERM_TITLE") return "ignored";
            return undefined;
        },
    };
    assert.equal(spokenFromSearchTerm({ anything: true }, api), "CNN");
});

test("spokenFromSearchTerm falls back to SEARCH_TERM_TITLE then plain object fields", () => {
    const titleOnly = {
        getDataFromSearchTerm(_term: unknown, key: string) {
            return key === "SEARCH_TERM_TITLE" ? "Avatar" : undefined;
        },
    };
    assert.equal(spokenFromSearchTerm({}, titleOnly), "Avatar");
    assert.equal(spokenFromSearchTerm({ utterance: " ESPN " }), "ESPN");
    assert.equal(spokenFromSearchTerm("  HBO  "), "HBO");
    assert.equal(spokenFromSearchTerm(null), "");
    assert.equal(spokenFromSearchTerm({}), "");
});
