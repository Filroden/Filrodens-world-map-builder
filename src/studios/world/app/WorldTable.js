/**
 * One world table (FA5b; FA1 9.2, the visual audit's 1.17 to 1.21 and 4.23; the WorldPage card):
 * every table on the world's pages (Ages and events, Cultures, Biomes, Rocks and deposits, Styles
 * and icons) is drawn by `templates/world/parts/world-table.hbs` from a description this class
 * makes, so the rows, their actions, the group header rows, the add act, the counts and the
 * columns are built once.
 *
 * - **Columns** are declared once per table (`column`); a table that shares columns with another
 *   on its page names the same `widths` set, so the shared columns line up (Biomes' two tables).
 *   The last column holds the row actions when any row has them.
 * - **Groups** (`group`): a table built from groups (the world's own entries and the built-in
 *   ones; rock types and deposit types; pin, route, region and label styles) draws a header row
 *   for each, with its name, its count and, at its end, the act that adds to it (Ken, 2026-12-13,
 *   FA5 plan §10, 3). A grouped table shows its header even while it has one group. A table with
 *   no groups (Ages, Cultures) is one group with no header; its count and add are the section's.
 * - **Order** (`ownFirst`): a table the user orders keeps it; any other shows the world's own
 *   entries first, then the rest, each sorted by name. Display order only.
 * - **Rows**: cells by kind (`name`, `badge`, `text`, `num`, `used`), a row's actions always shown
 *   (`actions`; a row's delete the Subtle `fwmb-btn--row-delete`, an action a row lacks kept as a
 *   slot so the icons line up; Ken's call 1), and a naming row while an entry is named.
 *
 * The page scrolls, never a box inside it (Ken's call 10).
 */
export class WorldTable {
    /** Names compared as a reader would: case and accents aside, numbers by value. */
    static byName = (a, b) => String(a?.name ?? "").localeCompare(String(b?.name ?? ""), undefined, { numeric: true, sensitivity: "base" });

    /**
     * The world's own entries first, then the rest, each sorted by name.
     * @param {Array<object>} rows
     * @param {function(object): boolean} isOwn
     * @returns {{own: Array<object>, rest: Array<object>}}
     */
    static ownFirst(rows, isOwn) {
        const own = rows.filter((row) => isOwn(row)).sort(WorldTable.byName);
        const rest = rows.filter((row) => !isOwn(row)).sort(WorldTable.byName);
        return { own, rest };
    }

    /**
     * A column.
     * @param {string} label - Its localisation key.
     * @param {object} [options]
     * @param {boolean} [options.num] - Figures, end-aligned in the readout face.
     * @param {string} [options.hint] - A tooltip's localisation key.
     * @param {string} [options.width] - A shared width's name (`fwmb-col--<width>`).
     */
    static column(label, { num = false, hint = null, width = null } = {}) {
        return { label, num, hint, width };
    }

    /**
     * A group of rows.
     * @param {object} options
     * @param {string|null} [options.title] - Its header's localisation key; none draws no header.
     * @param {number|null} [options.count] - Its count, shown in its header.
     * @param {object|null} [options.add] - The act that adds to it: `{action, label, data, disabled, tooltip}`.
     * @param {Array<object>} options.rows - Entries, naming rows and notes (`{note}`, what an empty group says).
     * @param {object} [options.data] - The group's own data attributes (`{"style-list": "Pin"}`).
     */
    static group({ title = null, count = null, add = null, rows = [], data = null }) {
        return { title, count, hasCount: count !== null && count !== undefined, add, rows, data };
    }

    /**
     * A row's action button; `remove` draws it as the row's delete.
     * @param {string} action
     * @param {string} icon
     * @param {string} label - A localisation key, or a label already localised with `named`.
     * @param {object} [options]
     */
    static action(action, icon, label, { remove = false, disabled = false, data = null, named = false } = {}) {
        return { action, icon, label, remove, disabled, data, named };
    }

    /** An empty place where a row lacks an action its table's other rows have. */
    static slot() {
        return { slot: true };
    }

    /**
     * The table.
     * @param {object} options
     * @param {string} options.label - Its accessible name (a localisation key).
     * @param {Array<object>} options.columns
     * @param {Array<object>} options.groups
     * @param {string|null} [options.widths] - A shared widths set (`fwmb-world-table--<widths>`).
     * @param {object} [options.data] - The table's own data attributes.
     * @returns {object}
     */
    static of({ label, columns, groups, widths = null, data = null }) {
        const actions = groups.some((group) => group.rows.some((row) => row.actions?.length));
        return { label, columns, groups, widths, data, actions, span: columns.length + (actions ? 1 : 0), grouped: groups.some((group) => group.title) };
    }
}
