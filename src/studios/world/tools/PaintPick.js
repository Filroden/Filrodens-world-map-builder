import { platform } from "../../../platform/index.js";

/**
 * The paint tools' **Pick from the map** button (FA5b, Ken's test 19): Alt+click picks what is
 * painted from under the pointer, but a utility on the computer may take Alt+click for itself (on
 * Windows, PowerToys moves the window), and touch has no Alt. So each painting bar that picks (the
 * Surface map's Biomes, Rock and deposits' Paint, an Underground map's Biomes) has a button that
 * arms the pick: the next click on the map picks, as Alt+click does, and the button lets go. It is
 * let go too when the tool changes, and pressing it again lets go without picking. Never saved.
 */
export class PaintPick {
    /**
     * The button's context for the shared paint bar (toolbar-shared-paint.hbs), or null where the
     * mode doesn't pick (erasing).
     * @param {object} app
     * @param {boolean} can - Whether this mode picks.
     * @param {string} hint - The tooltip's key (what the next click takes).
     */
    static bar(app, can, hint) {
        if (!can) return null;
        const { localize } = platform.i18n;
        return { pressed: PaintPick.armed(app), label: localize("FILRODENSWMB.UI.PickFromMap"), tooltip: localize(hint) };
    }

    /** Whether the next click picks. */
    static armed(app) {
        return app.uiState?.pickArmed === true;
    }

    /** The button pressed: armed, or let go when it was. */
    static toggle(app) {
        app.uiState.pickArmed = !PaintPick.armed(app);
        app.view?.render(["editToolbar"]);
    }

    /** Let go (a pick made, the tool changed); redraws the bar only if it was armed. */
    static clear(app, { render = true } = {}) {
        if (!PaintPick.armed(app)) return;
        app.uiState.pickArmed = false;
        if (render) app.view?.render(["editToolbar"]);
    }

    /**
     * Whether a press picks: Alt held, or the button armed. Using the armed pick lets it go.
     * @param {object} app
     * @param {object} [event]
     */
    static takes(app, event) {
        if (event?.altKey) return true;
        if (!PaintPick.armed(app)) return false;
        PaintPick.clear(app);
        return true;
    }
}
