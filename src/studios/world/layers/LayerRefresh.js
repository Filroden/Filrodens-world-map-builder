import { platform } from "../../../platform/index.js";
import { LayerHistory } from "./LayerHistory.js";

const DIALOGS = "modules/filrodens-world-map-builder/templates/world/dialogs/";

/**
 * Refresh from surface… on every layer map made from the Surface map (FA4c, 5.2; was
 * `MapStudio.refreshGeology*` and `UndergroundStudio.refresh*`): asked first in one dialogue saying
 * what is made again and what of the reader's is kept, then the map made again from the surface as
 * it is now under the studio's overlay, one undo step on that map (in its document's ledger where
 * its kind keeps one), and the map's own change marked unsaved (Ken, FA4c §10, 3: a Geology map's
 * refresh no longer marks the Surface map changed).
 *
 * What differs is its kind's (MapKinds, `refresh`):
 * - `find(app, id)`: the map, or null;
 * - `can(map)`: whether there is something to refresh (out of date, or made by older rules);
 * - `line`, `working`, `undo`: the dialogue's line, the overlay's words and the undo step's name (keys);
 * - `keeps(app, map)`: what of the reader's is kept, as lines (none, no list);
 * - `run(app, map)`: makes it again, giving `{before, links?}` (its snapshot, and the world's links it
 *   placed again, which go back with the step), or null when nothing changed;
 * - `after(app, map)`: what the studio draws again.
 */
export class LayerRefresh {
    /**
     * Refresh from surface…: asks first, then refreshes.
     * @param {object} app - The studio.
     * @param {object} kind - The map's registration (MapKinds).
     * @param {string|null} id - The map's id (a kind with one map per world needs none).
     * @returns {Promise<boolean>} Whether it was refreshed.
     */
    static async ask(app, kind, id = null) {
        const map = LayerRefresh.#ready(app, kind, id);
        if (!map) return false;
        const { i18n } = platform;
        const ok = await platform.dialogs.confirm({
            title: i18n.format("FILRODENSWMB.UI.RefreshLayerTitle", { map: kind.title(app, map) }),
            content: await platform.templates.render(`${DIALOGS}refresh-layer.hbs`, {
                line: i18n.localize(kind.refresh.line),
                keeps: kind.refresh.keeps(app, map),
            }),
            confirmLabel: i18n.localize("FILRODENSWMB.UI.RefreshLayer"),
            confirmIcon: "fwmb-icon fwmb-icon--sync",
            destructive: false,
        });
        return ok ? LayerRefresh.now(app, kind, id) : false;
    }

    /**
     * Makes the map again from the surface as it is now, without asking (Update all, whose dialogue
     * named it, and Refresh from surface once confirmed). One undo step on it.
     * @returns {Promise<boolean>} Whether it was refreshed.
     */
    static async now(app, kind, id = null) {
        const map = LayerRefresh.#ready(app, kind, id);
        if (!map) return false;
        await app.startWork?.(platform.i18n.localize(kind.refresh.working));
        try {
            const done = await kind.refresh.run(app, map);
            if (!done) return false;
            LayerHistory.record(map, { type: "refresh", snapshot: done.before, label: { key: kind.refresh.undo, values: {} }, ...(done.links ? { links: done.links } : {}) }, kind.history.ledger);
            app.showUnsaved?.();
            kind.refresh.after(app, map);
            return true;
        } finally {
            app.endWork?.();
        }
    }

    /** The map, when it can be refreshed now: made, something to refresh, not busy, not view only. */
    static #ready(app, kind, id) {
        if (!kind?.refresh || app.viewOnly) return null;
        const map = kind.refresh.find(app, id);
        return map && !map.busy && kind.refresh.can(map) ? map : null;
    }
}
