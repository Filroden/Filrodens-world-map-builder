import { FILRODENSWMB } from "../../../config.js";

/**
 * A layer map's own undo history (FA4b; was the Geology map's alone), apart from the Surface map's:
 * Undo and Redo step it while that map is in view. Each map keeps its history when the layer
 * switcher changes map; none is saved. The map holds its steps (`history`, `redo`); which maps have
 * one, and whether the document's ledger orders it, is each map type's registration (see MapKinds,
 * `history`).
 *
 * Its steps, each one undo step:
 * - **strokes:** a stroke painted (or erased), as the strokes before and after it (`setStrokes`);
 * - **deposits:** a deposit placed, changed, removed or brought back, as the deposit edits before
 *   and after (`setDepositEdits`; the Geology map's);
 * - **decorations:** a decoration added, changed, moved or removed, or the scale bar moved, on a map
 *   that keeps its decorations itself (the Geology map's; FA4d), as its decorations and scale bar's
 *   place before it, swapped with them as they are each time the step is undone or redone;
 * - **refresh:** Refresh from surface, Remake or a painted stroke on a map that keeps its strokes in
 *   its snapshot, as the map before it (`snapshot`), swapped with the map as it is each time the step
 *   is undone or redone.
 *
 * Each step carries what the Undo button names (`label`: a localisation key and its values) and,
 * for a stroke, the area it covered, which the canvas outlines while Undo is hovered.
 */
export class LayerHistory {
    /**
     * Records a step, and forgets the steps undone (a new step can't be redone past).
     * @param {object} map - The layer map (GeologyMap, UndergroundMap).
     * @param {{type: string, before?: *, after?: *, snapshot?: object, label: {key: string, values?: object}, bounds?: object|null}} step
     */
    static push(map, step) {
        map.history.push(step);
        map.redo = [];
        const max = FILRODENSWMB.LIMITS.HISTORY_MAX;
        if (map.history.length > max) map.history.splice(0, map.history.length - max);
    }

    /**
     * Records one of a map's own steps (Refresh from surface, Remake caverns, a rename) and, where
     * its kind orders its steps by its document's ledger (an Underground map's, with its tunnels'
     * and links'; see MapKinds, `history.ledger`), in that ledger too, so Undo steps back through
     * both in the order they were made.
     * @param {object} map
     * @param {object} step - As `push` takes it.
     * @param {string|null} ledger - The ledger key, or null where the map keeps its own order.
     */
    static record(map, step, ledger) {
        LayerHistory.push(map, step);
        const document = ledger ? map.document : null;
        if (!document) return;
        document.globalHistoryLedger.push(ledger);
        document.globalRedoLedger = [];
        if (document.globalHistoryLedger.length > FILRODENSWMB.LIMITS.HISTORY_MAX) document.globalHistoryLedger.shift();
    }

    /** Whether there is a step to undo (or to redo). */
    static can(map, isUndo) {
        return (isUndo ? map.history : map.redo).length > 0;
    }

    /** The step the next Undo (or Redo) would take, or null. */
    static next(map, isUndo) {
        return (isUndo ? map.history : map.redo).at(-1) ?? null;
    }

    /**
     * Undoes the last step, or redoes the last undone.
     * @returns {object|null} The step taken, or null when there was none.
     */
    static step(map, isUndo) {
        const from = isUndo ? map.history : map.redo;
        const to = isUndo ? map.redo : map.history;
        const step = from.pop();
        if (!step) return null;
        if (step.type === "strokes") map.setStrokes(isUndo ? step.before : step.after);
        else if (step.type === "deposits") map.setDepositEdits(isUndo ? step.before : step.after);
        else if (step.type === "decorations") {
            const now = map.decorations;
            map.decorations = step.decorations;
            step.decorations = now;
            // And its scale bar's place (Ken's FA4d tests, 8), kept in its Cartography settings
            const settings = map.cartography?.settings;
            if (step.scaleBar && settings) {
                const place = { x: settings.cartographyScaleX, y: settings.cartographyScaleY };
                settings.cartographyScaleX = step.scaleBar.x;
                settings.cartographyScaleY = step.scaleBar.y;
                step.scaleBar = place;
            }
            map.changed = true;
        } else if (step.type === "refresh") {
            const now = map.snapshot();
            map.restore(step.snapshot);
            step.snapshot = now;
        }
        to.push(step);
        return step;
    }
}
