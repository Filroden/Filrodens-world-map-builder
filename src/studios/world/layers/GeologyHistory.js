import { FILRODENSWMB } from "../../../config.js";

/**
 * The Geology map's own undo history, apart from the Surface map's: Undo and Redo step it while the
 * Geology map is in view, and the Surface map's history while the Surface map is. Each map keeps
 * its history when the layer switcher changes map; neither is saved.
 *
 * Its steps, each one undo step:
 * - **strokes:** a stroke painted (or erased), as the strokes before and after it;
 * - **deposits:** a deposit placed, changed, removed or brought back, as the deposit edits before and after;
 * - **refresh:** Refresh from surface, as the map before it (see GeologyMap.snapshot), swapped with
 *   the map as it is each time the step is undone or redone.
 *
 * Each step carries what the Undo button names (`label`: a localisation key and its values) and,
 * for a stroke, the area it covered, which the canvas outlines while Undo is hovered.
 */
export class GeologyHistory {
    /**
     * Records a step, and forgets the steps undone (a new step can't be redone past).
     * @param {object} geology - The Geology map (GeologyMap).
     * @param {{type: string, before?: *, after?: *, snapshot?: object, label: {key: string, values?: object}, bounds?: object|null}} step
     */
    static push(geology, step) {
        geology.history.push(step);
        geology.redo = [];
        const max = FILRODENSWMB.LIMITS.HISTORY_MAX;
        if (geology.history.length > max) geology.history.splice(0, geology.history.length - max);
    }

    /** Whether there is a step to undo (or to redo). */
    static can(geology, isUndo) {
        return (isUndo ? geology.history : geology.redo).length > 0;
    }

    /** The step the next Undo (or Redo) would take, or null. */
    static next(geology, isUndo) {
        return (isUndo ? geology.history : geology.redo).at(-1) ?? null;
    }

    /**
     * Undoes the last step, or redoes the last undone.
     * @returns {object|null} The step taken, or null when there was none.
     */
    static step(geology, isUndo) {
        const from = isUndo ? geology.history : geology.redo;
        const to = isUndo ? geology.redo : geology.history;
        const step = from.pop();
        if (!step) return null;
        if (step.type === "strokes") geology.setStrokes(isUndo ? step.before : step.after);
        else if (step.type === "deposits") geology.setDepositEdits(isUndo ? step.before : step.after);
        else if (step.type === "refresh") {
            const now = geology.snapshot();
            geology.restore(step.snapshot);
            step.snapshot = now;
        }
        to.push(step);
        return step;
    }
}
