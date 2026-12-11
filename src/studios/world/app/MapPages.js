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
     * A layer map's Made section: the seed it was made with, and the Surface map it was made from
     * (as it was on a date), and rows of its own (an Underground map's band).
     * @param {{seed?: string, madeAt?: string|null}} file
     * @param {Array<Array<string>>} [more] - Rows of its own.
     * @param {string|null} [unmade] - What it was made from when it has no date (a cut's).
     */
    made(file, more = [], unmade = null) {
        const { i18n } = platform;
        const when = Sanitize.date(file?.madeAt ?? null);
        const madeFrom = when ? i18n.format("FILRODENSWMB.JOURNAL.MadeFromWhen", { when: new Date(when).toLocaleDateString(i18n.lang) }) : unmade;
        return JournalPage.table(i18n.localize("FILRODENSWMB.JOURNAL.SectionMade"), [[i18n.localize("FILRODENSWMB.JOURNAL.Seed"), { text: file?.seed ?? "", mono: true }], [i18n.localize("FILRODENSWMB.JOURNAL.MadeFrom"), madeFrom], ...more]);
    },

    /** A map's links to the maps above and below it (Sub B2b3), a line each; none, no section. */
    links(lines) {
        return JournalPage.list(platform.i18n.localize("FILRODENSWMB.UI.LinksOnThisMap"), lines);
    },
});
