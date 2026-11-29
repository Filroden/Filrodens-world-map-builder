import { platform } from "../../../platform/index.js";
import { Inspector } from "../app/Inspector.js";
import { DepositEdits } from "./DepositEdits.js";
import { DepositText } from "./DepositText.js";
import { ROCK } from "./Geology.js";
import { DEPOSIT_VISIBILITIES } from "./GeologyFile.js";
import { GeologyHistory } from "./GeologyHistory.js";
import { GeologyTypes, depositSymbolPx } from "./GeologyTypes.js";
import { PAINTABLE, ROCK_BRUSH, RockStrokes, rockOfCode } from "./RockStrokes.js";

/**
 * Rock and deposits, the Geology map's tool (Shape, after Map setup): its bar, its panel, its
 * pointer on the map, and the deposit inspector. Laid out as Rivers and faults is, since it too
 * both draws and places: the bar's modes are Select, Paint, Erase and Deposit, each with only its
 * own fields after them, and the panel lists what the user did.
 *
 * - **Select** (the mode while not editing): a click on a deposit opens it in the inspector.
 * - **Paint** paints the rock chosen on the bar, one undo step a stroke; Alt-click picks the rock
 *   under the pointer instead of painting.
 * - **Erase** puts back the rock made from the surface, as a stroke too.
 * - **Deposit** places a deposit of the type chosen on the bar where the map is clicked (on land),
 *   its rock read from under it, and opens it in the inspector.
 * - **Ctrl+click** on a deposit removes it, in Select and Deposit (as Ctrl+click deletes in the
 *   map's other tools): a generated one is kept as removed, a hand-placed one goes.
 *
 * Each edit is one step of the Geology map's own history (GeologyHistory). The tool's state (the
 * pointer's object) is kept on the Geology map, which lives as long as the studio.
 */

/** The bar's modes, in order, with their icons. */
const MODES = Object.freeze([
    { value: "select", icon: "select", label: "FILRODENSWMB.UI.ModeSelect", tooltip: "FILRODENSWMB.UI.GeologyModeSelect" },
    { value: "paint", icon: "format-paint", label: "FILRODENSWMB.UI.ModePaint", tooltip: "FILRODENSWMB.UI.GeologyModePaint" },
    { value: "erase", icon: "ink-eraser", label: "FILRODENSWMB.UI.ModeErase", tooltip: "FILRODENSWMB.UI.GeologyModeErase" },
    { value: "place", icon: "place", label: "FILRODENSWMB.UI.GeologyModePlaceShort", tooltip: "FILRODENSWMB.UI.GeologyModePlace" },
]);
export const GEOLOGY_MODES = Object.freeze(MODES.map((mode) => mode.value));
/** The modes that paint with the brush. */
const BRUSH_MODES = new Set(["paint", "erase"]);
/** How near a click must be to a deposit's symbol to pick it, in screen pixels past the symbol's radius. */
const PICK_MARGIN_PX = 6;
/** How far Zoom to frames a deposit: this many map pixels around it. */
const ZOOM_MARGIN_PX = 60;
/** A share (0 to 1) as a percentage. */
const PERCENT = 100;
/** The visibilities' names, as a pin's are given. */
const VISIBILITY_LABELS = Object.freeze({ all: "FILRODENSWMB.UI.VisibleToAll", gm: "FILRODENSWMB.UI.VisibleToGM", none: "FILRODENSWMB.UI.VisibleToNone" });

const localize = (key) => platform.i18n.localize(key);
const format = (key, values) => platform.i18n.format(key, values);

export class GeologyRockTool {
    /** The tool's id. */
    static ID = "geologyRock";

    /** The bar's mode: select, paint, erase or place. */
    static mode(app) {
        const mode = app.uiState.geologyMode;
        return GEOLOGY_MODES.includes(mode) ? mode : "select";
    }

    /** Sets the bar's mode; returns whether it edits the map (anything but Select). */
    static setMode(app, mode) {
        app.uiState.geologyMode = GEOLOGY_MODES.includes(mode) ? mode : "select";
        return app.uiState.geologyMode !== "select";
    }

