import { test } from "node:test";
import assert from "node:assert/strict";
import { pruneSql } from "./data.mjs";

test("the daily prune ages out events, page views and closed reports only", () => {
    const sql = pruneSql();
    assert.equal(sql.length, 3);
    assert.match(sql[0], /DELETE FROM app_events WHERE at < strftime\('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 months'\)/);
    assert.match(sql[1], /DELETE FROM page_views WHERE at < strftime\('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 months'\)/);
    assert.match(sql[2], /DELETE FROM problem_reports WHERE status IN \('done', 'dismissed'\) AND at < strftime/);
    assert.ok(!sql.some((s) => /status\s*=\s*'open'|OR status/.test(s)));
});
