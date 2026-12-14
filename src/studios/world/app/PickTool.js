import { Inspector } from "./Inspector.js";
import { LabelEditor } from "./LabelEditor.js";
import { PinEditor } from "./PinEditor.js";
import { DecorationEditor, FaultEditor, RiverEditor } from "./FeatureEditors.js";
import { nearestLine } from "./LineReach.js";

/** The modes of the tools that place things (pins, labels), in toolbar order. */
export const PICK_MODES = Object.freeze(["select", "place"]);

/** The modes of pins and labels: the uiState key holding each one's mode, and its toolbar labels and icons. */
const PLACERS = Object.freeze({
    pin: {
        modeKey: "pinToolMode",
        labels: { select: "FILRODENSWMB.UI.PinModeSelect", place: "FILRODENSWMB.UI.PinModePlace" },
        icons: { select: "select", place: "add-location-alt" },
    },
    label: {
        modeKey: "labelToolMode",
        labels: { select: "FILRODENSWMB.UI.LabelModeSelect", place: "FILRODENSWMB.UI.LabelModePlace" },
        icons: { select: "select", place: "add-location-alt" },
    },
});

/**
 * Every Select mode this class runs, by the tool (and mode) it belongs to: whether the studio is
 * in it, what is under a map point (`{ kind, id, hit }`), and how the inspector opens on that.
 */
const PICKERS = Object.freeze({
    pin: {
        applies: (app) => app.activeTool === "infrastructure" && app.uiState.activeInfraMode === "pin",
        selecting: (app) => app.uiState.pinToolMode !== "place",
        itemAt: (app, x, y) => wrap("pin", app.canvasEngine?.hitTest(x, y, "pin")),
        // Ctrl+click opens it, as a click does: Select never removes; Place's Ctrl+click does (Ken's FA4c tests, A)
        open: (app, item) => PinEditor.open(app, item.id),
    },
    label: {
        applies: (app) => app.activeTool === "labels",
        selecting: (app) => app.uiState.labelToolMode !== "place",
        itemAt: (app, x, y) => wrap("label", app.canvasEngine?.hitTest(x, y, "label")),
        open: (app, item) => LabelEditor.open(app, { id: item.id, type: item.hit.parentType ?? "custom", layerId: item.hit.layerId ?? null }),
    },
    feature: {
        applies: (app) => app.activeTool === "features",
        selecting: (app) => app.uiState.activeFeatureMode === "select",
        // A fault is drawn with its area of effect around it, so a click anywhere in that picks it
        itemAt: (app, x, y) => nearestLine(app, x, y, [["river", app.manualRivers], ["fault", app.tectonicFaults, (fault) => fault.thickness ?? 0]]),
        open: (app, item) => (item.kind === "river" ? RiverEditor : FaultEditor).open(app, item.id),
    },
    decoration: {
        applies: (app) => app.activeTool === "cartography",
        selecting: (app) => app.uiState.cartographyMode !== "move",
        itemAt: (app, x, y) => wrap("decoration", app.canvasEngine?.hitTest(x, y, "decoration")),
        open: (app, item) => DecorationEditor.open(app, item.id),
    },
});

/** A canvas hit as a picked item. */
function wrap(kind, hit) {
    return hit ? { kind, id: hit.entityId, hit } : null;
}

/**
 * The Select modes of the tools whose objects the inspector shows and which have no pointer tool
 * of their own: pins (Pin mode) and labels, with Place beside it; rivers and faults; and
 * decorations (Cartography, with Move beside it). Regions, routes and a Guided map's land masks
 * have their own (RegionPainter, RouteTool, MaskTool since FA4c).
 *
 * Select does not edit: a click on an object opens it in the inspector, a click away closes it,
 * and nothing is placed, drawn or moved; Ctrl+click on a pin removes it, as in Place (FA4c §10, 6).
 * Escape never closes the inspector here (§10, 5). The map still takes the clicks while editing is
 * off (see MapTools, `picksWhenOff`). Every tool is in Select while nothing is being edited (see
 * MapStudio#returnToSelect).
 */
export class PickTool {
    /** Per-studio pointer tool, made once (see tool). */
    static #tools = new WeakMap();

    /** The picker for the studio's tool and mode, or null. */
    static #picker(app) {
        return Object.values(PICKERS).find((picker) => picker.applies(app)) ?? null;
    }

    /** Which of pins and labels the studio's tool places ("pin" or "label"), or null. */
    static which(app) {
        if (PICKERS.label.applies(app)) return "label";
        if (PICKERS.pin.applies(app)) return "pin";
        return null;
    }

    /** The mode of pins or labels (one of PICK_MODES); Select unless Place was chosen. */
    static mode(app, which = this.which(app)) {
        const placer = PLACERS[which];
        if (!placer) return null;
        return app.uiState[placer.modeKey] === "place" ? "place" : "select";
    }

    /** Whether the active tool is in a Select mode this class runs. */
    static selecting(app) {
        const picker = this.#picker(app);
        return !!picker && picker.selecting(app);
    }

    /** Sets the mode of pins or labels (a toolbar button's data-mode). @returns {boolean} Whether it was theirs to set. */
    static setMode(app, mode) {
        const placer = PLACERS[this.which(app)];
        if (!placer || !PICK_MODES.includes(mode)) return false;
        app.uiState[placer.modeKey] = mode;
        return true;
    }

    /** Editing starts in an editing mode: pins and labels in Place, Rivers and faults in River. */
    static settleForEditing(app) {
        const placer = PLACERS[this.which(app)];
        if (placer) app.uiState[placer.modeKey] = "place";
        if (PICKERS.feature.applies(app) && app.uiState.activeFeatureMode === "select") app.uiState.activeFeatureMode = "river";
    }

    /** The toolbar's modes for pins or labels: `{ value, active, icon, label }`. */
    static toolbarModes(app) {
        const which = this.which(app);
        const placer = PLACERS[which];
        if (!placer) return [];
        const mode = this.mode(app, which);
        return PICK_MODES.map((value) => ({ value, active: value === mode, icon: placer.icons[value], label: placer.labels[value] }));
    }

    /**
     * The canvas's pointer tool while a Select mode is on (see StudioCanvas.pointerToolProvider),
     * or null: a press on an object opens it in the inspector, a press away closes the inspector,
     * and a double-click opens too. Nothing is dragged.
     */
    static tool(app) {
        if (!this.selecting(app)) return null;
        if (!this.#tools.has(app)) {
            this.#tools.set(app, {
                down: (x, y) => this.#pick(app, x, y),
                move: () => {},
                up: () => {},
                hover: (x, y) => this.#setCursor(app, this.#picker(app)?.itemAt(app, x, y) ? "pointer" : "default"),
                doubleClick: (x, y) => this.#pick(app, x, y),
                leave: () => this.#setCursor(app, "default"),
            });
        }
        return this.#tools.get(app);
    }

    static #pick(app, x, y) {
        const picker = this.#picker(app);
        const item = picker?.itemAt(app, x, y);
        if (item) picker.open(app, item);
        else Inspector.close(app);
    }

    static #setCursor(app, cursor) {
        const canvas = app.canvasEngine?.app?.canvas ?? app.canvasEngine?.app?.view;
        if (canvas && canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }
}
