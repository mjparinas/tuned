import assert from "node:assert/strict";
import { test } from "node:test";
import {
    DEFAULT_TV_CALIBRATION,
    TV_OFFSET_MAX,
    TV_SIDE_MARGIN,
    TV_VERTICAL_MARGIN,
    TV_ZOOM_MAX,
    TV_ZOOM_MIN,
    clampOffset,
    clampZoom,
    normalizeCalibration,
    stepOffset,
    stepZoom,
    tvMargin,
    tvMarginPx,
} from "./tv-calibrate.ts";

test("default calibration keeps Android's 12 / 16 dp margins", () => {
    assert.deepEqual(tvMargin(DEFAULT_TV_CALIBRATION), {
        start: TV_SIDE_MARGIN,
        top: TV_VERTICAL_MARGIN,
        end: TV_SIDE_MARGIN,
        bottom: TV_VERTICAL_MARGIN,
    });
});

test("zoom stretches toward the edges and never goes past the stops", () => {
    const tight = tvMargin({ offsetX: 0, offsetY: 0, zoom: TV_ZOOM_MAX });
    assert.ok(tight.start < TV_SIDE_MARGIN);
    assert.ok(tight.top < TV_VERTICAL_MARGIN);
    const loose = tvMargin({ offsetX: 0, offsetY: 0, zoom: TV_ZOOM_MIN });
    assert.ok(loose.start > TV_SIDE_MARGIN);
    assert.equal(clampZoom(99), TV_ZOOM_MAX);
    assert.equal(clampZoom(0), TV_ZOOM_MIN);
});

test("offset eats one side and grows the other, never negative", () => {
    const right = tvMargin({ offsetX: 10, offsetY: 0, zoom: 1 });
    assert.equal(right.start, TV_SIDE_MARGIN - 10);
    assert.equal(right.end, TV_SIDE_MARGIN + 10);
    const far = tvMargin({ offsetX: TV_OFFSET_MAX, offsetY: TV_OFFSET_MAX, zoom: 1 });
    assert.equal(far.start, Math.max(0, TV_SIDE_MARGIN - TV_OFFSET_MAX));
    assert.equal(far.top, Math.max(0, TV_VERTICAL_MARGIN - TV_OFFSET_MAX));
    assert.equal(clampOffset(100), TV_OFFSET_MAX);
    assert.equal(clampOffset(-100), -TV_OFFSET_MAX);
});

test("steps move one unit and stay inside the range", () => {
    assert.equal(stepOffset(0, true), 1);
    assert.equal(stepOffset(TV_OFFSET_MAX, true), TV_OFFSET_MAX);
    assert.equal(stepZoom(1, true), 1.05);
    assert.equal(stepZoom(TV_ZOOM_MAX, true), TV_ZOOM_MAX);
});

test("normalize repairs missing and unreadable values", () => {
    assert.deepEqual(normalizeCalibration(null), DEFAULT_TV_CALIBRATION);
    assert.deepEqual(normalizeCalibration({ offsetX: 3.7, offsetY: -2.2, zoom: 1.07 }), {
        offsetX: 4,
        offsetY: -2,
        zoom: 1.05,
    });
});

test("pixel conversion uses the canvas scale", () => {
    assert.deepEqual(tvMarginPx(DEFAULT_TV_CALIBRATION, 2), {
        start: 24,
        top: 32,
        end: 24,
        bottom: 32,
    });
});
