import { platform } from "../../../platform/index.js";
import { Inspector } from "../app/Inspector.js";
import { DepositEdits } from "./DepositEdits.js";
import { DepositText } from "./DepositText.js";
import { ROCK } from "./Geology.js";
import { DEPOSIT_VISIBILITIES } from "./GeologyFile.js";
import { LayerHistory } from "./LayerHistory.js";
import { GeologyTypes, depositSymbolPx } from "./GeologyTypes.js";
import { PAINTABLE, RockStrokes, rockOfCode } from "./RockStrokes.js";
import { PaintPick } from "../tools/PaintPick.js";
import { PaintPointer } from "../tools/PaintPointer.js";
import { PaintStrokes } from "../tools/PaintStrokes.js";
import { PaintedAreas } from "../app/PaintedAreas.js";
import { DeleteWords } from "../app/DeleteWords.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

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
 * Each edit is one step of the Geology map's own history (LayerHistory). The tool's state (the
 * pointer's object) is kept on the Geology map, which lives as long as the studio.
 */

/** The bar's modes, in order, with their icons. */
const MODES = Object.freeze([
    { value: "select", icon: "select", label: "FILRODENSWMB.UI.ModeSelect", tooltip: "FILRODENSWMB.UI.GeologyModeSelect" },
    { value: "paint", icon: "format-paint", label: "FILRODENSWMB.UI.ModePaint", tooltip: "FILRODENSWMB.UI.GeologyModePaint" },
    { value: "erase", icon: "ink-eraser", label: "FILRODENSWMB.UI.ModeErase", tooltip: "FILRODENSWMB.UI.GeologyModeErase" },
    { value: "place", icon: "add-location-alt", label: "FILRODENSWMB.UI.ModePlace", tooltip: "FILRODENSWMB.UI.GeologyModePlace" },
]);
export const GEOLOGY_MODES = Object.freeze(MODES.map((mode) => mode.value));
/** The modes that paint with the brush. */
const BRUSH_MODES = new Set(["paint", "erase"]);
/** How near a click must be to a deposit's symbol to pick it, in screen pixels past the symbol's radius. */
const PICK_MARGIN_PX = 6;
/** How far Zoom to frames a deposit: this many map pixels around it. */
const ZOOM_MARGIN_PX = 60;
/** Map pixels around a deposit that hovering Undo or Redo outlines (MapStudio's VECTOR_PREVIEW_PADDING, a pin's). */
const DEPOSIT_PREVIEW_PADDING = 50;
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

    /** Whether the mode paints with the brush (Paint or Erase). */
    static painting(app) {
        return BRUSH_MODES.has(this.mode(app));
    }

    /** A rock chosen on the bar is painted next: Erase gives way to Paint (FA4c 2.7, as the other maps' bars). */
    static chosen(app) {
        if (this.mode(app) === "erase") app.uiState.geologyMode = "paint";
    }

    /** The bar's modes, for the bar's mode group (see MapTools). */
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

    /** What the bar shows besides its modes (see toolbar-geologyRock.hbs; `paint` the shared brush's fields, toolbar-shared-paint.hbs). */
    static barContext(app) {
        const mode = this.mode(app);
        const rock = this.rock(app);
        const kind = this.kind(app);
        const rocks = GeologyTypes.current.rocks.map((type) => ({ id: type.key, name: type.name, selected: type.key === rock }));
        return {
            placing: mode === "place",
            paint: {
                brush: BRUSH_MODES.has(mode),
                // The rock painted stays on the bar in Erase, showing what erasing does, as the
                // Surface map's biome does (FA4c 2.7); a choice there goes back to Paint
                select: BRUSH_MODES.has(mode)
                    ? {
                          name: "geologyRock",
                          label: localize("FILRODENSWMB.UI.GeologyBarRock"),
                          placeholder: { value: "", text: localize("FILRODENSWMB.UI.GeologyBarEraseRock"), selected: mode === "erase" },
                          options: rocks.map((entry) => ({ value: entry.id, text: entry.name, selected: mode === "paint" && entry.selected })),
                      }
                    : null,
                pick: PaintPick.bar(app, mode === "paint", "FILRODENSWMB.UI.PickRockHint"),
            },
            kinds: GeologyTypes.current.deposits.map((type) => ({ id: type.key, name: type.name, symbol: type.symbol, selected: type.key === kind })),
        };
    }

    // ------------------------------------------------------------------ the panel

    /** The panel's context (see tools-geologyRock.hbs). */
    static panel(app) {
        const geology = app.geology;
        if (!geology.exists) return { making: true, line: localize("FILRODENSWMB.UI.GeologyMaking") };
        const summary = geology.summary;
        const chosen = Inspector.current(app)?.kind.id === DepositEditor.KIND.id ? Inspector.current(app).ref.id : null;
        const row = (deposit, what, removed = false) => ({ id: deposit.id, symbol: DepositText.symbol(deposit.kind), name: DepositText.name(deposit), what, removed, chosen: deposit.id === chosen });
        const edits = geology.depositEdits;
        return {
            painted: PaintedAreas.rows(geology.paintedRock.map(({ rock, share }) => ({ key: rock, share })), { nameOf: DepositText.rockName, colourOf: DepositText.rockColour, shareKey: "FILRODENSWMB.UI.GeologyPaintedShare", tinyKey: "FILRODENSWMB.UI.GeologyPaintedTiny" }),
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
        PaintedAreas.zoomTo(app, app.geology.paintedRock.find((area) => area.rock === rock)?.bounds);
    }

    /** Removes a deposit, one undo step. */
    static remove(app, id) {
        if (app.viewOnly) return false;
        const deposit = app.geology.deposit(id);
        if (!deposit) return false;
        const after = DepositEdits.remove(app.geology.depositEdits, deposit);
        if (!after) return false;
        return this.#recordDeposits(app, after, { key: "FILRODENSWMB.UI.GeologyUndoRemove", values: { name: DepositText.name(deposit) } }, deposit);
    }

    /** Brings back a generated deposit removed, one undo step. */
    static restore(app, id) {
        if (app.viewOnly) return false;
        const deposit = app.geology.generatedDeposit(id);
        const after = DepositEdits.restore(app.geology.depositEdits, id);
        if (!after || !deposit) return false;
        return this.#recordDeposits(app, after, { key: "FILRODENSWMB.UI.GeologyUndoBringBack", values: { name: DepositText.name({ ...deposit, ...(app.geology.depositEdits.edits?.[id] ?? {}) }) } }, deposit);
    }

    /** Places a deposit of the bar's type at a map point on land, one undo step, and opens it. */
    static place(app, x, y) {
        const geology = app.geology;
        const code = geology.rockAt(x, y);
        if (app.viewOnly || !code || code === ROCK.water) return false;
        const placed = DepositEdits.place(geology.depositEdits, { id: `h${platform.utils.randomID()}`, x, y, kind: this.kind(app), rock: rockOfCode(code) });
        if (!placed) return false;
        this.#recordDeposits(app, placed.edits, { key: "FILRODENSWMB.UI.GeologyUndoPlace", values: { type: DepositText.kindName(placed.deposit.kind) } }, placed.deposit);
        void DepositEditor.open(app, placed.deposit.id);
        return true;
    }

    /**
     * The area hovering Undo or Redo outlines for a step on one deposit: around its point, as a
     * pin's step is outlined on the Surface map (Ken, FA4b testing).
     * @param {{x: number, y: number}|null} deposit
     * @returns {{minX: number, minY: number, maxX: number, maxY: number}|null}
     */
    static bounds(deposit) {
        if (!Number.isFinite(deposit?.x) || !Number.isFinite(deposit?.y)) return null;
        return { minX: deposit.x - DEPOSIT_PREVIEW_PADDING, minY: deposit.y - DEPOSIT_PREVIEW_PADDING, maxX: deposit.x + DEPOSIT_PREVIEW_PADDING, maxY: deposit.y + DEPOSIT_PREVIEW_PADDING };
    }

    /** Gives the map new deposit edits as one undo step, outlined around the deposit it is on. */
    static #recordDeposits(app, after, label, deposit = null) {
        const geology = app.geology;
        const before = geology.depositEdits;
        geology.setDepositEdits(after);
        const bounds = GeologyRockTool.bounds(deposit);
        LayerHistory.push(geology, { type: "deposits", before, after, label, ...(bounds ? { bounds } : {}) });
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
            const distance = ExactMath.hypot(deposit.x - x, deposit.y - y);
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
     * one object per studio, the painting tools' shared pointer (PaintPointer, FA4c 2.2), whose
     * methods read the mode on every event. Select and Place take the press as their own.
     */
    static tool(app) {
        const geology = app.geology;
        geology.pointerTool ??= PaintPointer.make(app, {
            size: (app) => this.#size(app),
            brushing: (app) => BRUSH_MODES.has(this.mode(app)),
            stroking: (app) => app.geology.stroking,
            press: (app, x, y, event) => this.#press(app, x, y, event),
            picks: (app) => this.mode(app) === "paint",
            pick: (app, x, y) => this.#pick(app, x, y),
            begin: (app) => this.#begin(app),
            extend: (app, x, y) => this.#paintTo(app, x, y),
            end: (app) => this.#up(app),
            cursor: (app, x, y) => (this.depositAt(app, x, y) ? "pointer" : this.mode(app) === "place" ? "crosshair" : "default"),
        });
        return geology.pointerTool;
    }

    /** Ends a stroke whose release never arrived (the tool or mode changed), keeping what it painted. */
    static cancel(app) {
        if (app.geology.stroking) this.#up(app);
    }

    /** Select's and Place's press, and Ctrl+click on a deposit; nothing at all view only. Whether it took the press. */
    static #press(app, x, y, event) {
        if (app.viewOnly || !app.geology.exists) return true;
        const mode = this.mode(app);
        // Painting, erasing and placing are editing's: Select alone works with editing off
        if (mode !== "select" && !app.uiState.isEditMode) return true;
        if (BRUSH_MODES.has(mode)) return false;
        // Ctrl+click removes a deposit in Place only: Select never removes, Ctrl+click choosing
        // there as a click does (Ken's FA4c tests, A; it removed in Select before)
        if ((event?.ctrlKey || event?.metaKey) && mode === "place") {
            const deposit = this.depositAt(app, x, y);
            if (deposit) this.remove(app, deposit.id);
        } else if (mode === "select") {
            const deposit = this.depositAt(app, x, y);
            if (deposit) void this.choose(app, deposit.id);
            else if (Inspector.current(app)?.kind.id === DepositEditor.KIND.id) Inspector.close(app);
        } else if (mode === "place") this.place(app, x, y);
        return true;
    }

    /** A stroke begun: painting the bar's rock, or erasing. */
    static #begin(app) {
        app.geology.beginStroke(this.mode(app) === "erase" ? null : this.rock(app), this.#size(app));
        // The rock shown may have just got its own array (see beginStroke): the canvas takes it,
        // so the stroke's stamps are drawn as they are painted
        app.geologyEdited({ panel: false, inspector: false, history: false, dirty: false });
        return app.geology.stroking;
    }

    static #up(app) {
        const geology = app.geology;
        const done = geology.endStroke();
        if (!done) return;
        const label = done.stroke.rock ? { key: "FILRODENSWMB.UI.UndoStepPaint", values: { what: DepositText.rockName(done.stroke.rock) } } : { key: "FILRODENSWMB.UI.UndoStepErase", values: {} };
        LayerHistory.push(geology, { type: "strokes", before: done.before, after: done.after, label, bounds: RockStrokes.bounds(done.stroke) });
        app.geologyEdited();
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
        return PaintStrokes.size(app.uiState.brushSize);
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
            icon: "scatter-plot",
            template: "modules/filrodens-world-map-builder/templates/world/parts/inspector-deposit.hbs",
            // Its delete's words at the inspector's foot (FA5c, see DeleteWords)
            deleteLabel: DeleteWords.deposit,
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
        const bounds = GeologyRockTool.bounds(deposit);
        LayerHistory.push(app.geology, { type: "deposits", before, after, label: { key: "FILRODENSWMB.UI.UndoStepChange", values: { name: DepositText.name(deposit) } }, ...(bounds ? { bounds } : {}) });
        app.geologyEdited({ inspector: false });
        return true;
    }
}

/** The settings Rock and deposits keeps for the session (see MapSerializer.SESSION_SETTINGS). */
export const GEOLOGY_SESSION_DEFAULTS = Object.freeze({ geologyMode: "select", geologyRock: "granite", geologyDeposit: "ore" });
