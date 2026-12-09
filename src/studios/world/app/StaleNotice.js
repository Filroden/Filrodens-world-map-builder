import { platform } from "../../../platform/index.js";

/**
 * The notices drawn by `templates/world/parts/stale-notice.hbs` (FA2, 5.3): one look wherever a map
 * says it needs doing, with its one action, a primary button (Ken, FA2 §8: Refresh from surface…
 * primary everywhere). Each caller names its own words and action, so the template never tells one
 * map type from another:
 *
 * - **Out of date** (`refresh`): the Geology map or an Underground map behind the Surface map,
 *   with Refresh from surface…, in Map setup, the overview's inspector and the Run section.
 * - **Left out** (`leftOut`): a layer map whose saved file can't be read here, with Make the map
 *   again… (FA2: kept untouched until the user chooses).
 *
 * `attr` is how the button is wired: `action` in a tool's panel, `inspector-action` in the inspector.
 */
export const StaleNotice = Object.freeze({
    /**
     * An Out of date (or Older generator) notice with Refresh from surface….
     * @param {object} options
     * @param {string} options.line - The notice's line, a localisation key.
     * @param {string} options.action - The button's action.
     * @param {"action"|"inspector-action"} [options.attr]
     * @param {string|null} [options.mapId] - The map the action is for (an Underground map's).
     * @param {string|null} [options.off] - Why the button is off (view only), or null.
     * @param {boolean} [options.busy] - Whether the map is being made now.
     * @param {boolean} [options.older] - Made by older rules rather than out of date (Older generator).
     * @param {string} [options.classes] - The notice's own classes, for its place.
     * @returns {object}
     */
    refresh({ line, action, attr = "action", mapId = null, off = null, busy = false, older = false, classes = "" }) {
        const { i18n } = platform;
        return {
            classes,
            icon: older ? "history" : "warning-mark",
            title: i18n.localize(older ? "FILRODENSWMB.UI.MarkOlderGenerator" : "FILRODENSWMB.UI.MarkOutOfDate"),
            lines: [i18n.localize(line)],
            button: { label: i18n.localize("FILRODENSWMB.UI.RefreshFromSurface"), icon: "sync", action, attr, mapId, off, busy: !!busy },
        };
    },

    /**
     * A left-out map's notice (FA2): why it can't be opened, what to do, and Make the map again….
     * @param {object} options
     * @param {{reason: "newer"|"unreadable", version?: number|null}} options.leftOut
     * @param {string} options.label - The button's words, a localisation key.
     * @param {string} options.action - The button's action.
     * @param {"action"|"inspector-action"} [options.attr]
     * @param {string|null} [options.mapId]
     * @param {string|null} [options.off] - Why the button is off (view only), or null.
     * @returns {object}
     */
    leftOut({ leftOut, label, action, attr = "action", mapId = null, off = null }) {
        const { i18n } = platform;
        const newer = leftOut?.reason === "newer";
        const lines = newer
            ? [i18n.format("FILRODENSWMB.UI.LeftOutNewerLine", { version: leftOut.version ?? "?" }), i18n.localize("FILRODENSWMB.UI.LeftOutNewerUpdate")]
            : [i18n.localize("FILRODENSWMB.UI.LeftOutUnreadableLine"), i18n.localize("FILRODENSWMB.UI.LeftOutUnreadableBackup")];
        return {
            classes: "fwmb-left-out",
            icon: "warning-mark",
            title: i18n.localize("FILRODENSWMB.UI.MarkLeftOut"),
            lines,
            button: { label: i18n.localize(label), icon: "sync", action, attr, mapId, off, busy: false },
        };
    },
});