    /** The bar's modes, for the bar's mode group (see MapStudio#barModeGroups). */
    static toolbarModes(app) {
        const current = this.mode(app);
        return MODES.map((mode) => ({ ...mode, active: mode.value === current }));
    }

    /** The rock painted next: the bar's (a rock type the world has), or Sedimentary. */
    static rock(app) {
        return GeologyTypes.current.rock(app.uiState.geologyRock) ? app.uiState.geologyRock : PAINTABLE[0];
    }

    /** The deposit type placed next: the bar's (a deposit type the world has), or Ore. */
    static kind(app) {
        return GeologyTypes.current.hasDeposit(app.uiState.geologyDeposit) ? app.uiState.geologyDeposit : GeologyTypes.current.deposits[0].key;
    }

    /** What the bar shows besides its modes (see toolbar-geologyRock.hbs). */
    static barContext(app) {
        const mode = this.mode(app);
        const rock = this.rock(app);
        const kind = this.kind(app);
        return {
            brush: BRUSH_MODES.has(mode),
            painting: mode === "paint",
            placing: mode === "place",
            rocks: GeologyTypes.current.rocks.map((type) => ({ id: type.key, name: type.name, selected: type.key === rock })),
            kinds: GeologyTypes.current.deposits.map((type) => ({ id: type.key, name: type.name, symbol: type.symbol, selected: type.key === kind })),
        };
    }

    // ------------------------------------------------------------------ the panel

