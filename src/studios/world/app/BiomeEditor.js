import { FILRODENSWMB } from "../../../config.js";
import { Inspector } from "./Inspector.js";
import { WorldEditors } from "./WorldEditors.js";
import { MapStateManager } from "./MapStateManager.js";
import { BiomePlacement } from "../generation/BiomePlacement.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { Sanitize } from "../../../kernel/data/Sanitize.js";
import { anyUsesBiomes } from "../generator/CultureClimate.js";
import { startingNumbers } from "../generator/ModelBiomes.js";
import { platform } from "../../../platform/index.js";
import { typed } from "../data/MapRules.js";
import { RuleEditorDialog } from "./RuleEditorDialog.js";
import { WorldTables } from "./WorldTables.js";
import { DeleteWords } from "./DeleteWords.js";

const TEMPLATE = "modules/filrodens-world-map-builder/templates/world/parts/inspector-biome.hbs";
const TEMPLATE_BUILT_IN = "modules/filrodens-world-map-builder/templates/world/parts/inspector-biome-builtin.hbs";

/** How a number Generate reads is shown in the Biomes page's table. */
const shown = (value) => (Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "–");

/**
 * A custom biome in the inspector (see Inspector), opened from its row in Biomes' Edit biomes
 * section or as it is added: its name, code, colour and placement; what Generate makes of it
 * (Behaves like, and Own numbers with a slider per property, GENERATOR.BIOME_PROPERTIES); and
 * Delete. Rules are edited for every biome at once in the rule editor, from the Edit biomes section.
 *
 * Each field applies when committed. The biomes are the world's (World › Biomes, S0 step 4), so a
 * change is not an undo step of the map: Revert changes puts the table back (see WorldEditors).
 * The map is repainted, since a biome's colour and
 * placement show on it, and the panel's list and the bar's biome choices are drawn again, since
 * they name it. A change to what Generate reads of the biome marks a run Out of date: its Behaves
 * like and own numbers, and, while a culture's climate is chosen biomes (see CultureClimate), its
 * placement too, since that changes where each biome shows and so the climates worked out from them.
 *
 * Until Own numbers is ticked its sliders are hidden and hold Behaves like's numbers, so ticking
 * it starts from the numbers the biome has been using; clearing it drops the biome's own numbers.
 *
 * One editor for every biome table (FA3, 9.1): what a table's biomes are is its description
 * (SURFACE_BIOMES here, UNDERGROUND_BIOMES beside the Underground group's page): where the world
 * keeps them, its next id and limit, a new biome's fields, its Delete's question, what a change
 * or a deletion redraws or marks Out of date, and its numbers (the Surface table's Behaves like and
 * Own numbers; the Underground table's none until B3 gives them, in its description). Adding,
 * changing and deleting a biome of the world's own are done once, here, on any description: each
 * refused in view only and on a held regional world, each replacing the world's list rather than
 * changing it in place (nothing holds a biome of it: each reader finds it by its id).
 */
/**
 * A biome table's description (see BiomeEditor's class comment).
 * @typedef {object} BiomeTable
 * @property {string} stored - The world's list of its own biomes, in uiState.
 * @property {string} inspectorKind - Its biomes' inspector kind's id (Inspector.shows).
 * @property {function(object): number|null} nextId - The next free id, or null at the most a world holds.
 * @property {function(object, number): object} blank - A new biome of the world's own, by its number in the list.
 * @property {string} deleteConfirm - Its Delete's question (a localisation key).
 * @property {function(object, object, object): void} changed - After a biome's change (app, before, after): what it marks Out of date.
 * @property {function(object, object): void} deleted - After a biome's deletion (app, biome).
 * @property {function(object): void} redraw - After any change: what shows it drawn again.
 * @property {function(object, number): Promise<unknown>} open - Opens a biome of the world's own in the inspector.
 * @property {object[]|null} numbers - What Generate reads of a biome (GENERATOR.BIOME_PROPERTIES), or none yet.
 */

