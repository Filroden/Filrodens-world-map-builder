import { platform } from "../../../platform/index.js";
import { FILRODENSWMB } from "../../../config.js";

/** The Tunnel styles' ids by tunnel class, and the seed each starts from (see ROUTES.DEFAULT_STYLES). */
const IDS = FILRODENSWMB.ROUTES.TUNNEL_STYLES;
const FLOODED = FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE;
const RESERVED = Object.freeze([...Object.values(IDS), FLOODED]);
const SEEDS = new Map(FILRODENSWMB.ROUTES.DEFAULT_STYLES.filter((style) => RESERVED.includes(style.id)).map((style) => [style.id, style]));

/** The fields of a route style an Underground map draws its tunnels with. */
const lineOf = (style) => ({ color: style.color, thickness: Number(style.thickness) > 0 ? Number(style.thickness) : 1, style: style.style ?? "solid", outline: style.outline !== false });

/**
 * The reserved Tunnel styles (Sub B2a2b2b2): the world's route styles every Underground map
 * draws its tunnels with, **Main tunnel** for main tunnels and **Side tunnel** for side ones. They
 * sit with the world's other reserved styles in Styles and icons, restylable and renamable but
 * not deletable, and restyling one sets how every tunnel of its class is drawn (plan §3). Their
 * transport is fixed (`tunnel`), so the Surface map's routes are never offered them.
 *
 * A world gains them as its other route styles were gained: a new world starts with them (they
 * are among ROUTES.DEFAULT_STYLES), and a world that holds an Underground map but lacks one gets
 * it from its seed (ensure), as Generate adds a route style it needs. A world with no Underground
 * map, saved before this step, is left as it was. Until a style is there, tunnels are drawn with
 * its seed's look, so they are never left undrawn.
 */
export const TunnelStyles = Object.freeze({
    /** The styles' ids by tunnel class (`main`, `side`). */
    IDS,

    /** Whether a route style is one of the Tunnel styles. */
    is(id) {
        return SEEDS.has(id);
    },

    /** The Flooded tunnel style's id (Sub B2b1). */
    FLOODED,

    /** Whether a style is the Flooded tunnel style. */
    isFlooded(id) {
        return id === FLOODED;
    },

    /**
     * A tunnel's line (Sub B2b1): its style's (the world's, or the seed while the world has none),
     * else its own colour, thickness, stroke and outline.
     * @param {object} app
     * @param {object} route
     * @returns {{color: string, thickness: number, style: string, outline: boolean}}
     */
    lineOf(app, route) {
        const id = route?.quickStyle;
        const style = id ? ((app?.uiState?.customRouteStyles ?? []).find((each) => each.id === id) ?? SEEDS.get(id)) : null;
        return lineOf(style ?? route ?? SEEDS.get(IDS.side));
    },

    /** The tunnel class a Tunnel style is for, or null. */
    classOf(id) {
        return Object.keys(IDS).find((key) => IDS[key] === id) ?? null;
    },

    /**
     * The line each class of tunnel is drawn with: the world's Tunnel style, or its seed while the
     * world has none.
     * @param {object} app
     * @returns {{main: {color: string, thickness: number, style: string, outline: boolean}, side: object}}
     */
    lines(app) {
        const styles = app?.uiState?.customRouteStyles ?? [];
        const line = (id) => lineOf(styles.find((style) => style.id === id) ?? SEEDS.get(id));
        return { main: line(IDS.main), side: line(IDS.side) };
    },

    /**
     * The style a tunnel is drawn in, as the world holds it (or its seed): its quick style (its
     * class's Tunnel style, Flooded tunnel by the band's water, or one the reader gave it), else its
     * class's.
     * @param {object} app
     * @param {object} route
     * @returns {object}
     */
    ofRoute(app, route) {
        const id = route?.quickStyle;
        const style = id ? ((app?.uiState?.customRouteStyles ?? []).find((each) => each.id === id) ?? (SEEDS.has(id) ? { ...SEEDS.get(id), name: platform.i18n.localize(SEEDS.get(id).nameKey) } : null)) : null;
        return style ?? TunnelStyles.of(app, route?.class === "main" ? "main" : "side");
    },

    /** A tunnel's style, as the world holds it (or its seed): its name and line. */
    of(app, tunnelClass) {
        const id = IDS[tunnelClass] ?? IDS.side;
        const style = (app?.uiState?.customRouteStyles ?? []).find((each) => each.id === id);
        return style ?? { ...SEEDS.get(id), name: platform.i18n.localize(SEEDS.get(id).nameKey) };
    },

    /**
     * Adds the Tunnel styles a world holding an Underground map lacks, from their seeds. Not on a
     * held regional world, whose styles are its parent's (and its carried maps are drawn with the
     * seeds until the parent has them). The world isn't marked changed: as with the water route
     * styles' refresh, it is done again on every opening until the world is saved.
     * @param {object} app
     * @returns {boolean} Whether a style was added.
     */
    ensure(app) {
        if (!app?.uiState || app.world?.held || !(app.underground?.maps?.length > 0)) return false;
        app.uiState.customRouteStyles ??= [];
        const styles = app.uiState.customRouteStyles;
        let added = false;
        for (const [id, seed] of SEEDS) {
            if (styles.some((style) => style.id === id)) continue;
            const { nameKey, ...fields } = seed;
            styles.push({ ...fields, name: platform.i18n.localize(nameKey) });
            added = true;
        }
        return added;
    },

    /** How many tunnels a style draws, over the world's Underground maps (its usage count; Sub B2b1: by each tunnel's style). */
    usageCount(app, id) {
        let count = 0;
        for (const map of app?.underground?.made ?? []) for (const route of map.routes ?? []) if (route.quickStyle === id) count++;
        return count;
    },
});
