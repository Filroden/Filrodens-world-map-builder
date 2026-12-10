import { platform } from "../../../platform/index.js";

/**
 * Default styles a world lacks, added from their seeds (FA3, FA1's 8.4): the one way a style the
 * module's own content needs comes into the world's label, route or pin styles, so each user of it
 * is a declaration of the seeds it needs. Used by the run (the political levels' and settlement
 * tiers' label styles, the routes' styles by transport and class), the Tunnel styles and the Link
 * label style; B3's places and realms add theirs the same way.
 *
 * A seed is a default style as the config holds it: its fields, its `id`, and its name as a
 * localisation key (`nameKey`), named in the user's language when it is added. A style the world
 * already has by that id is left as it is (the user's changes kept). A held regional world's
 * styles are its parent's: nothing is added there unless asked (`held: true`).
 *
 * Built apart from PinStyles.ensure, which makes a whole set of pin styles with fresh ids, one per
 * tier, where a world has none: a different act (styles found by tier, not added by id).
 */
export const StyleSeeds = Object.freeze({
    /**
     * Adds the seeds a world's styles lack.
     * @param {object} app
     * @param {object} options
     * @param {"customLabelStyles"|"customRouteStyles"|"customPinStyles"} options.set - The world's style list.
     * @param {Iterable<{id: string, nameKey?: string}>} options.seeds
     * @param {boolean} [options.held] - Add on a held regional world too (the run's own, which is never run there).
     * @returns {{styles: Map<string, object>, added: boolean}} Each seed's style in the world, by id, and whether any was added.
     */
    ensure(app, { set, seeds, held = true }) {
        const styles = new Map();
        if (!app?.uiState || (!held && app.world?.held)) return { styles, added: false };
        app.uiState[set] ??= [];
        const list = app.uiState[set];
        let added = false;
        for (const seed of seeds) {
            let style = list.find((each) => each.id === seed.id);
            if (!style) {
                const { nameKey, ...fields } = seed;
                style = { ...fields, name: platform.i18n.localize(nameKey) };
                list.push(style);
                added = true;
            }
            styles.set(seed.id, style);
        }
        return { styles, added };
    },
});
