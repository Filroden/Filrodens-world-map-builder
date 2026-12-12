/**
 * Each map's readable page in Foundry's journal (FA4b, §5 of its plan), built by its type's
 * registration (MapKinds, `page`) and rendered in the shell's one page shape (JournalPage): the
 * map's title and lede, then Made, Holds, its type's own sections, Links on this map and, for the
 * Surface map, Generator settings last. A map a save hands no page keeps the page it has (a map
 * left out, FA2).
 */
import { platform } from "../../../platform/index.js";
import { JournalPage } from "../../../shell/JournalPage.js";
import { Sanitize } from "../../../kernel/data/Sanitize.js";

export const MapPages = Object.freeze({
    /**
     * A map's page as its kind builds it, rendered; null when the kind gives none.
     * @param {object} app - The studio.
     * @param {object} kind - Its registration (MapKinds).
     * @param {*} map - What the kind's `page` reads (its map; the Surface map's data and links).
     * @returns {Promise<{name: string, html: string}|null>}
     */
    async of(app, kind, map) {
        const page = kind.page?.(app, map) ?? null;
        return page ? JournalPage.render(page) : null;
    },

    /**
     * A page with its title and lede alone: a layer map's from a cut or a file, until its first
     * save draws its figures (its file is never read for them before its world opens).
     * @param {string} title
     * @param {string} [lede]
     * @returns {Promise<{name: string, html: string}>}
     */
    bare(title, lede = "") {
        return JournalPage.render({ name: title, title, lede, sections: [] });
    },

    /**
     * One row of what a map was made from or what it holds (FA4c, 5.1): read by its journal page,
     * its Map setup's status and, where `card`, its overview card's Holds line, so the three never
     * disagree (Ken, FA4c §10, 2).
     * @param {string} label
     * @param {string|{text: string, mono?: boolean}} value
     * @param {{card?: boolean}} [options] - Whether its card's Holds line names it.
     * @returns {{label: string, value: *, card: boolean}}
     */
    row(label, value, { card = false } = {}) {
        return { label, value, card };
    },

    /** A row's value as plain text. */
    text(value) {
        return value && typeof value === "object" ? String(value.text ?? "") : String(value ?? "");
    },

    /** Rows as a page's table (see JournalPage.table), under its title. */
    table(title, rows) {
        return JournalPage.table(title, (rows ?? []).map((row) => [row.label, row.value]));
    },

    /** The card's Holds line from the rows it names ("Caverns: 12 · Tunnels: 4 main · 2 side"), or null. */
    cardLine(rows) {
        const named = (rows ?? []).filter((row) => row.card && MapPages.text(row.value));
        return named.length ? named.map((row) => platform.i18n.format("FILRODENSWMB.UI.MapHoldsItem", { label: row.label, value: MapPages.text(row.value) })).join(" · ") : null;
    },

    /** When a map was made from the surface, in words ("12 Dec 2026, 09:14"), or null. */
    when(iso) {
        const at = Sanitize.date(iso ?? null);
        return at ? new Date(at).toLocaleString(platform.i18n.lang, { dateStyle: "medium", timeStyle: "short" }) : null;
    },

    /**
     * A layer map's Made rows: the seed it was made with and the Surface map it was made from (as it
     * was on a date), then rows of its own (an Underground map's band and the reader's own).
     * @param {{seed?: string, madeAt?: string|null}} file
     * @param {Array<object>} [more] - Rows of its own (see row).
     * @param {string|null} [unmade] - What it was made from when it has no date (a cut's).
     */
    made(file, more = [], unmade = null) {
        const { i18n } = platform;
        const when = MapPages.when(file?.madeAt);
        const madeFrom = when ? i18n.format("FILRODENSWMB.JOURNAL.MadeFromWhen", { when }) : unmade;
        return [MapPages.row(i18n.localize("FILRODENSWMB.JOURNAL.Seed"), { text: file?.seed ?? "", mono: true }), MapPages.row(i18n.localize("FILRODENSWMB.JOURNAL.MadeFrom"), madeFrom), ...more];
    },

    /** A layer map's Made and Holds sections from its kind's rows (see `made`, `holds`). */
    status(app, kind, map) {
        const { i18n } = platform;
        return [MapPages.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionMade"), kind.made(app, map)), MapPages.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionHolds"), kind.holds(app, map))];
    },

    /**
     * A layer map's status at the head of its Map setup (world/parts/map-status.hbs): Up to date
     * unless its notice block says otherwise, then its Made and Holds rows as its page shows them.
     * @param {object} app
     * @param {object} kind - Its registration (MapKinds).
     * @param {object} map
     * @param {{ok: boolean, line?: string|null, lineClass?: string, okClass?: string, report?: object|null}} state
     */
    setup(app, kind, map, { ok, line = null, lineClass = "", okClass = "", report = null }) {
        const shown = (rows) => rows.map((row) => ({ label: row.label, value: MapPages.text(row.value), mono: !!row.value?.mono }));
        return { ok, line, lineClass, okClass, report, ids: { made: `${kind.type}MadeFrom`, holds: `${kind.type}Holds` }, made: shown(kind.made(app, map)), holds: shown(kind.holds(app, map)) };
    },

    /** A map's links to the maps above and below it (Sub B2b3), a line each; none, no section. */
    links(lines) {
        return JournalPage.list(platform.i18n.localize("FILRODENSWMB.UI.LinksOnThisMap"), lines);
    },
});
