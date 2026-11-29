"use client";

import {useEffect} from "react";

/**
 * Page areas the floating launcher must never cover: the lesson reader's Previous / Next bar,
 * plus anything a page marks with data-chat-avoid (for example the quiz attempt footer).
 */
export const LAUNCHER_AVOID_SELECTOR = "[data-course-reader] nav, [data-chat-avoid]";
/** Clear space kept between the launcher and an avoided area, on every side. */
export const LAUNCHER_AVOID_MARGIN = 12;
/** The launcher never lifts closer than this to the top of the viewport. */
const TOP_EDGE = 8;

export interface LauncherBox {left: number; right: number; top: number; bottom: number}

/**
 * How far (in px) to lift a launcher resting at `resting` so it clears every `avoid` rect,
 * each expanded by `margin`. Rects too tall to clear in the space above are ignored.
 * Pure so it can be unit tested without a browser.
 */
export function computeLauncherLift(resting: LauncherBox, avoid: readonly LauncherBox[], margin = LAUNCHER_AVOID_MARGIN, topEdge = TOP_EDGE): number {
    const height = resting.bottom - resting.top;
    let lift = 0;
    // A few passes: clearing one area can move the launcher onto another one above it.
    for (let pass = 0; pass < 4; pass++) {
        const top = resting.top - lift;
        const bottom = resting.bottom - lift;
        let next = lift;
        for (const rect of avoid) {
            if (rect.right - rect.left <= 0 || rect.bottom - rect.top <= 0) continue;
            const overlaps = resting.left < rect.right + margin && resting.right > rect.left - margin
                && top < rect.bottom + margin && bottom > rect.top - margin;
            if (!overlaps) continue;
            // Skip anything too tall to clear, e.g. a wrapper that fills the screen.
            if (rect.top - margin - height < topEdge) continue;
            next = Math.max(next, resting.bottom - (rect.top - margin));
        }
        if (next === lift) break;
        lift = next;
    }
    return Math.max(0, Math.ceil(lift));
}

/**
 * Lifts the floating Support launcher (via the --launcher-lift CSS variable) so it never covers
 * the areas in LAUNCHER_AVOID_SELECTOR. Measured geometrically and written straight to the
 * element's style inside the scroll handler, so it tracks fast scrolling without a React render
 * or CSS transition in between.
 */
export function useLauncherLift(launcher: HTMLElement | null): void {
    useEffect(() => {
        if (!launcher) return;
        let lift = 0;
        let frame = 0;
        let observed: Element[] = [];

        // The launcher's own position with no lift applied, from its fixed right/bottom offsets,
        // so neither the lift nor a hover nudge feeds back into the measurement.
        const restingBox = (): LauncherBox => {
            const style = getComputedStyle(launcher);
            const viewportWidth = document.documentElement.clientWidth;
            const viewportHeight = document.documentElement.clientHeight;
            const width = launcher.offsetWidth;
            const height = launcher.offsetHeight;
            const right = viewportWidth - (parseFloat(style.right) || 0);
            const bottom = viewportHeight - (parseFloat(style.bottom) || 0);
            return {left: right - width, right, top: bottom - height, bottom};
        };

        const measure = () => {
            if (frame) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
            const elements = [...document.querySelectorAll(LAUNCHER_AVOID_SELECTOR)]
                .filter(element => !launcher.contains(element));
            const next = computeLauncherLift(restingBox(), elements.map(element => element.getBoundingClientRect()));
            if (next !== lift) {
                lift = next;
                if (lift) launcher.style.setProperty("--launcher-lift", `${lift}px`);
                else launcher.style.removeProperty("--launcher-lift");
            }
            // Re-measure when an avoided area changes size (e.g. an error line appears beside Next).
            if (elements.length !== observed.length || elements.some((element, index) => element !== observed[index])) {
                resizes.disconnect();
                for (const element of elements) resizes.observe(element);
                resizes.observe(launcher);
                observed = elements;
            }
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(measure);
        };

        const resizes = new ResizeObserver(schedule);
        resizes.observe(launcher);
        const mutations = new MutationObserver(schedule);
        mutations.observe(document.body, {childList: true, subtree: true});

        measure();
        // Synchronous on scroll (capture, so scrolling inner containers count too) and on resize.
        window.addEventListener("scroll", measure, {capture: true, passive: true});
        window.addEventListener("resize", measure);
        window.visualViewport?.addEventListener("resize", measure);
        return () => {
            if (frame) cancelAnimationFrame(frame);
            window.removeEventListener("scroll", measure, {capture: true});
            window.removeEventListener("resize", measure);
            window.visualViewport?.removeEventListener("resize", measure);
            mutations.disconnect();
            resizes.disconnect();
            launcher.style.removeProperty("--launcher-lift");
        };
    }, [launcher]);
}
