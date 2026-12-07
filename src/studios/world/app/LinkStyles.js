import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";

const LOOK = FILRODENSWMB.LINKS.LOOK;
const LABEL_SEED = FILRODENSWMB.LINKS.LABEL_STYLE;
/** The pin tier B2b3 gave the Link pin style, which a world saved since may hold (see ensure). */
const RETIRED_PIN_TIER = "link";

/**
 * How links look (Sub B2b3, B2b3b):
 * - **On the map:** one look for every link (LINKS.LOOK: interface icons in a pale gold, at a
 *   size), not a pin style, so it is never offered for a pin, in Routes and pins' icons or Styles
 *   and icons' pin styles (Ken, 2026-12-06). Its icon is the way it leads from the map in view
 *   (down or up; B2b3d), on the canvas, in the Links list, in Inspect and on Go to the other end.
 * - **Its name:** the reserved **Link** label style, restylable and renamable but not deletable,
 *   which a world gains as it gains the Tunnel styles: once it holds an Underground map (ensure).
 */
export const LinkStyles = Object.freeze({
    /** The reserved label style links' names are drawn in (Sub B2b3b). */
    LABEL_ID: LABEL_SEED.id,

    /** Whether a label style is the links' (Sub B2b3b). */
    isLabel(style) {
        return style?.id === LABEL_SEED.id;
    },

    /** The links' label style as the world holds it, else its seed (with its name). */
    labelOf(app) {
        const style = (app?.uiState?.customLabelStyles ?? []).find((each) => each.id === LABEL_SEED.id);
        if (style) return style;
        const { nameKey, ...fields } = LABEL_SEED;
        return { ...fields, name: platform.i18n.localize(nameKey) };
    },

    /**
     * How a link is drawn: its icon's path, colour and size. With a direction ("down" or "up"),
     * the arrow for it; without, Swap vertical circle, for links in general.
     */
    look(direction = null) {
        const icon = direction === "down" ? LOOK.DOWN.path : direction === "up" ? LOOK.UP.path : LOOK.ICON;
        return { path: `modules/${FILRODENSWMB.ID}/${icon}`, color: LOOK.COLOR, scale: LOOK.SCALE };
    },

    /** The way a link leads from a map (B2b3d): "down" from its upper end, else "up". */
    direction(link, mapId) {
        return link?.upper === mapId ? "down" : "up";
    },

    /** The interface icon (fwmb-icon--…) for a link's direction from a map. */
    iconOf(link, mapId) {
        return LinkStyles.direction(link, mapId) === "down" ? LOOK.DOWN.icon : LOOK.UP.icon;
    },

    /**
     * Adds the Link label style to a world holding an Underground map that lacks it, and takes
     * away the Link pin style B2b3 gave such a world (never a pin's: links have a look of their
     * own since B2b3b). Not on a held regional world, whose styles are its parent's.
     * @returns {boolean} Whether a style was added or taken away.
     */
    ensure(app) {
        if (!app?.uiState || app.world?.held) return false;
        let changed = false;
        const pins = app.uiState.customPinStyles;
        if (Array.isArray(pins) && pins.some((style) => style.tier === RETIRED_PIN_TIER)) {
            app.uiState.customPinStyles = pins.filter((style) => style.tier !== RETIRED_PIN_TIER);
            changed = true;
        }
        if (!(app.underground?.maps?.length > 0)) return changed;
        if (Array.isArray(app.uiState.customLabelStyles) && !app.uiState.customLabelStyles.some((style) => style.id === LABEL_SEED.id)) {
            const { nameKey, ...fields } = LABEL_SEED;
            app.uiState.customLabelStyles.push({ ...fields, name: platform.i18n.localize(nameKey) });
            changed = true;
        }
        return changed;
    },
});
