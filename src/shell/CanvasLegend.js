import { platform } from "../platform/index.js";

/**
 * The thematic legend over the canvas (FA4d, 11.6): one look and one place on every map with
 * thematic views, at the canvas's top start under the information bar, a settlement map's
 * household views included. Each legend is its title (an Out of date chip by it while the run it
 * reads is out of date, FA4a), the fold button, its body and a note; the views hand it their
 * keys (ThematicView the World studio's layers and lines, HouseholdsView a settlement map's).
 *
 * Built here, in the DOM, rather than from a template: a legend is written again as what it shows
 * changes, while the pointer moves its marker, so it is made at once, never after a render.
 *
 * Its look is the stylesheet's `.fwmb-legends` (the box that holds the legends: inside the World
 * studio's information bar, or a box of its own on a settlement map).
 */
export const CanvasLegend = Object.freeze({
    /**
     * One legend.
     * @param {Document} doc
     * @param {object} spec
     * @param {string} spec.id - What it keys (data-legend), as its fold names it.
     * @param {string} spec.title - Its title, in words.
     * @param {boolean} [spec.folded] - Folded to its title (for the session).
     * @param {{action: string, data?: Object<string, string>}|function(): void} spec.fold - Its fold
     *     button's action (the studio's data-action, with its data) or what a click on it does.
     * @param {{kind: string, icon: string, label: string}|null} [spec.chip] - A state chip by the
     *     title (the Out of date mark's look, MapMarks).
     * @param {Node|Node[]} spec.body - What it keys.
     * @param {string|null} [spec.note] - A line under it.
     * @param {Object<string, string>} [spec.data] - The section's own data attributes.
     * @returns {HTMLElement}
     */
    section(doc, { id, title, folded = false, fold, chip = null, body, note = null, data = {} }) {
        const { i18n } = platform;
        const make = maker(doc);
        const section = make("section", `fwmb-legend${folded ? " fwmb-is-folded" : ""}`);
        section.dataset.legend = id;
        Object.assign(section.dataset, data);

        const head = make("div", "fwmb-title");
        const name = make("span", "", title);
        const toggle = make("button", "fwmb-toggle");
        toggle.type = "button";
        if (typeof fold === "function") toggle.addEventListener("click", fold);
        else if (fold?.action) {
            toggle.dataset.action = fold.action;
            Object.assign(toggle.dataset, fold.data ?? {});
        }
        toggle.setAttribute("aria-expanded", String(!folded));
        const label = i18n.localize(folded ? "FILRODENSWMB.UI.ThematicLegendShow" : "FILRODENSWMB.UI.ThematicLegendHide");
        toggle.setAttribute("aria-label", label);
        toggle.dataset.tooltip = label;
        // One arrow, turned by the stylesheet while the legend is folded
        const arrow = make("span", "fwmb-icon fwmb-icon--arrow-drop-down");
        arrow.setAttribute("aria-hidden", "true");
        toggle.append(arrow);
        if (chip) {
            const mark = make("span", `fwmb-state-mark fwmb-state-mark--${chip.kind}`);
            const icon = make("span", `fwmb-icon fwmb-icon--${chip.icon}`);
            icon.setAttribute("aria-hidden", "true");
            mark.append(icon, chip.label);
            head.append(name, mark, toggle);
        } else head.append(name, toggle);

        section.append(head, ...(Array.isArray(body) ? body : [body]));
        if (note) section.append(make("p", "fwmb-legend-note", note));
        return section;
    },

    /**
     * A key of swatches, two to a row, and its unit under them: a class legend (the cultures, a
     * household view's steps). Each item may carry its own data attributes (the one under the
     * pointer marked by them).
     * @param {Document} doc
     * @param {{colour: string, label: string, data?: Object<string, string>}[]} items
     * @param {string|null} [unit]
     * @returns {HTMLElement}
     */
    swatches(doc, items, unit = null) {
        const make = maker(doc);
        const wrapper = make("div", "fwmb-legend-classes");
        const list = make("div", "fwmb-classes");
        for (const item of items) {
            const entry = make("span");
            Object.assign(entry.dataset, item.data ?? {});
            const swatch = make("i");
            swatch.style.setProperty("--swatch", item.colour);
            entry.append(swatch, doc.createTextNode(item.label));
            entry.title = item.label;
            list.append(entry);
        }
        wrapper.append(list);
        if (unit) wrapper.append(make("div", "fwmb-ramp-unit", unit));
        return wrapper;
    },

    /**
     * The legends' own box on a surface with no information bar (a settlement map's): made at its
     * top start the first time, and kept.
     * @param {HTMLElement} surface
     * @returns {HTMLElement}
     */
    placeOn(surface) {
        let box = surface.querySelector(":scope > .fwmb-legends");
        if (!box) {
            box = surface.ownerDocument.createElement("div");
            box.className = "fwmb-map-overlay fwmb-legends fwmb-legends--own";
            surface.append(box);
        }
        return box;
    },
});

/** Makes elements with a class and their text. */
function maker(doc) {
    return (tag, className, text) => {
        const element = doc.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    };
}