    /** The panel's context (see tools-geologyRock.hbs). */
    static panel(app) {
        const geology = app.geology;
        if (!geology.exists) return { making: true, line: localize("FILRODENSWMB.UI.GeologyMaking") };
        const lang = platform.i18n.lang;
        const summary = geology.summary;
        const chosen = Inspector.current(app)?.kind.id === DepositEditor.KIND.id ? Inspector.current(app).ref.id : null;
        const row = (deposit, what, removed = false) => ({ id: deposit.id, symbol: DepositText.symbol(deposit.kind), name: DepositText.name(deposit), what, removed, chosen: deposit.id === chosen });
        const edits = geology.depositEdits;
        return {
            painted: geology.paintedRock.map(({ rock, share }) => ({ rock, name: DepositText.rockName(rock), colour: DepositText.rockColour(rock), area: GeologyRockTool.#paintedShare(share, lang) })),
            placed: (edits.hand ?? []).map((deposit) => row(deposit, format("FILRODENSWMB.UI.GeologyDepositWhat", { type: DepositText.kindName(deposit.kind), word: DepositText.richnessWord(deposit.richness) }))),
            changed: DepositEdits.changed(edits, geology.made.generatedDeposits).map(({ deposit, removed, fields }) => row(deposit, GeologyRockTool.#changedWhat(removed, fields), removed)),
            rocks: DepositText.rockKey(summary),
            kinds: DepositText.kindKey(summary),
        };
    }

    /** What a changed generated deposit is: removed, else hidden or GM only, else named or described. */
    static #changedWhat(removed, fields) {
        if (removed) return localize("FILRODENSWMB.UI.GeologyChangedRemoved");
        if (fields.visibility === "none") return localize("FILRODENSWMB.UI.VisibilityNone");
        if (fields.visibility === "gm") return localize("FILRODENSWMB.UI.VisibilityGMOnly");
        return localize(fields.name ? "FILRODENSWMB.UI.GeologyChangedNamed" : "FILRODENSWMB.UI.GeologyChangedDescribed");
    }

    // ------------------------------------------------------------------ the panel's and the map's actions

    /** Opens a deposit in the inspector (a row of the panel's lists, or a click in Select). */
    static choose(app, id) {
        if (!app.geology.deposit(id)) return Promise.resolve(false);
        return DepositEditor.open(app, id);
    }

    /** Zoom to a deposit (placed, generated or removed). */
    static zoomToDeposit(app, id) {
        const deposit = app.geology.deposit(id) ?? app.geology.generatedDeposit(id);
        if (!deposit) return;
        const m = ZOOM_MARGIN_PX;
        app.canvasEngine?.zoomToFeature([{ x: deposit.x - m, y: deposit.y - m }, { x: deposit.x + m, y: deposit.y + m }]);
    }

    /** Zoom to the rock of a type still painted (not the strokes, which Erase may have taken back). */
    static zoomToRock(app, rock) {
        const bounds = app.geology.paintedRock.find((area) => area.rock === rock)?.bounds;
        if (!bounds) return;
        app.canvasEngine?.zoomToFeature([{ x: bounds.minX, y: bounds.minY }, { x: bounds.maxX, y: bounds.maxY }]);
    }

    /** A painted rock's share of the land, as the rock list gives shares (a percentage to one place), or "under 0.1%" for less. */
    static #paintedShare(share, lang) {
        const percent = +(share * PERCENT).toFixed(1);
        if (percent === 0) return localize("FILRODENSWMB.UI.GeologyPaintedTiny");
        return format("FILRODENSWMB.UI.GeologyPaintedShare", { share: percent.toLocaleString(lang) });
    }

    /** Removes a deposit, one undo step. */
    static remove(app, id) {
        if (app.viewOnly) return false;
        const deposit = app.geology.deposit(id);
        if (!deposit) return false;
        const after = DepositEdits.remove(app.geology.depositEdits, deposit);
        if (!after) return false;
        return this.#recordDeposits(app, after, { key: "FILRODENSWMB.UI.GeologyUndoRemove", values: { name: DepositText.name(deposit) } });
    }

    /** Brings back a generated deposit removed, one undo step. */
    static restore(app, id) {
        if (app.viewOnly) return false;
        const deposit = app.geology.generatedDeposit(id);
        const after = DepositEdits.restore(app.geology.depositEdits, id);
        if (!after || !deposit) return false;
        return this.#recordDeposits(app, after, { key: "FILRODENSWMB.UI.GeologyUndoBringBack", values: { name: DepositText.name({ ...deposit, ...(app.geology.depositEdits.edits?.[id] ?? {}) }) } });
    }

    /** Places a deposit of the bar's type at a map point on land, one undo step, and opens it. */
    static place(app, x, y) {
        const geology = app.geology;
        const code = geology.rockAt(x, y);
        if (app.viewOnly || !code || code === ROCK.water) return false;
        const placed = DepositEdits.place(geology.depositEdits, { id: `h${platform.utils.randomID()}`, x, y, kind: this.kind(app), rock: rockOfCode(code) });
        if (!placed) return false;
        this.#recordDeposits(app, placed.edits, { key: "FILRODENSWMB.UI.GeologyUndoPlace", values: { type: DepositText.kindName(placed.deposit.kind) } });
        void DepositEditor.open(app, placed.deposit.id);
        return true;
    }

    /** Gives the map new deposit edits as one undo step. */
    static #recordDeposits(app, after, label) {
        const geology = app.geology;
        const before = geology.depositEdits;
        geology.setDepositEdits(after);
        GeologyHistory.push(geology, { type: "deposits", before, after, label });
        app.geologyEdited();
        return true;
    }

    /** The deposit drawn under a map point (nearest within its symbol, as drawn now), or null. */
    static depositAt(app, x, y) {
        const engine = app.canvasEngine;
        const scale = engine?.stage?.scale?.x || 1;
        const drawn = engine?.geologyLayer?.drawnDeposits ?? app.geology.made?.deposits ?? [];
        let best = null;
        let bestDistance = Infinity;
        for (const deposit of drawn) {
            // Within the symbol as drawn (a placed one's larger), and a margin round it
            const reach = (depositSymbolPx(deposit) + PICK_MARGIN_PX) / scale;
            const distance = Math.hypot(deposit.x - x, deposit.y - y);
            if (distance <= reach && distance <= bestDistance) {
                best = deposit;
                bestDistance = distance;
            }
        }
        return best;
    }

    // ------------------------------------------------------------------ the pointer

    /**
     * The canvas's pointer tool while Rock and deposits is open (see StudioCanvas.pointerToolProvider):
     * one object per studio, whose methods read the mode on every event.
     */
    static tool(app) {
        const geology = app.geology;
        geology.pointerTool ??= {
            down: (x, y, event) => this.#down(app, x, y, event),
            move: (x, y, event) => this.#move(app, x, y, event),
            up: () => this.#up(app),
            hover: (x, y) => this.#hover(app, x, y),
            doubleClick: () => {},
            leave: () => app.canvasEngine?.updateBrushCursor(null, null, 0, false),
        };
        return geology.pointerTool;
    }

    /** Ends a stroke whose release never arrived (the tool or mode changed), keeping what it painted. */
    static cancel(app) {
        if (app.geology.stroke) this.#up(app);
    }

    static #down(app, x, y, event) {
        if (app.viewOnly || !app.geology.exists) return;
        const mode = this.mode(app);
        if ((event?.ctrlKey || event?.metaKey) && mode !== "paint" && mode !== "erase") {
            const deposit = this.depositAt(app, x, y);
            if (deposit) this.remove(app, deposit.id);
            return;
        }
        if (mode === "select") {
            const deposit = this.depositAt(app, x, y);
            if (deposit) void this.choose(app, deposit.id);
            else if (Inspector.current(app)?.kind.id === DepositEditor.KIND.id) Inspector.close(app);
            return;
        }
        if (mode === "place") {
            this.place(app, x, y);
            return;
        }
        if (mode === "paint" && event?.altKey) {
            this.#pick(app, x, y);
            return;
        }
        app.geology.beginStroke(mode === "erase" ? null : this.rock(app), this.#size(app));
        // The rock shown may have just got its own array (see beginStroke): the canvas takes it,
        // so the stroke's stamps are drawn as they are painted
        app.geologyEdited({ panel: false, inspector: false, history: false, dirty: false });
        this.#paintTo(app, x, y);
    }

    static #move(app, x, y) {
        this.#hover(app, x, y);
        if (app.geology.stroke) this.#paintTo(app, x, y);
    }

    static #up(app) {
        const geology = app.geology;
        const done = geology.endStroke();
        if (!done) return;
        const label = done.stroke.rock ? { key: "FILRODENSWMB.UI.GeologyUndoPaint", values: { rock: DepositText.rockName(done.stroke.rock) } } : { key: "FILRODENSWMB.UI.GeologyUndoErase", values: {} };
        GeologyHistory.push(geology, { type: "strokes", before: done.before, after: done.after, label, bounds: RockStrokes.bounds(done.stroke) });
        app.geologyEdited();
    }