/** The Surface map's biomes (customBiomes): see BiomeEditor. */
export const SURFACE_BIOMES = Object.freeze({
    stored: "customBiomes",
    inspectorKind: "biome",
    // The id stays spent once used (see delete)
    nextId: (app) => MapStateManager.getNextCustomBiomeId(app.uiState),
    blank: (_app, number) => ({ name: platform.i18n.format("FILRODENSWMB.UI.NewCustomBiomeName", { number }), code: null, color: [128, 128, 128], placement: FILRODENSWMB.BIOME_PLACEMENT.LAND, rules: [] }),
    deleteConfirm: "FILRODENSWMB.UI.DeleteBiomeConfirm",
    changed: (app, before, after) => {
        if (generatorReading(app, after) !== generatorReading(app, before)) app.markGeneratorStale?.();
    },
    deleted: (app, biome) => {
        // Its land now behaves as the biome beneath, so a run made while it behaved as another, or
        // with numbers of its own, is out of date; and so is one with a culture whose climate is
        // chosen biomes, since its land now shows the biome beneath
        if (biome.behavesLike || biome.properties || anyUsesBiomes(app.uiState.cultures)) app.markGeneratorStale?.();
        if (Number(app.uiState.brushBiome) === biome.id) app.uiState.brushBiome = FILRODENSWMB.BIOME_IDS.GRASSLAND;
    },
    // The map (the biome's colour and placement), the panel's list and the bar's biome choices
    redraw: (app) => {
        app._repaintCanvas();
        app.view?.render(["toolbar", "context", "editToolbar"]);
    },
    open: (app, id) => BiomeEditor.open(app, id),
    numbers: FILRODENSWMB.GENERATOR.BIOME_PROPERTIES,
});

/**
 * What Generate reads of a custom biome, to compare: its Behaves like and own numbers, and, when
 * a culture's climate is chosen biomes, its placement (where it may show).
 */
const generatorReading = (app, biome) => {
    const placement = anyUsesBiomes(app.uiState.cultures) ? BiomePlacement.placementOfCustom(biome) : null;
    return JSON.stringify([biome?.behavesLike ?? null, biome?.properties ?? null, placement]);
};

export class BiomeEditor {
    /**
     * @param {object} app
     * @param {number} id - The custom biome's id.
     * @param {object} [options] - As Inspector.open's.
     * @returns {Promise<boolean>}
     */
    static open(app, id, options) {
        return Inspector.open(app, this.KIND, { id: Number(id) }, options);
    }

    /** A biome of the world's own by its id, in a table (the Surface map's by default), or null. */
    static find(app, id, table = SURFACE_BIOMES) {
        return (app.uiState[table.stored] ?? []).find((biome) => biome.id === Number(id)) ?? null;
    }

    /**
     * Stores a biome's change (any table): the world's list replaced, the biome in it with its new
     * fields; refused in view only. Resolves whether anything changed.
     * @param {object} app
     * @param {BiomeTable} table
     * @param {object} biome - As found.
     * @param {object} next - Its fields after the change.
     * @returns {boolean}
     */
    static store(app, table, biome, next) {
        if (WorldEditors.readOnly(app) || JSON.stringify(next) === JSON.stringify(biome)) return false;
        app.uiState[table.stored] = (app.uiState[table.stored] ?? []).map((each) => (each.id === biome.id ? next : each));
        table.changed(app, biome, next);
        table.redraw(app);
        app.markDirty();
        return true;
    }

    static KIND = Object.freeze({
        id: "biome",
        // Its delete's words at the inspector's foot (FA5c, see DeleteWords)
        deleteLabel: DeleteWords.biome,
        icon: "forest",
        template: TEMPLATE,
        find: (app, { id }) => BiomeEditor.find(app, id),
        header: (_app, biome) => ({ title: biome.name, subtitle: platform.i18n.localize("FILRODENSWMB.UI.InspectorSubtitleBiome"), swatch: ColorMath.rgbToHex(biome.color) }),
        context: (_app, biome) => BiomeEditor.#context(biome),
        apply: (app, biome, _ref, form) => BiomeEditor.#apply(app, biome, form.elements),
        // Rule editor… is the inspector's own action: the studio's [data-action] clicks are not
        // taken inside a dialogue, and the inspector is one (Ken, 2026-12-06: it opened nothing)
        actions: {
            rules: (app) => RuleEditorDialog.open(app),
            delete: (app, biome) => BiomeEditor.delete(app, biome.id),
        },
    });

