import test from "node:test";
import assert from "node:assert/strict";
import {computeLauncherLift, LAUNCHER_AVOID_SELECTOR, type LauncherBox} from "./useLauncherLift";

// A desktop launcher resting 20px from the bottom right of a 1000x800 viewport.
const resting: LauncherBox = {left: 860, right: 980, top: 734, bottom: 780};
const box = (left: number, top: number, right: number, bottom: number): LauncherBox => ({left, top, right, bottom});

test("no lift when nothing is near the launcher", () => {
    assert.equal(computeLauncherLift(resting, []), 0);
    assert.equal(computeLauncherLift(resting, [box(0, 100, 1000, 160)]), 0);
    // Out of horizontal reach even with the margin.
    assert.equal(computeLauncherLift(resting, [box(100, 740, 840, 790)]), 0);
});

test("lifts above an overlapping lesson nav plus the margin", () => {
    // Nav bar spanning the reader, overlapping the launcher.
    assert.equal(computeLauncherLift(resting, [box(300, 720, 970, 768)]), 780 - (720 - 12));
});

test("the margin also catches a nav that only comes close (padding under Next)", () => {
    // Nav ends 8px above the launcher: no pixel overlap, but inside the 12px margin.
    assert.equal(computeLauncherLift(resting, [box(300, 680, 970, 726)]), 780 - (680 - 12));
    // A nav sitting just right of the launcher's left edge, within margin horizontally.
    assert.equal(computeLauncherLift(resting, [box(700, 700, 852, 760)]), 780 - (700 - 12));
});

test("clears stacked areas and skips ones too tall to clear", () => {
    // Clearing the footer puts the launcher onto an action bar above it.
    assert.equal(computeLauncherLift(resting, [box(300, 740, 990, 790), box(800, 660, 990, 720)]), 780 - (660 - 12));
    // A wrapper that fills the screen cannot be cleared, so it is ignored.
    assert.equal(computeLauncherLift(resting, [box(0, 20, 1000, 800)]), 0);
});

test("the avoid selector covers the lesson nav and opted-in areas", () => {
    assert.match(LAUNCHER_AVOID_SELECTOR, /\[data-course-reader\] nav/);
    assert.match(LAUNCHER_AVOID_SELECTOR, /\[data-chat-avoid\]/);
});
