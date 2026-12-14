import { platform } from "../../../platform/index.js";
import { Sanitize } from "../../../kernel/data/Sanitize.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { FILRODENSWMB } from "../../../config.js";
import { typed } from "../data/MapRules.js";
import { KINDS } from "../layers/Geology.js";
import { CUSTOM_DEPOSIT, CUSTOM_ROCK, DEPOSIT_SHAPES, GeologyTypes, MAX_CUSTOM_TYPES } from "../layers/GeologyTypes.js";
import { ROCK_CLASSES } from "../layers/GeologyKeys.js";
import { Inspector } from "./Inspector.js";
import { WorldEditors } from "./WorldEditors.js";
import { WorldTables } from "./WorldTables.js";
import { DeleteWords } from "./DeleteWords.js";

/**
 * World › Rocks and deposits: the world's rock and deposit types, built-in beside its own, as the
 * Biomes page lists biomes. Its tables (templates/world/tools-worldGeology.hbs) and the inspector's
 * four kinds: a built-in rock type (its colour, the one thing of it the world changes), a custom
 * rock type (name, colour, Behaves like), a built-in deposit type (read only) and a custom deposit
 * type (name, symbol, colour, Behaves like).
 *
 * The types are world settings (the `geology` group), so a change is not a step of a map's history:
 * Revert changes on the page puts them back. Every change writes a new list (GeologyTypes.current
 * is made again only when a list is replaced), then tells the studio (geologyTypesChanged), which
 * makes the Geology map's rock and deposits again and redraws.
 *
 * **Deleting** asks first, saying what it changes on the Geology map:
 * - a custom rock type's strokes stay, but their ground shows the generated rock again (see
 *   RockStrokes.compose); painting it again needs a new type, since an id is never given twice;
 * - a custom deposit type's placed deposits go: they are left out of the map at once and out of
 *   its file at the next save, so Revert changes before then brings back the type with them.
 *
 * A held regional world reads its parent's types: the page and the inspector are read only there.
 */

/** A new custom type's colours: a quiet grey for rock, a pale silver for a deposit's symbol. */
const NEW_ROCK_RGB = Object.freeze([150, 140, 130]);
const NEW_DEPOSIT_RGB = Object.freeze([207, 214, 221]);
/** A new custom deposit type's symbol: the first not used by a built-in kind. */
const NEW_DEPOSIT_SHAPE = "circle";

const localize = (key) => platform.i18n.localize(key);
const format = (key, values) => platform.i18n.format(key, values);

/** The next free id from a counter, never one in use (a counter missing on older settings starts past the highest). */
function nextId(counter, list, first, max) {
    const used = new Set((list ?? []).map((type) => type?.id));
    let id = Number.isInteger(counter) && counter >= first ? counter : Math.max(first - 1, ...used) + 1;
    while (used.has(id)) id++;
    return id <= max ? id : null;
}

export class GeologyTypeEditor {
    /** The page's tool id. */
    static TOOL = "worldGeology";

    // ------------------------------------------------------------------ the page's tables