    /**
     * A built-in biome in the inspector (S0 step 4c-1, board C1): its name, its colour (the one
     * thing of it the world changes), where it can lie and the numbers Generate reads of it, read
     * only, and the rule editor, since the climate places it.
     */
    static openBuiltIn(app, key, options) {
        return Inspector.open(app, this.BUILT_IN, { key: String(key ?? "") }, options);
    }

    /** A built-in biome by its key, as the inspector and the table show it, or null. */
    static builtIn(app, key) {
        if (!Object.hasOwn(FILRODENSWMB.BIOMES, key) || !Object.hasOwn(FILRODENSWMB.BIOME_IDS, key) || key.toLowerCase().startsWith("custom")) return null;
        const rgb = app.customBiomeColors?.[key] || FILRODENSWMB.BIOMES[key];
        const numbers = FILRODENSWMB.GENERATOR.BIOMES[key] ?? null;
        return {
            key,
            name: platform.i18n.localize(`FILRODENSWMB.BIOMES.${key}`),
            hex: ColorMath.rgbToHex(rgb),
            where: platform.i18n.localize(BiomePlacement.labelOf(BiomePlacement.placementOfBuiltIn(key))),
            properties: numbers ? FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.map((property) => ({ label: property.label, hint: property.hint, value: shown(numbers[property.key]) })) : null,
        };
    }

    static BUILT_IN = Object.freeze({
        id: "builtInBiome",
        icon: "forest",
        template: TEMPLATE_BUILT_IN,
        find: (app, { key }) => BiomeEditor.builtIn(app, key),
        header: (_app, biome) => ({ title: biome.name, subtitle: platform.i18n.localize("FILRODENSWMB.UI.InspectorSubtitleBuiltInBiome"), swatch: biome.hex }),
        context: (_app, biome) => ({ biome, palette: FILRODENSWMB.LABELS?.PRESETS || [] }),
        apply: (app, biome, _ref, form) => BiomeEditor.#applyBuiltIn(app, biome, form.elements),
        actions: {
            rules: (app) => RuleEditorDialog.open(app),
        },
    });

