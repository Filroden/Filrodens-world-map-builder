import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { DetailLevel } from "../app/DetailLevel.js";

/**
 * The lines Inspect's empty panel says it reads with nothing held (FA4d, 10.3), which each map
 * type's `inspect` registration gathers in its `reads(app)`: the Visibility filters and the
 * detail level on the Surface map, the filters alone on the Geology map, Show's parts on an
 * Underground map (its own).
 */
export const InspectReads = Object.freeze({
    /** The Visibility filters on, in words ("Everyone and GM only"), or a dash. */
    visibility(app) {
        const { i18n } = platform;
        const filters = app.viewFilters ?? {};
        const on = [filters.all && "FILRODENSWMB.UI.VisibilityEveryone", filters.gm && "FILRODENSWMB.UI.VisibilityGMOnly", filters.none && "FILRODENSWMB.UI.VisibilityNone"].filter(Boolean).map((key) => i18n.localize(key));
        return { label: i18n.localize("FILRODENSWMB.UI.Visibility"), value: on.length ? new Intl.ListFormat(i18n.lang, { type: "conjunction" }).format(on) : "–" };
    },

    /** The map's detail level, or null where it has none. */
    detail(app) {
        const level = FILRODENSWMB.DETAIL.LEVELS.find((entry) => entry.value === DetailLevel.current(app));
        return level ? { label: platform.i18n.localize("FILRODENSWMB.UI.InspectDetail"), value: platform.i18n.localize(level.label) } : null;
    },
});