    /**
     * The page's two tables: a row a type, built-in first, each with its kind, what it is read as
     * and how it gets onto the map, the one in the inspector marked.
     * @param {object} app
     * @returns {{rocks: object[], deposits: object[], rockCount: string, depositCount: string, full: {rocks: boolean, deposits: boolean}}}
     */
    static table(app) {
        const types = GeologyTypes.current;
        const shown = Inspector.current(app);
        const chosen = (kind, key) => shown?.kind.id === kind && shown.ref.key === key;
        const builtIn = localize("FILRODENSWMB.UI.BiomeKindBuiltIn");
        const custom = localize("FILRODENSWMB.UI.BiomeKindCustom");
        const rocks = types.rocks.map((rock) => ({
            key: rock.key,
            custom: rock.custom,
            name: rock.name,
            hex: rock.hex,
            kind: rock.custom ? custom : builtIn,
            reads: rock.custom ? format("FILRODENSWMB.UI.BiomeBehavesLikeRow", { name: types.rock(rock.behavesLike)?.name ?? "" }) : localize("FILRODENSWMB.UI.GeologyRockGenerated"),
            made: localize(rock.custom ? "FILRODENSWMB.UI.GeologyPaintedOnly" : "FILRODENSWMB.UI.GeologyGeneratedAndPainted"),
            selected: chosen(rock.custom ? ROCK_TYPE.id : BUILT_IN_ROCK.id, rock.key),
        }));
        const deposits = types.deposits.map((deposit) => ({
            key: deposit.key,
            custom: deposit.custom,
            name: deposit.name,
            symbol: deposit.symbol,
            hex: deposit.hex,
            kind: deposit.custom ? custom : builtIn,
            reads: deposit.custom ? format("FILRODENSWMB.UI.BiomeBehavesLikeRow", { name: types.deposit(deposit.behavesLike)?.name ?? "" }) : localize("FILRODENSWMB.UI.GeologyDepositGeneratedIn"),
            made: localize(deposit.custom ? "FILRODENSWMB.UI.GeologyPlacedOnly" : "FILRODENSWMB.UI.GeologyGeneratedAndPlaced"),
            selected: chosen(deposit.custom ? DEPOSIT_TYPE.id : BUILT_IN_DEPOSIT.id, deposit.key),
        }));
        const context = {
            rocks,
            deposits,
            // Add is off once the world has as many as it may keep, or the ids are spent
            full: { rocks: !GeologyTypeEditor.#freeRockId(app), deposits: !GeologyTypeEditor.#freeDepositId(app) },
        };
        // The page's one table (FA5b): a group for the rock types and one for the deposit types
        context.table = WorldTables.geology(context);
        return context;
    }

    /** Opens a rock type from its row: a custom one to change, a built-in one for its colour. */
    static openRock(app, key, options) {
        const rock = GeologyTypes.current.rock(key);
        if (!rock) return Promise.resolve(false);
        return Inspector.open(app, rock.custom ? ROCK_TYPE : BUILT_IN_ROCK, { key }, options);
    }

    /** Opens a deposit type from its row. */
    static openDeposit(app, key, options) {
        const deposit = GeologyTypes.current.deposit(key);
        if (!deposit) return Promise.resolve(false);
        return Inspector.open(app, deposit.custom ? DEPOSIT_TYPE : BUILT_IN_DEPOSIT, { key }, options);
    }

    // ------------------------------------------------------------------ adding and deleting

    /**
     * Adds a custom rock type (behaving like sedimentary rock, the commonest) and opens it.
     * @returns {Promise<string|null>} Its key, or null when none can be added.
     */
    static async addRock(app) {
        if (WorldEditors.readOnly(app)) return null;
        const id = GeologyTypeEditor.#freeRockId(app);
        if (!id) return null;
        const list = app.uiState.customRocks ?? [];
        const name = format("FILRODENSWMB.UI.NewRockTypeName", { number: list.length + 1 });
        app.uiState.customRocks = [...list, { id, name, color: [...NEW_ROCK_RGB], behavesLike: "sedimentary" }];
        app.uiState.nextCustomRockId = id + 1;
        app.geologyTypesChanged();
        const key = GeologyTypes.customKey(id);
        await Inspector.open(app, ROCK_TYPE, { key });
        return key;
    }

    /**
     * Adds a custom deposit type (behaving like ore) and opens it.
     * @returns {Promise<string|null>} Its key, or null when none can be added.
     */
    static async addDeposit(app) {
        if (WorldEditors.readOnly(app)) return null;
        const id = GeologyTypeEditor.#freeDepositId(app);
        if (!id) return null;
        const list = app.uiState.customDeposits ?? [];
        const name = format("FILRODENSWMB.UI.NewDepositTypeName", { number: list.length + 1 });
        app.uiState.customDeposits = [...list, { id, name, symbol: NEW_DEPOSIT_SHAPE, color: [...NEW_DEPOSIT_RGB], behavesLike: "ore" }];
        app.uiState.nextCustomDepositId = id + 1;
        app.geologyTypesChanged();
        const key = GeologyTypes.customKey(id);
        await Inspector.open(app, DEPOSIT_TYPE, { key });
        return key;
    }

    /** The next free custom rock id, or null when the world has as many as it may keep or the ids are spent. */
    static #freeRockId(app) {
        const list = app.uiState.customRocks ?? [];
        if (list.length >= MAX_CUSTOM_TYPES) return null;
        return nextId(app.uiState.nextCustomRockId, list, CUSTOM_ROCK.FIRST_ID, CUSTOM_ROCK.MAX_ID);
    }

