import { FILRODENSWMB } from "../../../config.js";
import { Inspector } from "./Inspector.js";
import { RuleEditorDialog } from "./RuleEditorDialog.js";
import { WorldEditors } from "./WorldEditors.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { Sanitize } from "../../../kernel/data/Sanitize.js";
import { platform } from "../../../platform/index.js";
import { typed } from "../data/MapRules.js";
import { UNDERGROUND_AXES, UNDERGROUND_AXIS_LABELS, UNDERGROUND_WHERE, UndergroundBiomes } from "../layers/UndergroundBiomes.js";

/** Each place's name in the inspector's choice. */
const WHERE_LABELS = Object.freeze({ floor: "FILRODENSWMB.UI.UndergroundWhereFloor", shore: "FILRODENSWMB.UI.UndergroundWhereShore" });

const TEMPLATE = "modules/filrodens-world-map-builder/templates/world/parts/inspector-underground-biome.hbs";

/** A range as the table shows it: "0.2–0.6", or "any" over the whole axis. */
const rangeText = (segment) => {
    const [min, max] = segment;
    return min <= 0 && max >= 1 ? null : `${Math.round(min * 100) / 100}–${Math.round(max * 100) / 100}`;
};

/**
 * World › Biomes' Underground group (Sub B2b2; board Sb7b): the world's underground biome table,
 * which every Underground map's floor is read against (see UndergroundBiomes), and its biomes in the
 * inspector.
 *
 * - **The table:** a row a biome in the order they are tried, the world's own first, then the
 *   built-in ones: its colour and name, its kind, where it lies, and its rules in short.
 * - **A built-in biome:** its colour, the one thing of it the world changes, kept in
 *   `undergroundBiomeColors`; where it lies and its rules read only.
 * - **A biome of the world's own:** its name, colour and where it lies, and Delete; its rules in
 *   the rule editor (see RuleEditorDialog.openUnderground). The numbers the run reads of it (food,
 *   cover, travel) come with B3.
 *
 * The biomes are the world's, so a change is not an undo step of the map: Revert changes puts them
 * back (see WorldEditors). Each change replaces the world's list or colours, so an Underground map
 * in view reads its floor again (UndergroundMap.biomeTable keys on them).
 */
export class UndergroundBiomeEditor {
    /** The map tools that read the underground biomes, for the table's Read by: the Biomes tool, which paints them (Sub B2b4), and Inspect. */
    static READ_BY = Object.freeze(["undergroundBiomes", "inspect"]);

    /** A world's own underground biome by its id, or null. */
    static find(app, id) {
        return (app.uiState.undergroundBiomes ?? []).find((biome) => biome.id === Number(id)) ?? null;
    }

    /** A built-in underground biome by its key, as the inspector shows it, or null. */
    static builtIn(app, key) {
        const row = FILRODENSWMB.UNDERGROUND.BIOMES.find((biome) => biome.key === key);
        if (!row) return null;
        const rgb = app.uiState.undergroundBiomeColors?.[key];
        return { key, name: platform.i18n.localize(row.label), hex: rgb ? ColorMath.rgbToHex(rgb) : row.colour, where: UndergroundBiomeEditor.whereText(row), rules: UndergroundBiomeEditor.rulesText(row.rules) };
    }

    static open(app, id, options) {
        return Inspector.open(app, this.KIND, { id: Number(id) }, options);
    }

    static openBuiltIn(app, key, options) {
        return Inspector.open(app, this.BUILT_IN, { key: String(key ?? "") }, options);
    }

    static KIND = Object.freeze({
        id: "undergroundBiome",
        template: TEMPLATE,
        find: (app, { id }) => UndergroundBiomeEditor.find(app, id),
        header: (_app, biome) => ({ title: biome.name, subtitle: platform.i18n.localize("FILRODENSWMB.UI.InspectorSubtitleUndergroundBiome"), swatch: ColorMath.rgbToHex(biome.color) }),
        context: (app, biome) => ({
            biome: { ...biome, hex: ColorMath.rgbToHex(biome.color), rules: UndergroundBiomeEditor.rulesText(biome.rules) },
            custom: true,
            readOnly: WorldEditors.readOnly(app),
            palette: FILRODENSWMB.LABELS?.PRESETS || [],
            places: UNDERGROUND_WHERE.map((value) => ({ value, label: WHERE_LABELS[value], selected: value === biome.where })),
        }),
        apply: (app, biome, _ref, form) => UndergroundBiomeEditor.#apply(app, biome, form.elements),
        // The inspector's own action, as the surface biomes' (a [data-action] in a dialogue is not taken)
        actions: {
            rules: (app) => RuleEditorDialog.openUnderground(app),
            delete: (app, biome) => UndergroundBiomeEditor.delete(app, biome.id),
        },
    });