    /** A built-in biome's colour, as the world's: the map repainted, the table drawn again. */
    static #applyBuiltIn(app, biome, elements) {
        const hex = elements.biomeColor?.value;
        if (!hex || hex.toLowerCase() === biome.hex.toLowerCase() || WorldEditors.readOnly(app)) return false;
        app.customBiomeColors[biome.key] = ColorMath.hexToRgb(hex);
        BiomeEditor.#redraw(app);
        return true;
    }

    /**
     * The Biomes page's table (S0 step 4c-1, board C1): a row a biome, the world's own first, in the
     * order they were added, then the built-in ones (FA3, Ken's testing: as the Underground table,
     * so a biome added shows at the top, over the built-ins; the order shown only), with its
     * kind, where it can lie and the four numbers Generate reads; a custom biome with no numbers of
     * its own says which biome it behaves like.
     * @param {object} app
     * @param {object[]} biomeList - The studio's biomes as the panels list them (built-in, then custom).
     */
    static table(app, biomeList) {
        const { i18n } = platform;
        const shownNow = Inspector.current(app);
        const builtInKind = i18n.localize("FILRODENSWMB.UI.BiomeKindBuiltIn");
        const customKind = i18n.localize("FILRODENSWMB.UI.BiomeKindCustom");
        const keys = FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.map((property) => property.key);
        let builtIns = 0;
        const rows = biomeList.map((entry) => {
            const where = i18n.localize(BiomePlacement.labelOf(entry.placement));
            if (!entry.isCustom) {
                builtIns += 1;
                const numbers = FILRODENSWMB.GENERATOR.BIOMES[entry.key];
                return { key: entry.key, isCustom: false, name: i18n.localize(entry.label), hex: entry.hex, kind: builtInKind, where, numbers: keys.map((key) => shown(numbers?.[key])), selected: shownNow?.kind === BiomeEditor.BUILT_IN && shownNow.ref.key === entry.key };
            }
            const biome = BiomeEditor.find(app, entry.id);
            const row = { id: entry.id, isCustom: true, name: entry.label, code: biome?.code ?? null, hex: entry.hex, kind: customKind, where, hasRules: (biome?.rules ?? []).length > 0, selected: shownNow?.kind === BiomeEditor.KIND && shownNow.ref.id === entry.id };
            if (biome?.properties) return { ...row, numbers: keys.map((key) => shown(startingNumbers(biome)[key])) };
            const like = biome?.behavesLike && FILRODENSWMB.GENERATOR.BIOMES[biome.behavesLike] ? i18n.localize(`FILRODENSWMB.BIOMES.${biome.behavesLike}`) : i18n.localize("FILRODENSWMB.UI.BiomeBehavesLikeUnderlying").toLowerCase();
            return { ...row, behaves: i18n.format("FILRODENSWMB.UI.BiomeBehavesLikeRow", { name: like }) };
        });
        const table = {
            rows: [...rows.filter((row) => row.isCustom), ...rows.filter((row) => !row.isCustom)],
            properties: FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.map((property) => ({ label: property.label, hint: property.hint })),
            builtIn: builtIns,
            custom: rows.length - builtIns,
        };
        // The page's table, the one world table (FA5b): its counts in its groups' header rows
        table.table = WorldTables.surfaceBiomes(table);
        return table;
    }

    static #context(biome) {
        const numbers = startingNumbers(biome);
        return {
            biome: { ...biome, hex: ColorMath.rgbToHex(biome.color) },
            palette: FILRODENSWMB.LABELS?.PRESETS || [],
            placements: Object.values(FILRODENSWMB.BIOME_PLACEMENT).map((value) => ({ value, label: BiomePlacement.labelOf(value), selected: value === BiomePlacement.placementOfCustom(biome) })),
            behaviours: BiomeEditor.behavesLikeChoices(biome.behavesLike),
            ownNumbers: !!biome.properties,
            properties: FILRODENSWMB.GENERATOR.BIOME_PROPERTIES.map((property) => ({ ...property, name: `biomeProperty.${property.key}`, value: numbers[property.key] })),
        };
    }

    /**
     * The choices for a custom biome's Behaves like: the biome the climate gives where it lies
     * (the default), then each built-in land biome the generator knows, by name.
     * @param {string|null|undefined} selected - A key of GENERATOR.BIOMES, or none.
     * @returns {Array<{value: string, label: string, selected: boolean}>}
     */
    static behavesLikeChoices(selected) {
        const keys = Object.keys(FILRODENSWMB.GENERATOR.BIOMES);
        const current = keys.includes(selected) ? selected : "";
        return [{ value: "", label: "FILRODENSWMB.UI.BiomeBehavesLikeUnderlying", selected: current === "" }, ...keys.map((key) => ({ value: key, label: `FILRODENSWMB.BIOMES.${key}`, selected: key === current }))];
    }

    /** The biome's fields as the form holds them, checked as an import is (see MapRules.typed). */
    static #read(biome, elements) {
        let properties = null;
        if (elements.biomeOwnNumbers?.checked) {
            properties = {};
            for (const property of FILRODENSWMB.GENERATOR.BIOME_PROPERTIES) {
                const value = Number.parseFloat(elements[`biomeProperty.${property.key}`]?.value);
                properties[property.key] = Number.isFinite(value) ? value : startingNumbers(biome)[property.key];
            }
        }
        const values = typed(
            "customBiome",
            {
                name: elements.biomeName.value.trim() || biome.name,
                code: elements.biomeCode.value.trim() || null,
                color: ColorMath.hexToRgb(elements.biomeColor.value),
                placement: elements.biomePlacement.value,
                behavesLike: elements.biomeBehavesLike.value || null,
                properties,
            },
            biome,
        );
        return values;
    }

    static #apply(app, biome, elements) {
        // Refused in view only (FA3, 9.1: as the Underground table's always was)
        if (WorldEditors.readOnly(app)) return false;
        const values = BiomeEditor.#read(biome, elements);
        const current = { name: biome.name, code: biome.code ?? null, color: biome.color, placement: BiomePlacement.placementOfCustom(biome), behavesLike: biome.behavesLike ?? null, properties: biome.properties ?? null };
        if (JSON.stringify(current) === JSON.stringify({ ...current, ...values })) return false;
        // Superseded by `placement`, which takes priority over it anyway (see
        // BiomePlacement.placementOfCustom); dropped so an older map's flag is not carried forward
        // once the biome has been edited
        const { solidOverWater: _superseded, ...kept } = biome;
        return BiomeEditor.store(app, SURFACE_BIOMES, biome, { ...kept, ...values });
    }

    /** After a change: the map (the biome's colour and placement), the panel's list and the bar's choices. */
    static #redraw(app) {
        app._repaintCanvas();
        app.view?.render(["context", "editToolbar"]);
        app.markDirty();
    }

    /**
     * Adds a biome of the world's own to a table (the Surface map's by default) with the next free
     * id, and opens it in the inspector. It has no rules, so it only lies where it is painted (or,
     * underground, where a cavern takes it as its floor) until the rule editor gives it some.
     * Refused in view only, and at the most a world holds.
     * @param {object} app
     * @param {BiomeTable} [table]
     * @returns {Promise<number|null>} Its id, or null.
     */
    static async add(app, table = SURFACE_BIOMES) {
        if (WorldEditors.readOnly(app)) return null;
        const id = table.nextId(app);
        if (id === null) return null;
        const list = app.uiState[table.stored] ?? [];
        app.uiState[table.stored] = [...list, { id, ...table.blank(app, list.length + 1) }];
        table.redraw(app);
        app.markDirty();
        await table.open(app, id);
        return id;
    }

    /**
     * Deletes a biome of the world's own from a table (the Surface map's by default), after asking.
     *
     * Only the world's list changes: on the Surface map, painted pixels and brush strokes naming
     * the biome's id are left as they are, since the undo history cannot restore raster data. A
     * pixel whose id names no biome is drawn as the map's own biome there (see
     * ProceduralEngine.resolveBiomeLookup) and paints itself back if the biome returns by undo; so
     * the id stays spent (see MapStateManager.getNextCustomBiomeId). Underground, a cavern whose
     * floor named it takes its biomes from the table again (see UndergroundFloor).
     * @param {object} app
     * @param {number} id
     * @param {BiomeTable} [table]
     * @returns {Promise<boolean>} Whether it was deleted.
     */
    static async delete(app, id, table = SURFACE_BIOMES) {
        const biome = BiomeEditor.find(app, id, table);
        if (!biome || WorldEditors.readOnly(app)) return false;
        const confirmed = await platform.dialogs.confirm({
            title: biome.name ? platform.i18n.format("FILRODENSWMB.UI.DeleteNamedTitle", { name: biome.name }) : platform.i18n.localize(DeleteWords.biome),
            content: `<p>${Sanitize.escapeHtml(platform.i18n.localize(table.deleteConfirm))}</p>`,
            confirmLabel: platform.i18n.localize(DeleteWords.biome),
        });
        if (!confirmed) return false;
        table.deleted(app, biome);
        app.uiState[table.stored] = (app.uiState[table.stored] ?? []).filter((each) => each.id !== biome.id);
        if (Inspector.shows(app, table.inspectorKind, biome.id)) Inspector.close(app);
        table.redraw(app);
        app.markDirty();
        return true;
    }
}
