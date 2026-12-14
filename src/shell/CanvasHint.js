/**
 * The hint over the canvas (FA5b, call 23): one look and one place on every map, a settlement
 * map's included, at the canvas's bottom start. Each studio works out its own items (the World
 * studio's CanvasHints from its tools and modes, the Local studio's LocalController from its rail
 * tool) and hands them here to be drawn: one item to a line (2.16), the map's own actions in the
 * normal ink, movement muted.
 *
 * Built here, in the DOM, rather than from a template: the hint changes as the pointer picks up or
 * lets go of an item, so it is written at once, never after a render. Its look is the stylesheet's
 * `.fwmb-map-hint`.
 */
export const CanvasHint = Object.freeze({
    /**
     * Whether the window's main pointer is a finger: no hovering pointer and a coarse one. A
     * laptop with a touch screen and a mouse or trackpad keeps the mouse's wording.
     * @param {Window} [view]
     * @returns {boolean}
     */
    isTouchScreen(view = globalThis) {
        return !!view.matchMedia?.("(hover: none) and (pointer: coarse)")?.matches;
    },

    /**
     * Fills the hint element with one element per action, in order. Text is set with textContent,
     * never as HTML, so a translation containing markup characters is shown as written.
     * @param {HTMLElement} element - The `.fwmb-map-hint` element.
     * @param {{key: string, more: boolean}[]} items - Each action's string key, and whether it is
     *     movement (muted).
     * @param {(key: string) => string} localize
     */
    render(element, items, localize) {
        const doc = element.ownerDocument;
        element.replaceChildren(
            ...items.map((item) => {
                const line = doc.createElement("span");
                line.className = item.more ? "fwmb-map-hint-item fwmb-more" : "fwmb-map-hint-item";
                line.textContent = localize(item.key);
                return line;
            }),
        );
    },
});