    static BUILT_IN = Object.freeze({
        id: "builtInUndergroundBiome",
        template: TEMPLATE,
        find: (app, { key }) => UndergroundBiomeEditor.builtIn(app, key),
        header: (_app, biome) => ({ title: biome.name, subtitle: platform.i18n.localize("FILRODENSWMB.UI.InspectorSubtitleBuiltInUndergroundBiome"), swatch: biome.hex }),
        context: (app, biome) => ({ biome, custom: false, readOnly: WorldEditors.readOnly(app), palette: FILRODENSWMB.LABELS?.PRESETS || [] }),
        apply: (app, biome, _ref, form) => UndergroundBiomeEditor.#applyBuiltIn(app, biome, form.elements),
        actions: {},
    });

    /** Where a biome lies, in words: on the dry floor, on a shore, or beside a dark lake or the underground sea. */
    static whereText(row) {
        const { i18n } = platform;
        if (row.where === "shore" && row.beside) return i18n.localize(row.beside === "sea" ? "FILRODENSWMB.UI.UndergroundWhereSeaShore" : "FILRODENSWMB.UI.UndergroundWhereLakeShore");
        return i18n.localize(row.where === "shore" ? "FILRODENSWMB.UI.UndergroundWhereShore" : "FILRODENSWMB.UI.UndergroundWhereFloor");
    }

    /**
     * A biome's rules in short, a line a rule: each axis it narrows, with its ranges ("Depth
     * 0.4–1, Wetness 0.6–1"); "anywhere it lies" for a rule narrowing none; "none" with no rules.
     * @returns {string[]}
     */
    static rulesText(rules) {
        const { i18n } = platform;
        if (!Array.isArray(rules) || !rules.length) return [i18n.localize("FILRODENSWMB.UI.UndergroundRulesNone")];
        return rules.map((rule) => {
            const parts = UNDERGROUND_AXES.flatMap((axis) => {
                const ranges = (rule?.[axis] ?? []).map(rangeText);
                if (!ranges.length || ranges.includes(null)) return [];
                return [`${i18n.localize(UNDERGROUND_AXIS_LABELS[axis])} ${ranges.join(", ")}`];
            });
            return parts.length ? parts.join("; ") : i18n.localize("FILRODENSWMB.UI.UndergroundRulesAnywhere");
        });
    }

    /**
     * The Underground group's table: a row a biome in the order they are tried.
     * @returns {{rows: object[], count: string}}
     */
    static table(app) {
        const { i18n } = platform;
        const shownNow = Inspector.current(app);
        const table = UndergroundBiomes.table({ custom: app.uiState.undergroundBiomes ?? [], colors: app.uiState.undergroundBiomeColors ?? {} });
        const builtInKind = i18n.localize("FILRODENSWMB.UI.BiomeKindBuiltIn");
        const customKind = i18n.localize("FILRODENSWMB.UI.BiomeKindCustom");
        const rows = table.map((row) => ({
            key: row.key,
            id: row.id ?? null,
            isCustom: row.custom,
            name: row.custom ? row.name : i18n.localize(row.label),
            hex: row.colour,
            kind: row.custom ? customKind : builtInKind,
            where: UndergroundBiomeEditor.whereText(row),
            // The surface table's mark for a biome of the world's own with rules (its rules in the inspector and the rule editor)
            hasRules: row.custom && row.rules.length > 0,
            selected: row.custom ? shownNow?.kind === UndergroundBiomeEditor.KIND && shownNow.ref.id === row.id : shownNow?.kind === UndergroundBiomeEditor.BUILT_IN && shownNow.ref.key === row.key,
        }));
        const custom = rows.filter((row) => row.isCustom).length;
        return { rows, count: i18n.format("FILRODENSWMB.UI.BiomeTableCount", { builtIn: rows.length - custom, custom }), full: custom >= FILRODENSWMB.UNDERGROUND.MAX_CUSTOM_BIOMES };
    }

