import { WorldTable } from "./WorldTable.js";
import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";

const { column, group, action, slot } = WorldTable;

/** A row's act on its entry, its label naming the entry ("Delete “Witchwood”"). */
const named = (act, icon, key, name, options = {}) => action(act, icon, platform.i18n.format(key, { name }), { ...options, named: true });
const remove = (act, name, options = {}) => named(act, "delete", "FILRODENSWMB.UI.RowDelete", name, { ...options, remove: true });
const rename = (name) => named("", "edit", "FILRODENSWMB.UI.RowRename", name);
const duplicate = (name) => named("", "content-copy", "FILRODENSWMB.UI.RowDuplicate", name);

/**
 * Each world page's table, described for the one world table (WorldTable,
 * `world/parts/world-table.hbs`) from what its editor gives (FA5b). Each function takes the rows its
 * editor built and adds nothing of its own but the table's shape: its columns, groups, order, the
 * row actions and where the add act sits.
 */
export class WorldTables {
    /**
     * Ages and events: the user's order (oldest first, the last the present), no groups; a row
     * moves earlier or later or is removed from its row, none on a held world.
     * @param {object} ages - GeneratePanel's ages.
     */
    static ages(ages) {
        const rows = ages.rows.map((age) => ({
            id: age.id,
            selected: age.selected,
            class: "fwmb-age-row",
            data: { id: age.id },
            action: "openAge",
            cells: [{ name: { text: age.label } }, { text: age.era }, { text: age.strife }, age.events ? { text: age.events, wrap: true } : { hint: platform.i18n.localize("FILRODENSWMB.UI.AgeNoEvents"), wrap: true }],
            actions: age.held
                ? []
                : [
                      action("moveAgeUp", "arrow-upward", "FILRODENSWMB.UI.GenerateAgeEarlier", { disabled: !age.canUp, data: { age: age.index } }),
                      action("moveAgeDown", "arrow-downward", "FILRODENSWMB.UI.GenerateAgeLater", { disabled: !age.canDown, data: { age: age.index } }),
                      remove("removeAge", age.label, { disabled: !age.canRemove, data: { age: age.index } }),
                  ],
        }));
        return WorldTable.of({
            label: "FILRODENSWMB.UI.SectionGenerateAges",
            columns: [column("FILRODENSWMB.UI.AgeColumn"), column("FILRODENSWMB.UI.GenerateEra"), column("FILRODENSWMB.UI.GenerateStrife"), column("FILRODENSWMB.UI.GenerateEvents")],
            groups: [group({ rows })],
        });
    }

    /**
     * Cultures: by name, no groups (Ken, 2026-12-13: the table's order means nothing; the order that
     * matters is which cultures people which regions), a new culture's naming row at the top.
     * @param {object} list - CultureLists' context.
     */
    static cultures(list) {
        const { localize } = platform.i18n;
        const naming = list.rows.filter((row) => row.naming);
        const named = list.rows.filter((row) => !row.naming).sort(WorldTable.byName);
        const rows = [...naming, ...named].map((row) => {
            if (row.naming) return { naming: { value: row.value, label: row.label, attr: "data-culture-naming" } };
            return {
                selected: row.selected,
                data: { id: row.id },
                action: "openCulture",
                cells: [{ name: { text: row.name, swatch: row.color } }, { text: row.names }, { text: localize(row.dwelling) }, { text: localize(row.mining) }],
                actions: [{ ...rename(row.name), action: "renameCulture" }, { ...duplicate(row.name), action: "duplicateCulture" }, remove("deleteCulture", row.name)],
            };
        });
        if (list.empty) rows.push({ note: "FILRODENSWMB.UI.CulturesEmpty" });
        return WorldTable.of({
            label: "FILRODENSWMB.UI.SectionGenerateCultures",
            columns: [column("FILRODENSWMB.UI.CultureColumn"), column("FILRODENSWMB.UI.GenerateNameStyle"), column("FILRODENSWMB.UI.CultureDwelling"), column("FILRODENSWMB.UI.CultureMining")],
            groups: [group({ rows })],
            data: { "culture-list": "" },
        });
    }

