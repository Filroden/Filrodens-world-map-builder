/**
 * Show › Mines (U-surface; Ken, 2026-11-30): the map shows that a settlement works a mine with a
 * small mineshaft beside its pin, surface and underground places alike. A mine of its own has its
 * own pin, so it has no mark.
 *
 * A mark shows only where its deposit would be drawn under the Visibility filters (the canvas's
 * own rule, isDrawn), so a place working a GM-only or hidden deposit shows no mark to players while
 * the place itself stays visible (U0's §3, answer 5); a deposit removed from the Geology map since
 * the run is drawn nowhere, so it is marked nowhere. The canvas draws it with the pin (see
 * StudioCanvas.renderInfrastructure), only where the pin itself is drawn, and Show's Mines switches
 * them all.
 */
export class MineMarks {
    /**
     * The mine a pin's place works, from its run's figures (a generated pin's, or a seat's), or null.
     * @param {object} pin
     * @returns {{kind: string, deposit: string, richness: number, stopes: number, households: number}|null}
     */
    static mineOf(pin) {
        if (pin?.generated?.kind === "mine") return null;
        return pin?.generated?.mine ?? pin?.modelled?.mine ?? null;
    }

    /**
     * Whether a pin's mine is marked on the map now: it works one, and that deposit would be drawn.
     * @param {object} app - The studio (its Geology map and canvas).
     * @param {object} pin
     * @returns {boolean}
     */
    static marked(app, pin) {
        const mine = this.mineOf(pin);
        if (!mine) return false;
        const deposit = app.geology?.deposit?.(mine.deposit) ?? null;
        if (!deposit) return false;
        return app.canvasEngine?.isDrawn ? app.canvasEngine.isDrawn(deposit.visibility) : (deposit.visibility ?? "all") === "all";
    }
}