    /** A built-in biome's colour, as the world's. */
    static #applyBuiltIn(app, biome, elements) {
        const hex = elements.undergroundBiomeColor?.value;
        if (!hex || hex.toLowerCase() === biome.hex.toLowerCase() || WorldEditors.readOnly(app)) return false;
        app.uiState.undergroundBiomeColors = { ...(app.uiState.undergroundBiomeColors ?? {}), [biome.key]: ColorMath.hexToRgb(hex) };
        UndergroundBiomeEditor.#redraw(app);
        return true;
    }

    /** A biome of the world's own: its name, colour and where it lies, checked as an import is (see MapRules.typed). */
    static #apply(app, biome, elements) {
        if (WorldEditors.readOnly(app)) return false;
        const values = typed(
            "undergroundBiome",
            {
                name: elements.undergroundBiomeName?.value.trim() || biome.name,
                color: ColorMath.hexToRgb(elements.undergroundBiomeColor?.value ?? ColorMath.rgbToHex(biome.color)),
                where: elements.undergroundBiomeWhere?.value ?? biome.where,
            },
            biome,
        );
        const next = { ...biome, ...values };
        if (JSON.stringify(next) === JSON.stringify(biome)) return false;
        app.uiState.undergroundBiomes = (app.uiState.undergroundBiomes ?? []).map((each) => (each.id === biome.id ? next : each));
        UndergroundBiomeEditor.#redraw(app);
        return true;
    }

    /** After a change: the Underground map in view reads its floor again, and the page is drawn again. */
    static #redraw(app) {
        app.undergroundChanged?.();
        app.view?.render(["context"]);
        app.markDirty();
    }

    /** The next free id, never one in use (an id is a floor's key, `u<id>`, so a deleted biome's may be reused once nothing names it). */
    static #nextId(app) {
        const taken = new Set((app.uiState.undergroundBiomes ?? []).map((biome) => biome.id));
        for (let id = 1; id <= FILRODENSWMB.UNDERGROUND.MAX_CUSTOM_BIOMES; id++) if (!taken.has(id)) return id;
        return null;
    }

    /**
     * Adds an underground biome of the world's own and opens it in the inspector. It has no rules,
     * so it lies nowhere until the rule editor gives it some, or a cavern takes it as its floor.
     * @returns {Promise<number|null>} Its id, or null at the most a world holds.
     */
    static async add(app) {
        if (WorldEditors.readOnly(app)) return null;
        const id = UndergroundBiomeEditor.#nextId(app);
        if (id === null) return null;
        const name = platform.i18n.format("FILRODENSWMB.UI.NewUndergroundBiomeName", { number: (app.uiState.undergroundBiomes ?? []).length + 1 });
        app.uiState.undergroundBiomes = [...(app.uiState.undergroundBiomes ?? []), { id, name, color: [128, 128, 128], where: "floor", rules: [] }];
        UndergroundBiomeEditor.#redraw(app);
        await UndergroundBiomeEditor.open(app, id);
        return id;
    }

    /**
     * Deletes an underground biome of the world's own, after asking. A cavern whose floor named it
     * takes its biomes from the table again (its `floor` names no biome; see UndergroundFloor).
     * @returns {Promise<boolean>}
     */
    static async delete(app, id) {
        const biome = UndergroundBiomeEditor.find(app, id);
        if (!biome || WorldEditors.readOnly(app)) return false;
        const confirmed = await platform.dialogs.confirm({
            title: platform.i18n.localize("FILRODENSWMB.UI.Warning"),
            content: `<p>${Sanitize.escapeHtml(platform.i18n.localize("FILRODENSWMB.UI.DeleteUndergroundBiomeConfirm"))}</p>`,
            confirmLabel: platform.i18n.localize("FILRODENSWMB.UI.Delete"),
        });
        if (!confirmed) return false;
        app.uiState.undergroundBiomes = (app.uiState.undergroundBiomes ?? []).filter((each) => each.id !== biome.id);
        if (Inspector.shows(app, "undergroundBiome", biome.id)) Inspector.close(app);
        UndergroundBiomeEditor.#redraw(app);
        return true;
    }
}
