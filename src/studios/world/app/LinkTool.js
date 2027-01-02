import { FILRODENSWMB } from "../../../config.js";
import { LINK_KINDS, MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { CavernRemake } from "../layers/CavernRemake.js";
import { Inspector } from "./Inspector.js";
import { ListQuery } from "./ListQuery.js";
import { LinkStyles } from "./LinkStyles.js";
import { WorldLinks } from "./WorldLinks.js";
import { CanvasReach } from "../tools/CanvasReach.js";
import { DeleteWords } from "./DeleteWords.js";
import { WaysOut } from "./WaysOut.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * The Links tool (Populate, on the Surface map and every Underground map; Sub B2b3, boards Sb6 and
 * Sb6b): the world's links with an end on the map in view, listed in its panel, drawn on the map
 * with the reserved Link style (see LinkStyles) and chosen into the inspector.
 *
 * Editing is started and stopped with the state block (**Placing**), as on every editing tool.
 * **Select** works with editing off too, as pins' does (FA4c, decision 65): a click chooses a link
 * (within CanvasReach's reach on screen) and opens it in the inspector, a click on empty map lets go. Ctrl+click
 * on a link removes it in every mode (FA4c §10, 6); Escape never lets go of it (§10, 5). While
 * placing, the bar's modes:
 * - **Select:** as above; Delete removes the chosen link.
 * - **Place:** a click on a cavern places a link of the bar's **Kind**: a cave mouth (the Surface
 *   map and the top band; on the Surface map, over a cavern of the top band) or a shaft to the map
 *   below or above (between neighbouring bands, inside a cavern of the map in view).
 * - **Move:** drag a link to move it; a cave mouth reads the surface again where it is put.
 *
 * Every change is one undo step **of the map it is made on** (WorldLinks.change; plan §9), though
 * the link is the world's. A generated link moved or renamed is marked edited, so the generator
 * keeps it; one deleted stays deleted (the world's `removedLinks`).
 */

/** The bar's modes, in order, with their icons. */
const MODES = Object.freeze([
    { value: "select", icon: "select", label: "FILRODENSWMB.UI.ModeSelect", tooltip: "FILRODENSWMB.UI.LinkModeSelect" },
    { value: "place", icon: "add-location-alt", label: "FILRODENSWMB.UI.ModePlace", tooltip: "FILRODENSWMB.UI.LinkModePlace" },
    { value: "move", icon: "open-with", label: "FILRODENSWMB.UI.ModeMove", tooltip: "FILRODENSWMB.UI.LinkModeMove" },
]);
export const LINK_MODES = Object.freeze(MODES.map((mode) => mode.value));
/** Place's kinds: a cave mouth, a shaft to the map below, a shaft to the map above. */
export const LINK_PLACE_KINDS = Object.freeze(["caveMouth", "shaftDown", "shaftUp"]);
/** The links list's name for ListQuery, its rows' template, and its kinds' prefix for the map at the other end. */
const LIST = "link";
const ROWS_TEMPLATE = "modules/filrodens-world-map-builder/templates/world/parts/list-rows-link.hbs";
const TO_PREFIX = "to:";
/** Who may see a link, as a pin's visibility (Sub B2b3b). */
const VISIBILITY_CHOICES = Object.freeze([
    ["all", "FILRODENSWMB.UI.VisibleToAll"],
    ["gm", "FILRODENSWMB.UI.VisibleToGM"],
    ["none", "FILRODENSWMB.UI.VisibleToNone"],
]);
/** How far Zoom to frames a link, in map pixels at the world's scale, as a share of the map's longer side. */
const ZOOM_SHARE = 0.04;

/** The tool's working state on a map document (chosen link, drag), so switching maps never carries a drag across. */
const STATE = new WeakMap();

const localize = (key) => platform.i18n.localize(key);

export class LinkTool {
    /** The tool's id. */
    static ID = "links";

    /** The bar's mode. */
    static mode(app) {
        const mode = app.uiState.linkMode;
        return LINK_MODES.includes(mode) ? mode : "select";
    }

    /** Sets the bar's mode (a drag under way is dropped). */
    static setMode(app, mode) {
        app.uiState.linkMode = LINK_MODES.includes(mode) ? mode : "select";
        const state = LinkTool.#state(app);
        if (state) state.drag = null;
        LinkTool.refresh(app);
        return true;
    }

    /** The bar's modes (see MapStudio#barModeGroups). */
    static toolbarModes(app) {
        const current = this.mode(app);
        return MODES.map((mode) => ({ ...mode, active: mode.value === current }));
    }

    /**
     * The kinds Place offers on the map in view: a cave mouth on the Surface map (with a top band)
     * and on the top band (with the Surface map); a shaft down where a band lies below, up where one
     * lies above. Each with the map it joins.
     * @returns {{value: string, kind: string, other: string, label: string}[]}
     */
    static kinds(app) {
        const here = WorldLinks.here(app);
        const maps = WorldLinks.maps(app);
        if (!here) return [];
        const kinds = [];
        const at = maps.bands.indexOf(here);
        const shaft = (value, other) => kinds.push({ value, kind: LINK_KINDS.SHAFT, other, label: platform.i18n.format(value === "shaftDown" ? "FILRODENSWMB.UI.LinkKindShaftDown" : "FILRODENSWMB.UI.LinkKindShaftUp", { map: WorldLinks.mapName(app, other) }) });
        // A landing (Layers 4) between the Aerial map and the Surface map, placed by hand from either
        const landing = (other) => kinds.push({ value: "landing", kind: LINK_KINDS.LANDING, other, label: platform.i18n.format("FILRODENSWMB.UI.LinkKindLandingTo", { map: WorldLinks.mapName(app, other) }) });
        if (here === maps.aerial && maps.surface) landing(maps.surface);
        if (here === maps.surface && maps.aerial && app.aerial?.made?.exists) landing(maps.aerial);
        if (here === maps.surface && maps.bands.length) kinds.push({ value: "caveMouth", kind: LINK_KINDS.CAVE_MOUTH, other: maps.bands[0], label: localize("FILRODENSWMB.UI.LinkKindCaveMouth") });
        if (at === 0 && maps.surface) kinds.push({ value: "caveMouth", kind: LINK_KINDS.CAVE_MOUTH, other: maps.surface, label: localize("FILRODENSWMB.UI.LinkKindCaveMouth") });
        if (at >= 0 && at + 1 < maps.bands.length) shaft("shaftDown", maps.bands[at + 1]);
        if (at > 0) shaft("shaftUp", maps.bands[at - 1]);
        return kinds;
    }

    /** Place's kind on the map in view: the bar's, if the map offers it, else its first. */
    static kind(app) {
        const kinds = LinkTool.kinds(app);
        return kinds.find((kind) => kind.value === app.uiState.linkKind) ?? kinds[0] ?? null;
    }

    /** What the bar shows besides its modes (see toolbar-links.hbs). */
    static barContext(app) {
        const kinds = LinkTool.kinds(app);
        const current = LinkTool.kind(app);
        const chosen = LinkTool.chosen(app);
        const link = chosen ? WorldLinks.find(app, chosen) : null;
        return {
            placing: this.mode(app) === "place",
            kinds: kinds.map((kind) => ({ value: kind.value, label: kind.label, selected: kind.value === current?.value })),
            none: !kinds.length ? localize("FILRODENSWMB.UI.LinksNoneToJoin") : null,
            chosen: link ? WorldLinks.nameOf(link) : null,
        };
    }

    // ------------------------------------------------------------------ the panel

    /**
     * The panel's context (see tools-links.hbs; board Sb6; since Sub B2b3b the pins and routes
     * lists' look and tools, Ken 2026-12-06): the links on the map in view as a list searched and
     * filtered (kind, who made it, the map at the other end), its rows rendered only when they change
     * (see ListQuery); what the generator placed; how Place works on this map.
     */
    static async panel(app) {
        const { i18n } = platform;
        const here = WorldLinks.here(app);
        if (!here) return { none: localize("FILRODENSWMB.UI.LinksNoMap") };
        const view = ListQuery.view(app, LIST, LinkTool.rows(app), LinkTool.listKinds(app), { kept: true });
        const { version } = await ListQuery.html(app, LIST, ROWS_TEMPLATE, { rows: view.rows, noMatches: view.controls.noMatches, readOnly: LinkTool.#readOnly(app) }, (row) => [row.id, row.name, row.icon, row.line, row.visibility, row.generated, row.locked, row.edited, row.stale, row.seat]);
        const generated = WorldLinks.all(app).filter((link) => link.generated);
        const count = (kind) => generated.filter((link) => link.kind === kind).length;
        // The Aerial map's (Layers 4): its anchors, one under each island the model made
        if (app.mapType === MAP_TYPES.AERIAL) {
            const anchors = count(LINK_KINDS.SKY_ANCHOR);
            return {
                list: { ...view, rows: null, version, selected: LinkTool.chosen(app) ?? "" },
                generated: anchors ? i18n.format("FILRODENSWMB.UI.LinksGeneratedSky", { anchors: Measure.counted("FILRODENSWMB.UI.CountSkyAnchors", anchors) }) : localize("FILRODENSWMB.UI.LinksGeneratedNoneSky"),
                placeLine: LinkTool.kinds(app).length ? localize("FILRODENSWMB.UI.LinksPlaceAerial") : localize("FILRODENSWMB.UI.LinksNoneToJoin"),
                later: null,
                readOnly: LinkTool.#readOnly(app),
            };
        }
        return {
            list: { ...view, rows: null, version, selected: LinkTool.chosen(app) ?? "" },
            generated: generated.length ? i18n.format("FILRODENSWMB.UI.LinksGenerated", { mouths: Measure.counted("FILRODENSWMB.UI.CountCaveMouths", count(LINK_KINDS.CAVE_MOUTH)), shafts: Measure.counted("FILRODENSWMB.UI.CountShafts", count(LINK_KINDS.SHAFT)) }) : localize("FILRODENSWMB.UI.LinksGeneratedNone"),
            placeLine: LinkTool.kinds(app).length ? localize(app.mapType === MAP_TYPES.SURFACE ? "FILRODENSWMB.UI.LinksPlaceSurface" : "FILRODENSWMB.UI.LinksPlaceUnderground") : localize("FILRODENSWMB.UI.LinksNoneToJoin"),
            later: localize("FILRODENSWMB.UI.LinkKindsLater"),
            readOnly: LinkTool.#readOnly(app),
        };
    }

    /**
     * The list's rows (see ListQuery): every link on the map in view, by name, with its kind and
     * the map at its other end (also a kind the filter finds it by), who made it, its Lock, its
     * visibility, whether its reading is out of date and whether it has a settlement at each end.
     */
    static rows(app) {
        const here = WorldLinks.here(app);
        if (!here) return [];
        const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
        return WorldLinks.on(app, here)
            .map((link) => {
                const other = WorldLinks.otherEnd(link, here);
                return {
                    id: link.id,
                    name: WorldLinks.nameOf(link),
                    kind: link.kind,
                    icon: LinkStyles.iconOf(link, here),
                    also: [`${TO_PREFIX}${other}`],
                    line: platform.i18n.format("FILRODENSWMB.UI.LinkRowTo", { kind: LinkTool.kindName(link), map: WorldLinks.mapName(app, other) }),
                    visibility: link.visibility ?? "all",
                    generated: !!link.generated,
                    locked: link.generated?.locked === true,
                    edited: link.generated?.edited === true,
                    stale: WorldLinks.stale(app, link),
                    seat: link.seat === true,
                };
            })
            .sort((a, b) => collator.compare(a.name, b.name));
    }

    /** The list's kinds (besides All): Cave mouth and Shaft, then each map a link here leads to. */
    static listKinds(app) {
        const here = WorldLinks.here(app);
        const kinds = { [LINK_KINDS.CAVE_MOUTH]: "FILRODENSWMB.UI.LinkKindCaveMouth", [LINK_KINDS.SHAFT]: "FILRODENSWMB.UI.LinkKindShaft" };
        // Sky anchors and landings where the world has an Aerial map (Layers 4)
        if (WorldLinks.maps(app).aerial) for (const kind of [LINK_KINDS.SKY_ANCHOR, LINK_KINDS.LANDING]) kinds[kind] = FILRODENSWMB.LINKS.KINDS[kind].label;
        if (!here) return kinds;
        const others = [...new Set(WorldLinks.on(app, here).map((link) => WorldLinks.otherEnd(link, here)))];
        // A map's name is shown as it is (localize gives back what is not a key)
        for (const other of others) kinds[`${TO_PREFIX}${other}`] = platform.i18n.format("FILRODENSWMB.UI.LinkLeadsToFilter", { map: WorldLinks.mapName(app, other) });
        return kinds;
    }

    /** A link's visibility moved on (Everyone, GM only, Hidden), one undo step of the map in view. */
    static cycleVisibility(app, id) {
        const link = WorldLinks.find(app, id);
        if (!link || LinkTool.#readOnly(app)) return false;
        const states = FILRODENSWMB.UI.VISIBILITY_STATES;
        const next = states[(states.indexOf(link.visibility ?? "all") + 1) % states.length];
        return LinkTool.update(app, id, { visibility: next }, "FILRODENSWMB.UI.LinkUndoVisibility");
    }

    /** A generated link's Lock turned on or off, one undo step of the map in view. */
    static toggleLock(app, id) {
        const link = WorldLinks.find(app, id);
        if (!link?.generated) return false;
        return LinkTool.update(app, id, { locked: !link.generated.locked }, "FILRODENSWMB.UI.LinkUndoLock");
    }

    /**
     * What Inspect's fold reads of a link beside what it joins (see LinkKinds): how it was made, and
     * for a cave mouth the surface above it as read, said when out of date.
     * @returns {{label: string, value: string}[]}
     */
    static inspectRows(app, link) {
        const context = LinkEditor.context(app, link);
        const rows = [{ label: localize("FILRODENSWMB.UI.UndergroundMade"), value: localize(LinkTool.madeKey(link)) }, ...(context.surface ?? [])];
        if (link.seat) rows.push({ label: localize("FILRODENSWMB.UI.LinkSeatShort"), value: context.seat.lines.join("; ") || localize("FILRODENSWMB.UI.LinkSeatNotRun") });
        if (context.stale) rows.push({ label: localize("FILRODENSWMB.UI.LinkRead"), value: localize("FILRODENSWMB.UI.LinkReadOld") });
        return rows;
    }

    /** How a link was made, as a key: placed by hand, generated, generated then edited, generated and locked. */
    static madeKey(link) {
        if (!link?.generated) return "FILRODENSWMB.UI.LinkMadeByHand";
        if (link.generated.locked) return "FILRODENSWMB.UI.LinkMadeLocked";
        return link.generated.edited ? "FILRODENSWMB.UI.LinkMadeEdited" : "FILRODENSWMB.UI.LinkMadeGenerated";
    }

    /** A link's kind as words ("Cave mouth", "Shaft"). */
    static kindName(link) {
        return WorldLinks.kindName(link);
    }

    // ------------------------------------------------------------------ the chosen link

    /** The link chosen on the map in view (its id), or null. */
    static chosen(app) {
        const state = LinkTool.#state(app);
        if (state?.chosen && !WorldLinks.find(app, state.chosen)) state.chosen = null;
        return state?.chosen ?? null;
    }

    /** Chooses a link (opening it in the inspector), or none. */
    static choose(app, id, { open = true } = {}) {
        const state = LinkTool.#state(app);
        if (!state) return;
        state.chosen = id && WorldLinks.find(app, id) ? id : null;
        if (state.chosen && open) void LinkEditor.open(app, state.chosen, { keepFocus: true });
        else if (!state.chosen && Inspector.current(app)?.kind.id === LinkEditor.KIND.id) Inspector.close(app);
        LinkTool.refresh(app);
        app.view?.render(["editToolbar", "context"]);
    }

    /** Zoom to a link on the map in view. */
    static zoomTo(app, id) {
        const link = WorldLinks.find(app, id);
        if (!link) return;
        const at = WorldLinks.toMap(app, link);
        const m = Math.max(app.mapWidth, app.mapHeight) * ZOOM_SHARE;
        app.canvasEngine?.zoomToFeature([{ x: at.x - m, y: at.y - m }, { x: at.x + m, y: at.y + m }]);
    }

    /**
     * Go to the other end (board Sb6): the map at a link's other end shown, the link chosen there
     * and framed, and the inspector open on it.
     */
    static async goToOtherEnd(app, id) {
        const link = WorldLinks.find(app, id);
        const here = WorldLinks.here(app);
        if (!link || !here) return;
        const other = WorldLinks.otherEnd(link, here);
        const maps = WorldLinks.maps(app);
        if (other === maps.surface) await app.showMap();
        else await app.showLayer(other);
        if (WorldLinks.here(app) !== other) return;
        if (app.activeTool !== LinkTool.ID) await app.switchTool?.(LinkTool.ID, { force: true });
        LinkTool.choose(app, id);
        LinkTool.zoomTo(app, id);
    }

    /** Deletes a link, one undo step of the map in view; a generated one stays deleted. */
    static remove(app, id) {
        const link = WorldLinks.find(app, id);
        if (!link || LinkTool.#readOnly(app)) return false;
        const removed = link.generated ? [...new Set([...(app.removedLinks ?? []), link.id])] : undefined;
        const done = WorldLinks.change(app, WorldLinks.all(app).filter((each) => each.id !== id), { key: "FILRODENSWMB.UI.UndoStepDelete", values: { name: WorldLinks.nameOf(link) } }, removed);
        if (done) LinkTool.choose(app, null);
        return done;
    }

    /**
     * Changes a link's fields, one undo step of the map in view; a generated link moved or renamed
     * is marked edited, and a cave mouth moved reads the surface again.
     * @param {object} app
     * @param {string} id
     * @param {{name?: string, x?: number, y?: number, locked?: boolean, visibility?: string, seat?: boolean}} fields
     * @param {string} key - The step's name, for Undo.
     */
    static update(app, id, fields, key) {
        const link = WorldLinks.find(app, id);
        if (!link || LinkTool.#readOnly(app)) return false;
        const next = { ...link };
        if (fields.name !== undefined) {
            const name = String(fields.name).trim();
            if (name) next.name = name;
            else delete next.name;
        }
        if (fields.visibility !== undefined) {
            if (fields.visibility === "all") delete next.visibility;
            else next.visibility = fields.visibility;
        }
        if (fields.seat !== undefined) {
            if (fields.seat) next.seat = true;
            else delete next.seat;
        }
        const moved = fields.x !== undefined && (fields.x !== link.x || fields.y !== link.y);
        if (moved) {
            next.x = fields.x;
            next.y = fields.y;
            next.reading = WorldLinks.readingOf(app, next);
        }
        if (next.generated) {
            // Moved, renamed, given another visibility or a settlement at each end: the reader's, kept by the generator
            const edited = next.generated.edited || moved || fields.visibility !== undefined || fields.seat !== undefined || (fields.name !== undefined && (next.name ?? "") !== (link.name ?? ""));
            next.generated = { ...next.generated, edited, locked: fields.locked ?? next.generated.locked };
        }
        const links = WorldLinks.all(app).map((each) => (each.id === id ? next : each));
        return WorldLinks.change(app, WorldLinks.asLinks(app, links), { key, values: { name: WorldLinks.nameOf(next) } });
    }

    /** Reads the surface above a cave mouth again (Read from an older surface), one undo step. */
    static reread(app, id) {
        const link = WorldLinks.find(app, id);
        if (!link || !WorldLinks.readsSurface(link) || LinkTool.#readOnly(app)) return false;
        const reading = WorldLinks.readingOf(app, link);
        if (!reading) return false;
        const links = WorldLinks.all(app).map((each) => (each.id === id ? { ...link, reading } : each));
        return WorldLinks.change(app, links, { key: "FILRODENSWMB.UI.LinkUndoRead", values: { name: WorldLinks.nameOf(link) } });
    }

    /**
     * Places a link by hand at a map point, of Place's kind, one undo step; null when the point is
     * not over a cavern it can join.
     * @returns {object|null} The link placed.
     */
    static place(app, x, y, reach = 0) {
        const kind = LinkTool.kind(app);
        const here = WorldLinks.here(app);
        if (!kind || !here || LinkTool.#readOnly(app)) return null;
        const root = WorldLinks.toRoot(app, x, y);
        if (kind.kind === LINK_KINDS.LANDING) {
            // A landing stands on an island (Layers 4), on the Aerial map or above the Surface map
            if (!app.aerial?.made?.islandAt(x, y, reach)) {
                platform.notify.info(localize("FILRODENSWMB.UI.LinkPlaceNoIsland"));
                return null;
            }
        } else {
            // Over a cavern: the map in view's, or on the Surface map the top band's beneath
            const band = app.underground?.find(app.mapType === MAP_TYPES.SURFACE ? kind.other : here);
            if (!band?.exists || !CavernRemake.cavernAt(band.caverns, root.x, root.y, reach / (band.frame?.().zoom ?? 1))) {
                platform.notify.info(localize("FILRODENSWMB.UI.LinkPlaceNoCavern"));
                return null;
            }
        }
        const surfaceEnd = kind.kind === LINK_KINDS.CAVE_MOUTH;
        // The upper end the map in view where the other end lies below it
        const below = kind.value === "shaftDown" || (surfaceEnd && here === WorldLinks.maps(app).surface) || (kind.kind === LINK_KINDS.LANDING && here === WorldLinks.maps(app).aerial);
        const link = {
            id: `h${platform.utils.randomID()}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40),
            kind: kind.kind,
            x: root.x,
            y: root.y,
            upper: below ? here : kind.other,
            lower: below ? kind.other : here,
            place: null,
            reading: null,
            generated: null,
        };
        link.reading = WorldLinks.readingOf(app, link);
        // Named as the generator names its own (Sub B2b3b), so its name can be shown on the map
        link.name = WorldLinks.nameFor(app, link);
        const links = WorldLinks.asLinks(app, [...WorldLinks.all(app), link]);
        const placed = links.find((each) => each.id === link.id);
        if (!placed) return null;
        WorldLinks.change(app, links, { key: "FILRODENSWMB.UI.LinkUndoPlace", values: { name: WorldLinks.nameOf(placed) } });
        LinkTool.choose(app, placed.id);
        return placed;
    }

    // ------------------------------------------------------------------ the pointer

    /** The canvas's pointer tool while the Links tool is placing (see StudioCanvas.pointerToolProvider). */
    static tool(app) {
        app.linkPointerTool ??= {
            down: (x, y, event) => this.#down(app, x, y, event),
            move: (x, y) => this.#move(app, x, y),
            up: (x, y) => this.#up(app, x, y),
            hover: (x, y) => this.#hover(app, x, y),
            doubleClick: () => {},
            leave: () => {},
        };
        return app.linkPointerTool;
    }

    /** Drops a drag under way (the tool or the map changed), keeping the chosen link. */
    static cancel(app) {
        const state = LinkTool.#state(app);
        if (!state) return;
        state.drag = null;
        state.press = null;
        LinkTool.refresh(app);
    }

    /**
     * Delete while placing: the chosen link deleted. Escape never lets go of it (FA4c §10, 5).
     * @returns {boolean} Whether the key was the tool's.
     */
    static handleKey(app, event) {
        const state = LinkTool.#state(app);
        // Delete removes the chosen link in Place and Move; Select never removes (Ken's FA4c tests, A)
        if (!state?.chosen || !app.uiState.isEditMode || LinkTool.mode(app) === "select") return false;
        if (event.key === "Delete" || event.key === "Backspace") return (LinkTool.remove(app, state.chosen), true);
        return false;
    }

    /**
     * The link with an end on the map in view nearest a map point, within `reach` map pixels of
     * where it is drawn, or null.
     */
    static linkAt(app, x, y, reach) {
        const here = WorldLinks.here(app);
        if (!here || !LinkTool.shown(app)) return null;
        const frame = WorldLinks.frame(app);
        let best = null;
        for (const link of WorldLinks.on(app, here)) {
            const at = WorldLinks.toMap(app, link, frame);
            const distance = ExactMath.hypot(at.x - x, at.y - y);
            if (distance <= reach && (!best || distance < best.distance)) best = { link, distance };
        }
        return best?.link ?? null;
    }

    /** How near (map pixels) a press must be to a link to take it: its drawn size, or the canvas tools' pick reach (CanvasReach). */
    static #reach(app) {
        const drawn = (app.canvasEngine?.linkSize?.(LinkStyles.look().scale) ?? 0) / 2;
        return Math.max(drawn, CanvasReach.pick(app));
    }

    static #down(app, x, y, event) {
        const state = LinkTool.#state(app);
        if (!state) return;
        const reach = LinkTool.#reach(app);
        const mode = this.mode(app);
        const readOnly = LinkTool.#readOnly(app);
        // Ctrl+click on a link removes it in Place and Move with editing on; in Select, or with
        // editing off, it chooses as a click does (Select never removes: Ken's FA4c tests, A)
        if ((event?.ctrlKey || event?.metaKey) && mode !== "select" && app.uiState.isEditMode) {
            state.press = null;
            const hit = LinkTool.linkAt(app, x, y, reach);
            if (hit && !readOnly) LinkTool.remove(app, hit.id);
            return;
        }
        // Editing off, or links that can't be changed here: Select chooses and lets go, nothing more
        if (!app.uiState.isEditMode || readOnly) {
            if (mode === "select") LinkTool.choose(app, LinkTool.linkAt(app, x, y, reach)?.id ?? null);
            return;
        }
        state.press = { x, y, moved: false };
        if (mode === "place") return;
        const hit = LinkTool.linkAt(app, x, y, reach);
        if (hit && hit.id !== state.chosen) LinkTool.choose(app, hit.id);
        else if (!hit && mode === "select") LinkTool.choose(app, null);
        if (hit && mode === "move") {
            const at = WorldLinks.toMap(app, hit);
            state.drag = { id: hit.id, x: at.x, y: at.y, dx: at.x - x, dy: at.y - y };
        }
    }

    static #move(app, x, y) {
        const state = LinkTool.#state(app);
        if (!state?.press) return this.#hover(app, x, y);
        if (!state.press.moved && CanvasReach.dragged(app, state.press, x, y)) state.press.moved = true;
        if (!state.drag) return;
        state.drag.x = x + state.drag.dx;
        state.drag.y = y + state.drag.dy;
        LinkTool.refresh(app);
    }

    static #up(app, x, y) {
        const state = LinkTool.#state(app);
        if (!state) return;
        const press = state.press;
        state.press = null;
        const mode = this.mode(app);
        if (mode === "place") {
            if (press && !press.moved) LinkTool.place(app, x, y, LinkTool.#reach(app));
            return;
        }
        const drag = state.drag;
        state.drag = null;
        if (!drag || !press?.moved) return LinkTool.refresh(app);
        const root = WorldLinks.toRoot(app, drag.x, drag.y);
        LinkTool.update(app, drag.id, { x: root.x, y: root.y }, "FILRODENSWMB.UI.UndoStepMove");
        if (Inspector.shows(app, LinkEditor.KIND.id, drag.id)) void LinkEditor.open(app, drag.id, { keepFocus: true });
    }

    static #hover(app, x, y) {
        const engine = app.canvasEngine;
        const canvas = engine?.app?.canvas ?? engine?.app?.view;
        if (!canvas) return;
        const mode = this.mode(app);
        const over = mode === "place" ? null : LinkTool.linkAt(app, x, y, LinkTool.#reach(app));
        const cursor = mode === "place" ? "crosshair" : over ? (mode === "move" ? "move" : "pointer") : "default";
        if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }

    /** Whether the world's links can't be changed here: view only, or a held regional world's (its parent's). */
    static #readOnly(app) {
        return !!app.viewOnly || !!app.world?.held;
    }

    /** The tool's state on the map document in view (made on first use). */
    static #state(app) {
        const document = app.document;
        if (!document) return null;
        let state = STATE.get(document);
        if (!state) {
            state = { chosen: null, drag: null, press: null };
            STATE.set(document, state);
        }
        return state;
    }

    // ------------------------------------------------------------------ drawing

    /** Whether Show's Links part is on. */
    static shown(app) {
        return app.uiState?.linksShown !== false;
    }

    /**
     * Draws the links with an end on the map in view (StudioCanvas.renderLinks), with the Link
     * style, the chosen one ringed and one being dragged where it would go; none off Show's Links,
     * or on the Geology map. A settlement's way out over its pin is drawn as a badge on it, and a
     * link the detail level hides is not drawn (B3c; see WaysOut), except while this tool is open.
     */
    static refresh(app) {
        const engine = app.canvasEngine;
        if (!engine?.renderLinks) return;
        const here = WorldLinks.here(app);
        if (!here || !LinkTool.shown(app) || app.inSettlement) return engine.renderLinks([]);
        // Each drawn as the way it leads from here (B2b3d)
        const looks = { down: LinkStyles.look("down"), up: LinkStyles.look("up") };
        // Their names in the Link label style (Sub B2b3b), found by Show's Labels rows by its id
        const { id: quickStyle, name: _styleName, ...labelStyle } = LinkStyles.labelOf(app);
        const state = LinkTool.#state(app);
        const chosen = app.activeTool === LinkTool.ID || Inspector.current(app)?.kind.id === LinkEditor.KIND.id ? state?.chosen : null;
        const frame = WorldLinks.frame(app);
        const open = app.activeTool === LinkTool.ID;
        const points = WorldLinks.on(app, here).map((link) => ({ id: link.id, link, ...(state?.drag?.id === link.id ? state.drag : WorldLinks.toMap(app, link, frame)) }));
        const placed = open ? null : WaysOut.placed(app, points);
        const drawn = [];
        for (const { link, x, y } of points) {
            if (placed && !placed.has(link.id)) continue;
            const badge = placed?.get(link.id) ?? null;
            const look = looks[LinkStyles.direction(link, here)];
            // A badge leaves its name to the pin's
            drawn.push({ id: link.id, x: badge?.x ?? x, y: badge?.y ?? y, path: look.path, color: look.color, scale: badge?.scale ?? look.scale, chosen: link.id === chosen, visibility: link.visibility ?? "all", name: badge ? null : (link.name ?? null), badge: !!badge, label: { ...labelStyle, quickStyle, visibility: link.visibility ?? "all" } });
        }
        engine.renderLinks(drawn);
    }
}

/**
 * A link in the inspector (inspector-link.hbs; board Sb6): its name and kind, what it joins and how
 * it was made (with Lock for a generated one), the surface above a cave mouth as it was read (Read
 * from an older surface when the Surface map has changed there since), Go to the other end, Zoom to
 * and Delete link. **A settlement at each end** (Layers 2.5b; see LinkSeats) says what each map's
 * last run built there, or why it could not.
 */
export class LinkEditor {
    /** @returns {Promise<boolean>} */
    static open(app, id, options) {
        return Inspector.open(app, this.KIND, { id }, options);
    }

    static KIND = Inspector.register(
        Object.freeze({
            id: "link",
            icon: "link-vertical",
            template: "modules/filrodens-world-map-builder/templates/world/parts/inspector-link.hbs",
            // Its delete's words at the inspector's foot (FA5c, see DeleteWords)
            deleteLabel: (context) => (context.readOnly ? null : DeleteWords.link),
            find: (app, { id }) => (WorldLinks.here(app) ? WorldLinks.find(app, id) : null),
            header: (app, link) => ({ title: WorldLinks.nameOf(link), subtitle: LinkTool.kindName(link) }),
            opened: (app, link) => {
                if (LinkTool.chosen(app) !== link.id) LinkTool.choose(app, link.id, { open: false });
            },
            closed: (app) => LinkTool.refresh(app),
            context: (app, link) => LinkEditor.context(app, link),
            apply: (app, link, _ref, form) => LinkEditor.#apply(app, link, form),
            actions: {
                go: (app, link) => LinkTool.goToOtherEnd(app, link.id),
                zoom: (app, link) => LinkTool.zoomTo(app, link.id),
                delete: (app, link) => LinkTool.remove(app, link.id),
                read: (app, link) => LinkTool.reread(app, link.id) && LinkEditor.open(app, link.id, { keepFocus: true }),
                lock: (app, link) => LinkTool.update(app, link.id, { locked: !link.generated?.locked }, "FILRODENSWMB.UI.LinkUndoLock"),
            },
        }),
    );

    /** The inspector's context. */
    static context(app, link) {
        const { i18n } = platform;
        const lang = i18n.lang;
        const here = WorldLinks.here(app);
        const other = WorldLinks.otherEnd(link, here);
        const reading = link.reading ?? null;
        const unit = mapUnitOf(app.uiState);
        const landWord = reading ? localize({ sea: "FILRODENSWMB.UI.LinkLandSea", lake: "FILRODENSWMB.UI.LinkLandLake" }[reading.land] ?? "FILRODENSWMB.UI.LinkLandLand") : null;
        const surface = reading
            ? [
                  { label: localize("FILRODENSWMB.UI.LinkSurfaceAbove"), value: i18n.format("FILRODENSWMB.UI.LinkSurfaceAboveValue", { land: landWord, height: Measure.height(unit, reading.height), slope: reading.slope.toLocaleString(lang) }) },
                  { label: localize("FILRODENSWMB.UI.LinkFaces"), value: reading.faces === null ? localize("FILRODENSWMB.UI.LinkFacesFlat") : reading.road ? i18n.format("FILRODENSWMB.UI.LinkFacesRoad", { road: reading.road, bearing: reading.faces }) : i18n.format("FILRODENSWMB.UI.LinkFacesDownhill", { bearing: reading.faces }) },
                  { label: localize("FILRODENSWMB.UI.LinkNearest"), value: reading.nearest.length ? reading.nearest.map((place) => i18n.format("FILRODENSWMB.UI.LinkNearestPlace", { name: place.name, distance: Measure.distance(unit, place.km) })).join(", ") : i18n.format("FILRODENSWMB.UI.LinkNearestNone", { distance: Measure.distance(unit, FILRODENSWMB.LINKS.NEAREST_KM) }) },
                  { label: localize("FILRODENSWMB.UI.LinkCulture"), value: reading.culture ? reading.culture : localize("FILRODENSWMB.UI.LinkCultureNone") },
                  { label: localize("FILRODENSWMB.UI.LinkRead"), value: reading.at ? i18n.format("FILRODENSWMB.UI.LinkReadValue", { date: new Date(reading.at).toLocaleDateString(lang, { day: "numeric", month: "short" }) }) : localize("FILRODENSWMB.UI.LinkReadUndated") },
              ]
            : null;
        const made = LinkTool.madeKey(link);
        return {
            link: { name: link.name ?? "", placeholder: WorldLinks.nameOf({ ...link, name: null }), kind: LinkTool.kindName(link) },
            joins: i18n.format("FILRODENSWMB.UI.LinkJoins", { here: WorldLinks.mapName(app, here), other: WorldLinks.mapName(app, other), made: localize(made) }),
            caveMouth: link.kind === LINK_KINDS.CAVE_MOUTH,
            surface,
            noReading: link.kind === LINK_KINDS.CAVE_MOUTH && !reading ? localize("FILRODENSWMB.UI.LinkReadNone") : null,
            stale: WorldLinks.stale(app, link),
            goLabel: i18n.format("FILRODENSWMB.UI.LinkGoToOtherEndNamed", { map: WorldLinks.mapName(app, other) }),
            goIcon: LinkStyles.iconOf(link, here),
            generated: link.generated ? { locked: link.generated.locked } : null,
            // A generated link's Generated section, with Lock (FA4d, 10.4: the shared one, as pins')
            madeRows: link.generated ? [{ label: localize("FILRODENSWMB.UI.UndergroundMade"), value: localize(made) }] : null,
            visibility: VISIBILITY_CHOICES.map(([value, label]) => ({ value, label, selected: value === (link.visibility ?? "all") })),
            seat: { ticked: link.seat === true, lines: link.seat ? [here, other].map((mapId) => WorldLinks.seatLine(app, link, mapId)).filter(Boolean) : [] },
            readOnly: app.viewOnly || !!app.world?.held,
        };
    }

    /** Reads the form and applies what changed, one undo step. */
    static #apply(app, link, form) {
        const visibility = form.elements.linkVisibility?.value;
        if (visibility && visibility !== (link.visibility ?? "all")) return LinkTool.update(app, link.id, { visibility }, "FILRODENSWMB.UI.LinkUndoVisibility");
        const seat = form.elements.linkSeat?.checked;
        if (seat !== undefined && seat !== (link.seat === true)) return LinkTool.update(app, link.id, { seat }, seat ? "FILRODENSWMB.UI.LinkUndoSeat" : "FILRODENSWMB.UI.LinkUndoUnseat");
        const name = form.elements.linkName?.value;
        if (name === undefined || name.trim() === (link.name ?? "")) return false;
        return LinkTool.update(app, link.id, { name }, "FILRODENSWMB.UI.LinkUndoRename");
    }
}