    static #hover(app, x, y) {
        const engine = app.canvasEngine;
        if (!engine) return;
        const brush = BRUSH_MODES.has(this.mode(app));
        engine.updateBrushCursor(x, y, this.#size(app), brush);
        const canvas = engine.app?.canvas ?? engine.app?.view;
        const cursor = brush ? "none" : this.depositAt(app, x, y) ? "pointer" : this.mode(app) === "place" ? "crosshair" : "default";
        if (canvas && canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }

    /** Paints the stroke under way on to a point, and draws the part it changed. */
    static #paintTo(app, x, y) {
        const bounds = app.geology.extendStroke(x, y);
        if (bounds) app.canvasEngine?.refreshGeologyRock(bounds);
    }

    /** Alt-click: the bar's rock becomes the rock under the pointer (painted or generated). */
    static #pick(app, x, y) {
        const rock = rockOfCode(app.geology.rockAt(x, y));
        if (!rock || !GeologyTypes.current.rock(rock)) return;
        app.uiState.geologyRock = rock;
        app.view?.render(["editToolbar"]);
    }

    /** The brush's radius (the bar's Size, shared with the Surface map's brushes). */
    static #size(app) {
        const size = Number(app.uiState.brushSize);
        return Number.isFinite(size) ? Math.min(ROCK_BRUSH.MAX_SIZE, Math.max(ROCK_BRUSH.MIN_SIZE, size)) : ROCK_BRUSH.DEFAULT_SIZE;
    }
}

/**
 * A deposit on the Geology map in the inspector (see Inspector's kinds, and inspector-deposit.hbs):
 * a hand-placed one's name, type, richness, visibility and description; a generated one's name,
 * visibility and description (Customise), with what it was made as below. Each field applies when
 * committed, one step of the Geology map's history.
 */
