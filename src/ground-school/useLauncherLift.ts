"use client";

import {useEffect, useRef, useState} from "react";

// Controls the floating launcher must never sit on top of.
const CLICKABLE = "a[href], button, input, select, textarea, summary, [role='button'], [role='link']";
const GAP = 12;
const EDGE = 8;

/**
 * How many pixels to lift the floating Support launcher so it never covers a clickable control
 * underneath it, such as a lesson's Previous / Next buttons. Re-measured on scroll, resize and page changes.
 */
export function useLauncherLift(launcher: HTMLElement | null): number {
    const [lift, setLift] = useState(0);
    const liftRef = useRef(0);

    useEffect(() => {
        if (!launcher) {
            liftRef.current = 0;
            setLift(0);
            return;
        }
        let frame = 0;

        const blockersAt = (left: number, right: number, top: number, bottom: number): DOMRect[] => {
            const found = new Set<Element>();
            for (const x of [left + 4, (left + right) / 2, right - 4]) {
                for (const y of [top + 4, (top + bottom) / 2, bottom - 4]) {
                    for (const element of document.elementsFromPoint(x, y)) {
                        if (launcher.contains(element)) continue;
                        const target = element.closest(CLICKABLE);
                        if (target && !launcher.contains(target)) found.add(target);
                    }
                }
            }
            return [...found].map(element => element.getBoundingClientRect());
        };

        const measure = () => {
            frame = 0;
            const rect = launcher.getBoundingClientRect();
            // The lift is applied as a transform, so add it back to get the resting position.
            const restingBottom = rect.bottom + liftRef.current;
            let next = 0;
            for (let attempt = 0; attempt < 4; attempt++) {
                const bottom = restingBottom - next;
                const top = bottom - rect.height;
                const blockers = blockersAt(rect.left, rect.right, top, bottom)
                    // Skip anything too tall to clear, e.g. a link wrapping a whole card.
                    .filter(blocker => blocker.top - GAP - rect.height >= EDGE);
                if (blockers.length === 0) break;
                const highest = Math.min(...blockers.map(blocker => blocker.top));
                next = Math.max(next, restingBottom - (highest - GAP));
            }
            next = Math.max(0, Math.round(next));
            if (next !== liftRef.current) {
                liftRef.current = next;
                setLift(next);
            }
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(measure);
        };

        schedule();
        window.addEventListener("scroll", schedule, {capture: true, passive: true});
        window.addEventListener("resize", schedule);
        const mutations = new MutationObserver(schedule);
        mutations.observe(document.body, {childList: true, subtree: true});
        return () => {
            if (frame) cancelAnimationFrame(frame);
            window.removeEventListener("scroll", schedule, {capture: true});
            window.removeEventListener("resize", schedule);
            mutations.disconnect();
        };
    }, [launcher]);

    return lift;
}
