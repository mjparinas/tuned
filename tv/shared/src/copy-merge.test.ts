import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeCopy, sameCopy } from "./copy-merge.ts";

type Obj = { [key: string]: unknown };
const copy = (text: string): Obj => JSON.parse(text);

const xtream = `{"server":"http://a.example","username":"me","password":"one"}`;
const link = `{"server":"","username":"","password":"","playlistUrl":"http://b.example/list.m3u"}`;
const portal = `{"server":"http://c.example","username":"00:1A:79:00:00:01","password":"","playlistUrl":"stalker:"}`;

test("a playlist added on the website survives a newer change on the device", () => {
    const base = copy(`{"playlists":[${xtream}],"profiles":[{"id":1,"seen":1}]}`);
    const local = copy(`{"playlists":[${xtream}],"profiles":[{"id":1,"seen":2}]}`);
    const remote = copy(`{"playlists":[${xtream},${link}],"profiles":[{"id":1,"seen":1}]}`);
    assert.deepEqual(
        mergeCopy(base as never, local as never, remote as never, false),
        copy(`{"playlists":[${xtream},${link}],"profiles":[{"id":1,"seen":2}]}`),
    );
});

test("a playlist removed on the website is removed here", () => {
    const base = copy(`{"playlists":[${xtream},${link}],"settings":{"theme":{"s":"DARK"}}}`);
    const local = copy(`{"playlists":[${xtream},${link}],"settings":{"theme":{"s":"LIGHT"}}}`);
    const remote = copy(`{"playlists":[${xtream}],"settings":{"theme":{"s":"DARK"}}}`);
    assert.deepEqual(
        mergeCopy(base as never, local as never, remote as never, true),
        copy(`{"playlists":[${xtream}],"settings":{"theme":{"s":"LIGHT"}}}`),
    );
});

test("settings join key by key and a clash goes to the newer side", () => {
    const base = copy(`{"settings":{"a":{"b":true},"b":{"b":true}}}`);
    const local = copy(`{"settings":{"a":{"b":false},"b":{"b":false}}}`);
    const remote = copy(`{"settings":{"a":{"b":true},"b":{"b":true},"c":{"i":3}}}`);
    assert.deepEqual(
        mergeCopy(base as never, local as never, remote as never, true),
        copy(`{"settings":{"a":{"b":false},"b":{"b":false},"c":{"i":3}}}`),
    );
    const clash = copy(`{"settings":{"a":{"b":true},"b":{"i":9}}}`);
    assert.deepEqual(mergeCopy(base as never, local as never, clash as never, true), copy(`{"settings":{"a":{"b":false},"b":{"i":9}}}`));
    assert.deepEqual(
        mergeCopy(base as never, local as never, clash as never, false),
        copy(`{"settings":{"a":{"b":false},"b":{"b":false}}}`),
    );
});

test("a password changed on the website wins over an untouched one here", () => {
    const changed = xtream.replace("one", "two");
    const base = copy(`{"playlists":[${xtream},${portal}]}`);
    const local = copy(`{"playlists":[${xtream},${portal},${link}]}`);
    const remote = copy(`{"playlists":[${changed},${portal}]}`);
    assert.deepEqual(
        mergeCopy(base as never, local as never, remote as never, false),
        copy(`{"playlists":[${changed},${portal},${link}]}`),
    );
});

test("a fresh device keeps its own playlists and takes the backup's", () => {
    const local = copy(`{"playlists":[${link}],"settings":{"theme":{"s":"LIGHT"}}}`);
    const remote = copy(`{"partial":true,"playlists":[${xtream}],"settings":{"theme":{"s":"DARK"}}}`);
    const merged = mergeCopy({} as never, local as never, remote as never, true);
    assert.deepEqual(merged, copy(`{"playlists":[${xtream},${link}],"settings":{"theme":{"s":"DARK"}}}`));
});

test("parts the website's copy leaves out keep this device's", () => {
    const local = copy(`{"playlists":[${link}],"profiles":[{"id":1}],"intros":{"show":"1:2"}}`);
    const remote = copy(`{"partial":true,"playlists":[${xtream}]}`);
    const merged = mergeCopy({} as never, local as never, remote as never, true);
    assert.deepEqual(merged, copy(`{"playlists":[${xtream},${link}],"profiles":[{"id":1}],"intros":{"show":"1:2"}}`));
});

test("the later series recording rule wins when both devices changed it", () => {
    const older = `{"id":10,"title":"Harbour Town","channelId":"7","updatedAt":1000,"removed":false}`;
    const newer = `{"id":10,"title":"Harbour Town","channelId":"7","anyChannel":true,"updatedAt":2000,"removed":false}`;
    const base = copy(`{"seriesRules":[${older}]}`);
    const local = copy(`{"seriesRules":[${older}]}`);
    const remote = copy(`{"seriesRules":[${newer}]}`);
    assert.deepEqual(mergeCopy(base as never, local as never, remote as never, false), copy(`{"seriesRules":[${newer}]}`));
});

test("an empty list and a missing one are the same", () => {
    assert.equal(
        sameCopy(copy(`{"playlists":[${xtream}],"lists":[]}`) as never, copy(`{"partial":true,"playlists":[${xtream}]}`) as never),
        true,
    );
});

test("watch progress on two devices in the same profile both survive", () => {
    const a = `{"itemId":101,"positionMs":60000,"durationMs":3600000,"watchedAt":1000}`;
    const b = `{"itemId":202,"positionMs":120000,"durationMs":3600000,"watchedAt":2000}`;
    const base = copy(`{"profiles":[{"id":1,"name":"Me"}]}`);
    const local = copy(`{"profiles":[{"id":1,"name":"Me","history":[${a}]}]}`);
    const remote = copy(`{"profiles":[{"id":1,"name":"Me","history":[${b}]}]}`);
    const merged = mergeCopy(base as never, local as never, remote as never, true);
    assert.deepEqual(merged, copy(`{"profiles":[{"id":1,"name":"Me","history":[${b},${a}]}]}`));
});

test("the more recent watch time wins when both devices moved the same title", () => {
    const start = `{"itemId":101,"positionMs":60000,"durationMs":3600000,"watchedAt":1000}`;
    const phone = `{"itemId":101,"positionMs":300000,"durationMs":3600000,"watchedAt":2000}`;
    const tv = `{"itemId":101,"positionMs":900000,"durationMs":3600000,"watchedAt":3000}`;
    const base = copy(`{"profiles":[{"id":1,"history":[${start}]}]}`);
    const local = copy(`{"profiles":[{"id":1,"history":[${tv}]}]}`);
    const remote = copy(`{"profiles":[{"id":1,"history":[${phone}]}]}`);
    assert.deepEqual(mergeCopy(base as never, local as never, remote as never, true), copy(`{"profiles":[{"id":1,"history":[${tv}]}]}`));
});
