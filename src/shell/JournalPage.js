/**
 * A map's readable page in Foundry's journal, one shape for every map type (FA4b, §5 of its plan):
 * a title and a lede line, then sections, each a table of labels and values or a list, rendered by
 * the shell's partial (templates/shell/parts/journal-page.hbs) in the look the Surface map's page
 * had. The World studio builds its maps' pages (MapPages) and the Local studio its settlement
 * maps' on it. The web keeps no journal, but renders the same page (its tests read it).
 *
 * A page is `{name, title, lede, sections}`; a section is made by `table` or `list`. Every text is
 * written by the caller, its figures through Measure, so a page reads as the studio does.
 */
import { platform } from "../platform/index.js";

/** The page's template, rendered by path (Foundry preloads it with the others). */
export const JOURNAL_PAGE_TEMPLATE = "modules/filrodens-world-map-builder/templates/shell/parts/journal-page.hbs";

/** A value a table has nothing to show for. */
const blank = (value) => value === null || value === undefined || value === "";

export const JournalPage = Object.freeze({
    /**
     * A section that is a table: each row a label then its values (a string, or `{text, mono,
     * swatch}` for a value in a fixed-width font or with a colour swatch). A row whose values are
     * all blank is left out; a table left with no rows shows `empty` in their place.
     * @param {string} title
     * @param {Array<Array<string|{text: string, mono?: boolean, swatch?: string}>>} rows
     * @param {{columns?: string[], empty?: string}} [options] - Its column headings (a Property
     *     and a Value by default) and the line it shows with no rows.
     * @returns {{title: string, columns: string[], rows: object[][], empty: string}}
     */
    table(title, rows, { columns = null, empty = "" } = {}) {
        const { i18n } = platform;
        const cell = (value) => (value && typeof value === "object" ? { text: String(value.text ?? ""), ...(value.mono ? { mono: true } : {}), ...(value.swatch ? { swatch: value.swatch } : {}) } : { text: blank(value) ? "" : String(value) });
        const kept = (rows ?? []).filter((row) => Array.isArray(row) && row.slice(1).some((value) => !blank(value && typeof value === "object" ? value.text : value)));
        return {
            title,
            columns: columns ?? [i18n.localize("FILRODENSWMB.JOURNAL.Property"), i18n.localize("FILRODENSWMB.JOURNAL.Value")],
            rows: kept.map((row) => row.map(cell)),
            empty,
        };
    },

    /**
     * A section that is a list of lines (Links on this map); none, no section.
     * @param {string} title
     * @param {string[]} lines
     * @returns {{title: string, list: string[]}|null}
     */
    list(title, lines) {
        const kept = (lines ?? []).filter((line) => !blank(line)).map(String);
        return kept.length ? { title, list: kept } : null;
    },

    /**
     * The page as a store writes it: its name and its HTML.
     * @param {{name: string, title?: string, lede?: string, sections?: Array<object|null>}} page
     * @returns {Promise<{name: string, html: string}>}
     */
    async render(page) {
        const sections = (page.sections ?? []).filter(Boolean);
        const html = platform.templates?.render ? await platform.templates.render(JOURNAL_PAGE_TEMPLATE, { title: page.title ?? page.name, lede: page.lede ?? "", sections }) : "";
        return { name: page.name, html };
    },
});