    /**
     * Surface biomes: the world's own, then the built-in ones, each by name; the shared widths
     * (`biomes`) line its Biome, Kind and Where up with the Underground table's.
     * @param {object} table - BiomeEditor.table's.
     */
    static surfaceBiomes(table) {
        const { own, rest } = WorldTable.ownFirst(table.rows, (row) => row.isCustom);
        const row = (biome) => ({
            selected: biome.selected,
            data: biome.isCustom ? { id: biome.id } : { "biome-key": biome.key },
            action: biome.isCustom ? "editCustomBiome" : "editBuiltInBiome",
            cells: [
                { name: { text: biome.name, swatch: biome.hex, code: biome.code, codeTooltip: biome.code ? platform.i18n.format("FILRODENSWMB.UI.BiomeCodeTooltip", { code: biome.code }) : null, rules: biome.hasRules } },
                { badge: { text: biome.kind } },
                { text: biome.where },
                ...(biome.behaves ? [{ text: biome.behaves, wrap: true, span: table.properties.length }] : biome.numbers.map((value) => ({ num: String(value) }))),
            ],
            actions: biome.isCustom ? [remove("deleteCustomBiome", biome.name)] : [slot()],
        });
        return WorldTable.of({
            label: "FILRODENSWMB.UI.SurfaceBiomesHeading",
            widths: "biomes",
            columns: [column("FILRODENSWMB.UI.BiomeColumn", { width: "name" }), column("FILRODENSWMB.UI.KindColumn", { width: "kind" }), column("FILRODENSWMB.UI.WhereColumn", { width: "where" }), ...table.properties.map((property) => column(property.label, { num: true, hint: property.hint }))],
            groups: WorldTables.#ownAndBuiltIn(own.map(row), rest.map(row), { title: "FILRODENSWMB.UI.WorldTableOwnBiomes", add: { action: "addCustomBiome", label: "FILRODENSWMB.UI.AddABiome" } }),
        });
    }

    /**
     * Underground biomes: as the surface biomes' table, its own columns only.
     * @param {object} table - UndergroundBiomeEditor.table's.
     */
    static undergroundBiomes(table) {
        const { own, rest } = WorldTable.ownFirst(table.rows, (row) => row.isCustom);
        const row = (biome) => ({
            selected: biome.selected,
            data: biome.isCustom ? { id: biome.id } : { "biome-key": biome.key },
            action: biome.isCustom ? "editUndergroundBiome" : "editBuiltInUndergroundBiome",
            // Its numbers (B3b), as the surface table's: a world's own reads as the built-in one it behaves like
            cells: [{ name: { text: biome.name, swatch: biome.hex, rules: biome.hasRules } }, { badge: { text: biome.kind } }, { text: biome.where }, ...(biome.behaves ? [{ text: biome.behaves, wrap: true, span: table.properties.length }] : biome.numbers.map((value) => ({ num: String(value) })))],
            actions: biome.isCustom ? [remove("deleteUndergroundBiome", biome.name)] : [slot()],
        });
        return WorldTable.of({
            label: "FILRODENSWMB.UI.UndergroundBiomesHeading",
            widths: "biomes",
            columns: [column("FILRODENSWMB.UI.BiomeColumn", { width: "name" }), column("FILRODENSWMB.UI.KindColumn", { width: "kind" }), column("FILRODENSWMB.UI.WhereColumn", { width: "where" }), ...table.properties.map((property) => column(property.label, { num: true, hint: property.hint }))],
            groups: WorldTables.#ownAndBuiltIn(own.map(row), rest.map(row), { title: "FILRODENSWMB.UI.WorldTableOwnBiomes", add: { action: "addUndergroundBiome", label: "FILRODENSWMB.UI.AddABiome", disabled: table.full, tooltip: table.full ? "FILRODENSWMB.UI.GeologyTypesFull" : null } }),
        });
    }

    /**
     * Rocks and deposits: one table, a group for the rock types and one for the deposit types,
     * each the world's own first, then the built-in ones, by name, each adding at its header.
     * @param {object} types - GeologyTypeEditor.table's.
     */
    static geology(types) {
        const rows = (list, kind) => {
            const { own, rest } = WorldTable.ownFirst(list, (row) => row.custom);
            return [...own, ...rest].map((type) => ({
                selected: type.selected,
                data: { key: type.key },
                action: kind === "rock" ? "editRockType" : "editDepositType",
                cells: [{ name: kind === "rock" ? { text: type.name, swatch: type.hex } : { text: type.name, symbol: type.symbol, symbolHex: type.hex } }, { badge: { text: type.kind } }, { text: type.reads, wrap: true }, { text: type.made, wrap: true }],
                actions: type.custom ? [remove(kind === "rock" ? "deleteRockType" : "deleteDepositType", type.name)] : [slot()],
            }));
        };
        const full = "FILRODENSWMB.UI.GeologyTypesFull";
        return WorldTable.of({
            label: "FILRODENSWMB.UI.WorldGeology",
            columns: [column("FILRODENSWMB.UI.GeologyTypeColumn"), column("FILRODENSWMB.UI.KindColumn"), column("FILRODENSWMB.UI.GeologyReadAsColumn"), column("FILRODENSWMB.UI.GeologyOnMapColumn")],
            groups: [
                group({ title: "FILRODENSWMB.UI.GeologyRockTypes", count: types.rocks.length, add: { action: "addRockType", label: "FILRODENSWMB.UI.AddARockType", disabled: types.full.rocks, tooltip: types.full.rocks ? full : null }, rows: rows(types.rocks, "rock") }),
                group({ title: "FILRODENSWMB.UI.GeologyDepositTypes", count: types.deposits.length, add: { action: "addDepositType", label: "FILRODENSWMB.UI.AddADepositType", disabled: types.full.deposits, tooltip: types.full.deposits ? full : null }, rows: rows(types.deposits, "deposit") }),
            ],
        });
    }