export class DepositEditor {
    /** @returns {Promise<boolean>} */
    static open(app, id, options) {
        return Inspector.open(app, this.KIND, { id }, options);
    }

    /** The visibility choices, the deposit's chosen. */
    static visibilities(selected) {
        return DEPOSIT_VISIBILITIES.map((value) => ({ value, label: VISIBILITY_LABELS[value], selected: value === (selected ?? "all") }));
    }

    static KIND = Inspector.register(
        Object.freeze({
            id: "deposit",
            template: "modules/filrodens-world-map-builder/templates/world/parts/inspector-deposit.hbs",
            find: (app, { id }) => app.geology?.deposit(id) ?? null,
            header: (_app, deposit) => ({
                title: DepositText.title(deposit),
                subtitle: localize(deposit.made === "hand" ? "FILRODENSWMB.UI.GeologyDepositPlaced" : "FILRODENSWMB.UI.GeologyDepositGenerated"),
            }),
            opened: (app) => app.geologyEdited({ panel: true, history: false, dirty: false }),
            closed: (app) => app.geologyEdited({ panel: true, history: false, dirty: false }),
            context: (app, deposit) => DepositEditor.#context(app, deposit),
            apply: (app, deposit, _ref, form) => DepositEditor.#apply(app, deposit, form),
            actions: {
                zoom: (app, deposit) => GeologyRockTool.zoomToDeposit(app, deposit.id),
                remove: (app, deposit) => GeologyRockTool.remove(app, deposit.id),
            },
        }),
    );

    static #context(app, deposit) {
        const placed = deposit.made === "hand";
        const rock = deposit.rock ?? rockOfCode(app.geology.rockAt(deposit.x, deposit.y));
        const facts = [
            ...(placed ? [] : [{ label: localize("FILRODENSWMB.UI.GeologyDepositType"), value: `${DepositText.symbol(deposit.kind)} ${DepositText.kindName(deposit.kind)}` }]),
            ...(placed ? [] : [{ label: localize("FILRODENSWMB.UI.GeologyRichness"), value: DepositText.richnessText(deposit.richness) }]),
            { label: localize("FILRODENSWMB.UI.GeologyRockLabel"), value: app.geology.paintedAt(deposit.x, deposit.y) ? format("FILRODENSWMB.UI.GeologyRockPainted", { rock: DepositText.rockName(rock) }) : DepositText.rockName(rock) },
        ];
        return {
            deposit: { placed, name: deposit.name ?? "", typeName: DepositText.typeName(deposit.kind), richness: deposit.richness, description: deposit.description ?? "" },
            kinds: GeologyTypes.current.deposits.map((type) => ({ id: type.key, name: type.name, symbol: type.symbol, selected: type.key === deposit.kind })),
            visibilities: DepositEditor.visibilities(deposit.visibility),
            facts,
        };
    }

    /** Reads the form and applies what changed as one undo step. */
    static #apply(app, deposit, form) {
        if (app.viewOnly) return false;
        const elements = form.elements;
        const fields = { name: elements.depositName?.value ?? "", visibility: elements.depositVisibility?.value ?? "all", description: elements.depositDescription?.value ?? "" };
        if (deposit.made === "hand") {
            if (elements.depositKind) fields.kind = elements.depositKind.value;
            if (elements.depositRichness) fields.richness = Number(elements.depositRichness.value);
        }
        const after = DepositEdits.change(app.geology.depositEdits, deposit, fields);
        if (!after) return false;
        const before = app.geology.depositEdits;
        app.geology.setDepositEdits(after);
        GeologyHistory.push(app.geology, { type: "deposits", before, after, label: { key: "FILRODENSWMB.UI.GeologyUndoChange", values: { name: DepositText.name(deposit) } } });
        app.geologyEdited({ inspector: false });
        return true;
    }
}

/** The settings Rock and deposits keeps for the session (see MapSerializer.SESSION_SETTINGS). */
export const GEOLOGY_SESSION_DEFAULTS = Object.freeze({ geologyMode: "select", geologyRock: "granite", geologyDeposit: "ore" });
