import assert from "node:assert/strict";
import { test } from "node:test";
import {
    ACCENT_LOOK,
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

test("every TV accent keeps text readable on actions and selections", () => {
    const luminance = (hex: string) => {
        const channels = [1, 3, 5].map((offset) => {
            const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
            return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    for (const [accent, look] of Object.entries(ACCENT_LOOK)) {
        for (const [fill, foreground] of [
            [look.primary, look.onPrimary],
            [look.container, look.onContainer],
        ]) {
            const [dark, light] = [luminance(fill), luminance(foreground)].sort((a, b) => a - b);
            assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, `${accent}: ${foreground} on ${fill}`);
        }
    }
});