    /** The next free custom deposit id, or null. */
    static #freeDepositId(app) {
        const list = app.uiState.customDeposits ?? [];
        if (list.length >= MAX_CUSTOM_TYPES) return null;
        return nextId(app.uiState.nextCustomDepositId, list, CUSTOM_DEPOSIT.FIRST_ID, CUSTOM_DEPOSIT.MAX_ID);
    }

    /** How many strokes on the Geology map paint a rock type. */
    static #strokesOf(app, key) {
        return (app.geology.file?.strokes ?? []).filter((stroke) => stroke.rock === key).length;
    }

    /** How many deposits placed on the Geology map are of a deposit type. */
    static #placedOf(app, key) {
        return (app.geology.depositEdits.hand ?? []).filter((deposit) => deposit.kind === key).length;
    }

    /**
     * Deletes a custom rock type, after asking (see the class comment): its strokes stay, their
     * ground showing the generated rock again.
     * @returns {Promise<boolean>} Whether it was deleted.
     */
    static async deleteRock(app, key) {
        const rock = GeologyTypes.current.rock(key);
        if (!rock?.custom || WorldEditors.readOnly(app)) return false;
        const strokes = GeologyTypeEditor.#strokesOf(app, key);
        const lines = [
            strokes ? format(strokes === 1 ? "FILRODENSWMB.UI.GeologyDeleteRockStrokesOne" : "FILRODENSWMB.UI.GeologyDeleteRockStrokes", { count: strokes.toLocaleString(platform.i18n.lang) }) : localize("FILRODENSWMB.UI.GeologyDeleteRockUnused"),
            localize("FILRODENSWMB.UI.GeologyDeleteRockAgain"),
            localize("FILRODENSWMB.UI.GeologyDeleteRevert"),
        ];
        if (!(await GeologyTypeEditor.#confirm(format("FILRODENSWMB.UI.GeologyDeleteRockTitle", { name: rock.name }), lines, localize(DeleteWords.rockType)))) return false;
        app.uiState.customRocks = (app.uiState.customRocks ?? []).filter((each) => each?.id !== rock.id);
        if (app.uiState.geologyRock === key) app.uiState.geologyRock = "granite";
        if (Inspector.current(app)?.ref.key === key) Inspector.close(app);
        app.geologyTypesChanged();
        return true;
    }

    /**
     * Deletes a custom deposit type, after asking (see the class comment): its placed deposits go
     * with it, the question saying how many.
     * @returns {Promise<boolean>} Whether it was deleted.
     */
    static async deleteDeposit(app, key) {
        const deposit = GeologyTypes.current.deposit(key);
        if (!deposit?.custom || WorldEditors.readOnly(app)) return false;
        const placed = GeologyTypeEditor.#placedOf(app, key);
        const count = placed.toLocaleString(platform.i18n.lang);
        const lines = [
            placed ? format(placed === 1 ? "FILRODENSWMB.UI.GeologyDeleteDepositPlacedOne" : "FILRODENSWMB.UI.GeologyDeleteDepositPlaced", { count }) : localize("FILRODENSWMB.UI.GeologyDeleteDepositUnused"),
            localize(placed ? "FILRODENSWMB.UI.GeologyDeleteDepositRevert" : "FILRODENSWMB.UI.GeologyDeleteRevert"),
        ];
        let label = localize(DeleteWords.depositType);
        if (placed) label = format(placed === 1 ? "FILRODENSWMB.UI.GeologyDeleteTypeAndOne" : "FILRODENSWMB.UI.GeologyDeleteTypeAnd", { count });
        if (!(await GeologyTypeEditor.#confirm(format("FILRODENSWMB.UI.GeologyDeleteDepositTitle", { name: deposit.name }), lines, label))) return false;
        app.uiState.customDeposits = (app.uiState.customDeposits ?? []).filter((each) => each?.id !== deposit.id);
        if (app.uiState.geologyDeposit === key) app.uiState.geologyDeposit = KINDS[0];
        const shown = Inspector.current(app);
        if (shown?.ref.key === key || (shown?.kind.id === "deposit" && app.geology.deposit(shown.ref.id)?.kind === key)) Inspector.close(app);
        app.geologyTypesChanged();
        return true;
    }

    /** Asks before a delete: its lines, then Cancel (the default) and the delete. */
    static async #confirm(title, lines, label) {
        const choice = await platform.dialogs.choose({
            title,
            icon: "fwmb-icon fwmb-icon--delete",
            content: lines.map((line) => `<p>${Sanitize.escapeHtml(line)}</p>`).join(""),
            buttons: [
                { action: "cancel", label: localize("FILRODENSWMB.UI.Cancel"), default: true },
                { action: "delete", label, icon: "fwmb-icon fwmb-icon--delete", tone: "negative" },
            ],
            dismissed: "cancel",
        });
        return choice === "delete";
    }

    // ------------------------------------------------------------------ the inspector's applies

    /** A custom rock type's fields as the form holds them, checked as an import is (see MapRules.typed). */
    static applyRock(app, rock, elements) {
        if (WorldEditors.readOnly(app)) return false;
        const list = app.uiState.customRocks ?? [];
        const index = list.findIndex((each) => each?.id === rock.id);
        if (index < 0) return false;
        const current = list[index];
        const values = typed("customRock", { name: elements.rockName?.value.trim() || current.name, color: ColorMath.hexToRgb(elements.rockColor?.value ?? rock.hex), behavesLike: elements.rockBehavesLike?.value ?? current.behavesLike }, current);
        const next = { ...current, ...values };
        if (JSON.stringify(next) === JSON.stringify(current)) return false;
        app.uiState.customRocks = list.map((each, k) => (k === index ? next : each));
        app.geologyTypesChanged();
        return true;
    }

    /** A built-in rock type's colour, as the world's: its default again when set back to it. */
    static applyBuiltInRock(app, rock, elements) {
        const hex = elements.rockColor?.value?.toLowerCase();
        if (!hex || hex === rock.hex.toLowerCase() || WorldEditors.readOnly(app)) return false;
        const colors = { ...(app.uiState.geologyColors ?? {}) };
        if (hex === rock.defaultHex) delete colors[rock.key];
        else colors[rock.key] = ColorMath.hexToRgb(hex);
        app.uiState.geologyColors = colors;
        app.geologyTypesChanged();
        return true;
    }

    /** A built-in rock type's colour put back to the module's. */
    static defaultColour(app, rock) {
        if (WorldEditors.readOnly(app) || !Object.hasOwn(app.uiState.geologyColors ?? {}, rock.key)) return false;
        const { [rock.key]: _gone, ...colors } = app.uiState.geologyColors;
        app.uiState.geologyColors = colors;
        app.geologyTypesChanged();
        return true;
    }

    /** A custom deposit type's fields as the form holds them, checked. */
    static applyDeposit(app, deposit, elements) {
        if (WorldEditors.readOnly(app)) return false;
        const list = app.uiState.customDeposits ?? [];
        const index = list.findIndex((each) => each?.id === deposit.id);
        if (index < 0) return false;
        const current = list[index];
        // The symbol's radio buttons, read as one field (a RadioNodeList's value is the one checked)
        const symbol = elements.depositSymbol?.value || current.symbol;
        const values = typed("customDeposit", { name: elements.depositTypeName?.value.trim() || current.name, symbol, color: ColorMath.hexToRgb(elements.depositColor?.value ?? deposit.hex), behavesLike: elements.depositBehavesLike?.value ?? current.behavesLike }, current);
        const next = { ...current, ...values };
        if (JSON.stringify(next) === JSON.stringify(current)) return false;
        app.uiState.customDeposits = list.map((each, k) => (k === index ? next : each));
        app.geologyTypesChanged();
        return true;
    }

    // ------------------------------------------------------------------ the inspector's contexts

    /** A rock type's inspector context: its fields, its choices and what the Geology map has of it. */
    static rockContext(app, rock) {
        const types = GeologyTypes.current;
        const share = app.geology.summary?.shares?.[rock.key];
        return {
            rock,
            locked: WorldEditors.readOnly(app),
            palette: FILRODENSWMB.LABELS?.PRESETS || [],
            behaviours: ROCK_CLASSES.map((klass) => ({ value: klass, label: types.rock(klass)?.name ?? klass, selected: klass === rock.behavesLike })),
            changedColour: !rock.custom && rock.hex !== rock.defaultHex,
            onMap: rock.custom ? format("FILRODENSWMB.UI.GeologyRockOnMap", { share: `${(Number.isFinite(share) ? share : 0).toLocaleString(platform.i18n.lang)}%` }) : null,
            builtInHint: rock.custom ? null : localize(`FILRODENSWMB.UI.GeologyRockAbout.${rock.key}`),
        };
    }

    /** A deposit type's inspector context. */
    static depositContext(app, deposit) {
        const types = GeologyTypes.current;
        const builtInShapes = new Set(types.deposits.filter((type) => !type.custom).map((type) => type.shape));
        const placed = GeologyTypeEditor.#placedOf(app, deposit.key);
        const count = app.geology.summary?.kinds?.[deposit.key] ?? 0;
        return {
            deposit,
            locked: WorldEditors.readOnly(app),
            palette: FILRODENSWMB.LABELS?.PRESETS || [],
            shapes: Object.entries(DEPOSIT_SHAPES).map(([shape, glyph]) => ({ shape, glyph, selected: shape === deposit.shape, builtIn: builtInShapes.has(shape) })),
            behaviours: KINDS.map((kind) => ({ value: kind, label: types.deposit(kind)?.name ?? kind, selected: kind === deposit.behavesLike })),
            onMap: deposit.custom ? format(placed === 1 ? "FILRODENSWMB.UI.GeologyDepositOnMapOne" : "FILRODENSWMB.UI.GeologyDepositOnMap", { count: placed.toLocaleString(platform.i18n.lang) }) : format("FILRODENSWMB.UI.GeologyDepositCount", { count: count.toLocaleString(platform.i18n.lang) }),
        };
    }
}

const ROCK_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/parts/inspector-rock-type.hbs";
const DEPOSIT_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/parts/inspector-deposit-type.hbs";

/** A custom rock type in the inspector. */
const ROCK_TYPE = Inspector.register(
    Object.freeze({
        id: "rockType",
        // Its delete's words at the inspector's foot (FA5c, see DeleteWords)
        deleteLabel: DeleteWords.rockType,
        icon: "strata",
        template: ROCK_TEMPLATE,
        find: (_app, { key }) => {
            const rock = GeologyTypes.current.rock(key);
            return rock?.custom ? rock : null;
        },
        header: (_app, rock) => ({ title: rock.name, subtitle: localize("FILRODENSWMB.UI.InspectorSubtitleRockType"), swatch: rock.hex }),
        context: (app, rock) => GeologyTypeEditor.rockContext(app, rock),
        apply: (app, rock, _ref, form) => GeologyTypeEditor.applyRock(app, rock, form.elements),
        actions: { delete: (app, rock) => GeologyTypeEditor.deleteRock(app, rock.key) },
    }),
);

/** A built-in rock type in the inspector: its colour. */
const BUILT_IN_ROCK = Inspector.register(
    Object.freeze({
        id: "builtInRockType",
        icon: "strata",
        template: ROCK_TEMPLATE,
        find: (_app, { key }) => {
            const rock = GeologyTypes.current.rock(key);
            return rock && !rock.custom ? rock : null;
        },
        header: (_app, rock) => ({ title: rock.name, subtitle: localize("FILRODENSWMB.UI.InspectorSubtitleBuiltInRockType"), swatch: rock.hex }),
        context: (app, rock) => GeologyTypeEditor.rockContext(app, rock),
        apply: (app, rock, _ref, form) => GeologyTypeEditor.applyBuiltInRock(app, rock, form.elements),
        actions: { defaultColour: (app, rock) => GeologyTypeEditor.defaultColour(app, rock) },
    }),
);

/** A custom deposit type in the inspector. */
const DEPOSIT_TYPE = Inspector.register(
    Object.freeze({
        id: "depositType",
        // Its delete's words at the inspector's foot (FA5c, see DeleteWords)
        deleteLabel: DeleteWords.depositType,
        icon: "scatter-plot",
        template: DEPOSIT_TEMPLATE,
        find: (_app, { key }) => {
            const deposit = GeologyTypes.current.deposit(key);
            return deposit?.custom ? deposit : null;
        },
        header: (_app, deposit) => ({ title: deposit.name, subtitle: localize("FILRODENSWMB.UI.InspectorSubtitleDepositType") }),
        context: (app, deposit) => GeologyTypeEditor.depositContext(app, deposit),
        apply: (app, deposit, _ref, form) => GeologyTypeEditor.applyDeposit(app, deposit, form.elements),
        actions: { delete: (app, deposit) => GeologyTypeEditor.deleteDeposit(app, deposit.key) },
    }),
);

/** A built-in deposit type in the inspector: read only. */
const BUILT_IN_DEPOSIT = Inspector.register(
    Object.freeze({
        id: "builtInDepositType",
        icon: "scatter-plot",
        template: DEPOSIT_TEMPLATE,
        find: (_app, { key }) => {
            const deposit = GeologyTypes.current.deposit(key);
            return deposit && !deposit.custom ? deposit : null;
        },
        header: (_app, deposit) => ({ title: deposit.name, subtitle: localize("FILRODENSWMB.UI.InspectorSubtitleBuiltInDepositType") }),
        context: (app, deposit) => GeologyTypeEditor.depositContext(app, deposit),
        apply: () => false,
        actions: {},
    }),
);

export const GEOLOGY_TYPE_KINDS = Object.freeze({ ROCK_TYPE, BUILT_IN_ROCK, DEPOSIT_TYPE, BUILT_IN_DEPOSIT });