    /**
     * Styles and icons: a group a kind of style (pin, route, region, label), the reader's own
     * first and then the reserved ones, each by name (StyleLists orders them); a new style's
     * naming row at the top of its group, under its header.
     * @param {Array<object>} lists - StyleLists.context's.
     */
    static styles(lists) {
        const { format, localize } = platform.i18n;
        const row = (type, style, reserved) => {
            if (style.naming) return { naming: { value: style.value, label: style.label, attr: "data-style-naming" } };
            const tunnels = style.usageOfTunnels;
            return {
                selected: style.selected,
                class: reserved ? "fwmb-is-reserved" : null,
                data: { id: style.id, "style-type": type },
                action: "openStyle",
                cells: [
                    { name: { text: style.name, preview: style.preview } },
                    { badge: reserved ? { text: localize("FILRODENSWMB.UI.SectionReservedStyles"), lock: true, tooltip: "FILRODENSWMB.UI.ReservedStylesHint" } : { text: localize("FILRODENSWMB.UI.Custom") } },
                    { used: { lock: reserved ? style.reserved : null, text: tunnels ? Measure.counted("FILRODENSWMB.UI.StyleUsedTunnels", style.usageCount) : format("FILRODENSWMB.UI.StyleUsedOnMap", { count: style.usageCount }), tooltip: tunnels ? Measure.counted("FILRODENSWMB.UI.QuickStyleUsageTunnelsTooltip", style.usageCount) : format("FILRODENSWMB.UI.QuickStyleUsageTooltip", { count: style.usageCount }) } },
                ],
                actions: [{ ...rename(style.name), action: "renameStyle" }, { ...duplicate(style.name), action: "duplicateStyle" }, reserved ? slot() : remove("deleteStyle", style.name)],
            };
        };
        return WorldTable.of({
            label: "FILRODENSWMB.UI.SectionStyles",
            columns: [column("FILRODENSWMB.UI.StyleColumn"), column("FILRODENSWMB.UI.KindColumn"), column("FILRODENSWMB.UI.UsedByColumn")],
            groups: lists.map((list) => {
                const naming = list.rows.filter((style) => style.naming && !style.id);
                const own = list.rows.filter((style) => !(style.naming && !style.id));
                const rows = [...naming.map((style) => row(list.type, style, false)), ...own.map((style) => row(list.type, style, false))];
                if (list.empty) rows.push({ note: "FILRODENSWMB.UI.NoCustomStyles" });
                rows.push(...list.reserved.map((style) => row(list.type, style, true)));
                return group({ title: list.title, count: list.count, add: { action: "addStyle", label: list.add, data: { "style-type": list.type } }, rows, data: { "style-list": list.type } });
            }),
        });
    }

    /**
     * The world's own pin icons, by name, in one group that adds at its header.
     * @param {Array<object>} icons - The custom pin icons ({id, name, path}).
     */
    static pinIcons(icons) {
        const rows = [...icons].sort(WorldTable.byName).map((icon) => ({
            data: { id: icon.id },
            action: "editCustomPinIcon",
            cells: [{ name: { text: icon.name, mask: icon.path } }],
            actions: [remove("removeCustomPinIcon", icon.name)],
        }));
        if (!rows.length) rows.push({ note: "FILRODENSWMB.UI.NoCustomPinIcons" });
        return WorldTable.of({
            label: "FILRODENSWMB.UI.SettingsCustomPinIcons",
            columns: [column("FILRODENSWMB.UI.PinIconColumn")],
            groups: [group({ title: "FILRODENSWMB.UI.SettingsCustomPinIcons", count: icons.length, add: { action: "addCustomPinIcon", label: "FILRODENSWMB.UI.AddCustomPinIcon" }, rows })],
        });
    }

    /** A table's two groups, the world's own (always drawn: its header holds the add) and the built-in ones. */
    static #ownAndBuiltIn(own, builtIn, { title, add }) {
        const ownRows = own.length ? own : [{ note: "FILRODENSWMB.UI.WorldTableNoneOwn" }];
        return [group({ title, count: own.length, add, rows: ownRows }), group({ title: "FILRODENSWMB.UI.BiomeKindBuiltIn", count: builtIn.length, rows: builtIn })];
    }
}
