import { FILRODENSWMB } from "../../../config.js";
import { Inspector } from "./Inspector.js";
import { RuleEditorDialog } from "./RuleEditorDialog.js";
import { WorldEditors } from "./WorldEditors.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { platform } from "../../../platform/index.js";
import { typed } from "../data/MapRules.js";
import { BiomeEditor } from "./BiomeEditor.js";
import { WorldTables } from "./WorldTables.js";
import { UNDERGROUND_AXES, UNDERGROUND_AXIS_LABELS, UNDERGROUND_WHERE, UndergroundBiomes } from "../layers/UndergroundBiomes.js";
import { DeleteWords } from "./DeleteWords.js";

/** Each place's name in the inspector's choice. */
const WHERE_LABELS = Object.freeze({ floor: "FILRODENSWMB.UI.UndergroundWhereFloor", shore: "FILRODENSWMB.UI.UndergroundWhereShore" });

const TEMPLATE = "modules/filrodens-world-map-builder/templates/world/parts/inspector-underground-biome.hbs";

/** A range as the table shows it: "0.2–0.6", or "any" over the whole axis. */
const rangeText = (segment) => {
    const [min, max] = segment;
    return min <= 0 && max >= 1 ? null : `${Math.round(min * 100) / 100}–${Math.round(max * 100) / 100}`;
};

/** The Underground maps' biome table (undergroundBiomes): see BiomeEditor. */
export const UNDERGROUND_BIOMES = Object.freeze({
    stored: "undergroundBiomes",
    inspectorKind: "undergroundBiome",
    // The next free id, never one in use (an id is a floor's key, `u<id>`, so a deleted biome's may be reused once nothing names it)
    nextId: (app) => {
        const taken = new Set((app.uiState.undergroundBiomes ?? []).map((biome) => biome.id));
        for (let id = 1; id <= FILRODENSWMB.UNDERGROUND.MAX_CUSTOM_BIOMES; id++) if (!taken.has(id)) return id;
        return null;
    },
    blank: (_app, number) => ({ name: platform.i18n.format("FILRODENSWMB.UI.NewUndergroundBiomeName", { number }), color: [128, 128, 128], where: "floor", rules: [] }),
    deleteConfirm: "FILRODENSWMB.UI.DeleteUndergroundBiomeConfirm",
    // An Underground map's run reads their numbers through its caverns' fingerprint (UNDERGROUND_INPUTS), so nothing to mark here
    changed: () => {},
    deleted: () => {},
    // The Underground map in view reads its floor again, and the page is drawn again
    redraw: (app) => {
        app.undergroundChanged?.();
        app.view?.render(["context"]);
    },
    open: (app, id) => UndergroundBiomeEditor.open(app, id),
    numbers: FILRODENSWMB.GENERATOR.BIOME_PROPERTIES,
});

/** A number as the table shows it (BiomeEditor's rule). */
const shown = (value) => (Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "–");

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
 *   the rule editor (see RuleEditorDialog.openUnderground), and the built-in biome it behaves like.
 * - **Its numbers** (B3b): what an Underground map's run reads of a biome (the Surface table's
 *   farming, cover, travel and raiders), a built-in one's own, one of the world's own those of the
 *   built-in biome it behaves like, shown in the table and the inspector, read only.
 *
 * The biomes are the world's, so a change is not an undo step of the map: Revert changes puts them
 * back (see WorldEditors). Each change replaces the world's list or colours, so an Underground map
 * in view reads its floor again (UndergroundMap.biomeTable keys on them).
 *
 * Adding, changing and deleting a biome of the world's own are BiomeEditor's, on this table's
 * description (UNDERGROUND_BIOMES; FA3, 9.1): B3 gives it its numbers there, not a copy of the code.
 */
export class UndergroundBiomeEditor {
    /** The map tools that read the underground biomes, for the table's Read by: the Biomes tool, which paints them (Sub B2b4), and Inspect. */
    static READ_BY = Object.freeze(["undergroundBiomes", "inspect"]);

    /** A world's own underground biome by its id, or null. */
    static find(app, id) {
        return BiomeEditor.find(app, id, UNDERGROUND_BIOMES);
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
        // Its delete's words at the inspector's foot (FA5c, see DeleteWords)
        deleteLabel: DeleteWords.undergroundBiome,
        icon: "cave",
        template: TEMPLATE,
        find: (app, { id }) => UndergroundBiomeEditor.find(app, id),
        header: (_app, biome) => ({ title: biome.name, subtitle: platform.i18n.localize("FILRODENSWMB.UI.InspectorSubtitleUndergroundBiome"), swatch: ColorMath.rgbToHex(biome.color) }),
        context: (app, biome) => ({
            biome: { ...biome, hex: ColorMath.rgbToHex(biome.color), rules: UndergroundBiomeEditor.rulesText(biome.rules) },
            custom: true,
            readOnly: WorldEditors.readOnly(app),
            palette: FILRODENSWMB.LABELS?.PRESETS || [],
            places: UNDERGROUND_WHERE.map((value) => ({ value, label: WHERE_LABELS[value], selected: value === biome.where })),
            behaves: UndergroundBiomeEditor.behavesChoices(biome.behavesLike),
            numbers: UndergroundBiomeEditor.numbersOf({ numbers: UndergroundBiomes.numbersOf(UndergroundBiomes.behavesLike(biome)) }),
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
        icon: "cave",
        template: TEMPLATE,
        find: (app, { key }) => UndergroundBiomeEditor.builtIn(app, key),
        header: (_app, biome) => ({ title: biome.name, subtitle: platform.i18n.localize("FILRODENSWMB.UI.InspectorSubtitleBuiltInUndergroundBiome"), swatch: biome.hex }),
        context: (app, biome) => ({ biome, custom: false, readOnly: WorldEditors.readOnly(app), palette: FILRODENSWMB.LABELS?.PRESETS || [], numbers: UndergroundBiomeEditor.numbersOf({ numbers: UndergroundBiomes.numbersOf(biome.key) }) }),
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
            numbers: UndergroundBiomeEditor.numbersOf(row).map((entry) => entry.value),
            behaves: row.custom ? i18n.format("FILRODENSWMB.UI.BiomeBehavesLikeRow", { name: UndergroundBiomeEditor.nameOf(row.behavesLike) }) : null,
            selected: row.custom ? shownNow?.kind === UndergroundBiomeEditor.KIND && shownNow.ref.id === row.id : shownNow?.kind === UndergroundBiomeEditor.BUILT_IN && shownNow.ref.key === row.key,
        }));
        const custom = rows.filter((row) => row.isCustom).length;
        const properties = FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.map((property) => ({ label: property.label, hint: property.hint }));
        const context = { rows, properties, builtIn: rows.length - custom, custom, full: custom >= FILRODENSWMB.UNDERGROUND.MAX_CUSTOM_BIOMES };
        // The page's second table, the one world table (FA5b), its widths shared with the surface biomes'
        context.table = WorldTables.undergroundBiomes(context);
        return context;
    }

    /** A built-in underground biome's name by its key. */
    static nameOf(key) {
        const row = FILRODENSWMB.UNDERGROUND.BIOMES.find((biome) => biome.key === key);
        return row ? platform.i18n.localize(row.label) : "";
    }

    /**
     * The numbers an Underground map's run reads of a table row (UndergroundBiomes.table's), each
     * with its label and hint, as shown.
     * @returns {{label: string, hint: string, value: string}[]}
     */
    static numbersOf(row) {
        return FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.map((property) => ({ label: property.label, hint: property.hint, value: shown(row?.numbers?.[property.key]) }));
    }

    /** The built-in biomes a world's own may behave like, with the one chosen marked. */
    static behavesChoices(chosen) {
        const key = UndergroundBiomes.behavesLike({ behavesLike: chosen });
        return FILRODENSWMB.UNDERGROUND.BIOMES.map((biome) => ({ value: biome.key, label: biome.label, selected: biome.key === key }));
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
                behavesLike: elements.undergroundBiomeBehaves?.value ?? biome.behavesLike ?? null,
            },
            biome,
        );
        return BiomeEditor.store(app, UNDERGROUND_BIOMES, biome, { ...biome, ...values });
    }

    /** After a built-in biome's colour: as any change (see UNDERGROUND_BIOMES.redraw). */
    static #redraw(app) {
        UNDERGROUND_BIOMES.redraw(app);
        app.markDirty();
    }

    /**
     * Adds an underground biome of the world's own and opens it in the inspector. It has no rules,
     * so it lies nowhere until the rule editor gives it some, or a cavern takes it as its floor.
     * @returns {Promise<number|null>} Its id, or null at the most a world holds.
     */
    static add(app) {
        return BiomeEditor.add(app, UNDERGROUND_BIOMES);
    }

    /**
     * Deletes an underground biome of the world's own, after asking. A cavern whose floor named it
     * takes its biomes from the table again (its `floor` names no biome; see UndergroundFloor).
     * @returns {Promise<boolean>}
     */
    static delete(app, id) {
        return BiomeEditor.delete(app, id, UNDERGROUND_BIOMES);
    }
}
