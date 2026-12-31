import { WORLD_PARTS } from "../config.js";
import { platform } from "../../../platform/index.js";
import { mapUnitOf } from "../data/MapScale.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { SettlementSource } from "../settlement/SettlementSource.js";
import { ExportArea } from "../../../kernel/export/ExportScale.js";
import { MapStateManager } from "./MapStateManager.js";
import { UserFigures } from "./UserFigures.js";
import { MARKS } from "./Marks.js";
import { RunRevisions } from "./RunRevisions.js";
import { Measure } from "../../../kernel/data/Measure.js";

/**
 * The World studio's side of settlement maps (L-surface step 2a; `claude/v5-l-surface-step2-plan.md`
 * §2): the open world mounts the Local studio's controller in its frame while one of its settlement
 * maps is open. The World studio stays the host: it keeps the world, its bar, Save world and the
 * Surface map (unchanged while a settlement map is open), and hands the controller what it needs
 * of them as plain functions (`#host`), so neither studio imports the other (the shell's registry
 * gives the World studio the Local studio's `create`).
 *
 * Here: the controller made once per world; the settlement source kept while the Surface map is
 * unchanged; Make settlement map (with the population question) and opening one; going back to the
 * pin; and what the frame's regions, the world bar's Settlement maps menu, a pin's card and the
 * overview show of the world's settlement maps.
 *
 * Keeping them in step (step 2b): **Out of date** is worked out by the Local studio from the
 * source; here it is asked for once the Surface map has been left alone for a moment
 * (LOCAL.STATES_AFTER_MS, then when the window is idle), never while it is being edited, and only
 * when the world has settlement maps; Save world and Generate all ask for it at once. **A held
 * regional world** reaches its parent world's settlement maps by pin id (its pins keep their
 * parent's ids): read only here, made in the parent; Fill in's own pins are its own.
 */
/**
 * Reads the Surface map's state (its pins, routes, mesh and rasters) whichever map is in view: an
 * Underground map's own document holds none of them (Sub B2b1, see MapStudio.onSurface).
 */
const onSurface = (app, read) => (typeof app.onSurface === "function" ? app.onSurface(read) : read());

/** The Surface map's type: a settlement map whose record names no map is the Surface map's (the format's default). */
const SURFACE = "surface";

/** A card's or record's map type. */
const typeOf = (card) => card?.sourceType ?? SURFACE;

export class SettlementMaps {
    /** Each studio's Local controller and source, by the studio. */
    static #state = new WeakMap();

    static #of(app) {
        let state = this.#state.get(app);
        if (!state) {
            state = { controller: null, source: undefined, sources: new Map(), timer: null, chain: null };
            this.#state.set(app, state);
        }
        return state;
    }

    /** Whether settlement maps can be made here: the Local studio is registered with the shell. */
    static available(app) {
        return typeof app.shell?.registry?.get?.("local")?.create === "function";
    }

    /** The Local studio's controller for the open world, made when first asked for. */
    static controller(app) {
        if (!this.available(app)) return null;
        const state = this.#of(app);
        state.controller ??= app.shell.registry.get("local").create(app.shell, this.#host(app));
        return state.controller;
    }

    /** The controller if one is made (without making one). */
    static existing(app) {
        return this.#state.get(app)?.controller ?? null;
    }

    /** Whether a settlement map (or Make settlement map's choice) is open. */
    static isOpen(app) {
        return !!this.existing(app)?.isOpen;
    }

    /** The world closes or another opens: its settlement maps' controller and workers go. */
    static reset(app) {
        const state = this.#state.get(app);
        if (state?.timer) clearTimeout(state.timer);
        state?.controller?.destroy();
        this.#state.delete(app);
    }

    /**
     * One of the world's maps changed (the Surface map, an Underground or the Aerial map): the
     * sources are read again when next asked for, and Out of date worked out again once it is left alone.
     */
    static invalidate(app) {
        const state = this.#state.get(app);
        if (!state) return;
        state.source = undefined;
        state.sources.clear();
        state.controller?.sourceChanged();
        this.#schedule(app);
    }

    // ------------------------------------------------------------------ Out of date (2b)

    /** The world's own settlement maps' cards (with those kept since), without making a controller. */
    static #ownCards(app) {
        const controller = this.existing(app);
        return controller ? controller.cards() : this.#savedCards(app);
    }

    /**
     * Out of date worked out once the Surface map has been left alone (LOCAL.STATES_AFTER_MS, then
     * when the window is idle), and the lists drawn again if a mark changed. Nothing is done for a
     * world with no settlement maps.
     */
    static #schedule(app) {
        if (!this.available(app) || !this.#ownCards(app).length) return;
        const state = this.#of(app);
        if (state.timer) clearTimeout(state.timer);
        state.timer = setTimeout(() => {
            state.timer = null;
            const idle = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 0));
            idle(() => this.#refreshStates(app), { timeout: 2000 });
        }, WORLD_PARTS.STATES_AFTER_MS);
    }

    /** Asks for Out of date while it is not known (the world just opened). */
    static #ensureStates(app) {
        const state = this.#state.get(app);
        if (state?.timer || this.existing(app)?.states({ compute: false })) return;
        this.#schedule(app);
    }

    static #refreshStates(app) {
        if (!this.#state.has(app)) return;
        // The Surface map still loading: asked again in a moment
        if (!onSurface(app, () => app.meshSession?.mesh)) {
            this.#schedule(app);
            return;
        }
        const controller = this.controller(app);
        if (!controller || controller.states({ compute: false })) return;
        const before = this.#marksPrint(app);
        controller.states();
        if (this.#marksPrint(app) !== before) app.view?.render(["worldbar", "context"]);
    }

    static #marksPrint(app) {
        return this.#ownCards(app)
            .map((card) => `${card.id}:${this.#marksOf(app, card).map((mark) => mark.label).join("+")}`)
            .join(",");
    }

    /** Every own settlement map's Out of date state, worked out now (Save world, Generate all). */
    static statesNow(app) {
        if (!this.#ownCards(app).length) return new Map();
        return this.controller(app)?.states() ?? new Map();
    }

    /**
     * A card's marks, from the one table (Marks.js): Out of date, its pin gone; a held world's
     * parent's map shows what was Out of date at the parent's last save; and Older generator
     * where an older settlement engine kept it (its card's stamp; FA2).
     */
    static #marksOf(app, card) {
        const state = card.owner ? { changed: card.stale ?? [], pinGone: false } : this.existing(app)?.stateOf(card.id);
        const marks = [];
        if (state?.pinGone) marks.push(MARKS.pinGone);
        else if (state?.changed?.length) marks.push(MARKS.stale);
        if (RunRevisions.isOlder("settlement", app, card)) marks.push(MARKS.older);
        return marks;
    }

    /** The quiet Unsaved mark (FA2, 7.3), named. */
    static get unsavedMark() {
        const { i18n } = platform;
        return { ...MARKS.unsaved, label: i18n.localize(MARKS.unsaved.label), tooltip: i18n.localize(MARKS.unsaved.tooltip) };
    }

    static #named(marks) {
        return marks.map((mark) => ({ ...mark, label: platform.i18n.localize(mark.label) }));
    }

    /**
     * The settlement maps as Generate all lists them (FA3): Out of date (`stale`, made again), made
     * by an older settlement engine (`older`, made again when ticked), and those whose pin is gone
     * (`pinGone`, listed apart: nothing to make them from). Up to date ones are not listed.
     */
    static forUpdateAll(app, { compute = false } = {}) {
        if (!this.available(app) || app.world?.held) return [];
        const states = compute ? this.statesNow(app) : this.existing(app)?.states({ compute: false });
        if (!states) return [];
        // Its most pressing state, and Older generator besides when it is Out of date too (FA3)
        const stateOf = (card) => {
            const state = states.get(card.id);
            const older = RunRevisions.isOlder("settlement", app, card);
            if (state?.pinGone) return { state: "pinGone", also: [] };
            if (state?.changed.length) return { state: "stale", also: older ? ["older"] : [] };
            return { state: older ? "older" : null, also: [] };
        };
        return this.#ownCards(app)
            .map((card) => ({ id: card.id, type: "settlement", name: this.#nameOf(app, card), also: [], ...stateOf(card) }))
            .filter((map) => map.state);
    }

    /**
     * Generate all's last step: every settlement map Out of date now, and those it was asked to make
     * again besides (`also`: older ones ticked), made again (see LocalController.regenerate). Never
     * one whose pin is gone.
     */
    static async regenerateStale(app, { also = [] } = {}) {
        if (app.viewOnly) return 0;
        const listed = this.forUpdateAll(app, { compute: true });
        const wanted = new Set(also);
        const ids = listed.filter((map) => map.state === "stale" || (map.state === "older" && wanted.has(map.id))).map((map) => map.id);
        if (!ids.length) return 0;
        const made = await this.controller(app).regenerate(ids);
        app.view?.render(["worldbar", "context"]);
        return made;
    }

    /**
     * Generate again on one row of the overview's table (L-surface step 4b, board L4b): the world's
     * own settlement map made again from its pin as it is now, without opening it (see
     * LocalController.regenerate), one undo step on its own history.
     */
    static async regenerate(app, id) {
        if (!this.available(app) || app.viewOnly) return false;
        const card = this.#ownCards(app).find((each) => each.id === id);
        const state = card ? this.existing(app)?.stateOf(id) : null;
        // Out of date, or made by older rules (FA4a: the notice block's Generate again fixes both)
        if (!state || state.pinGone || !(state.changed?.length || RunRevisions.isOlder("settlement", app, card))) return false;
        // Its export drawing (L-surface step 5): Generate again waits until it ends
        if (this.existing(app)?.exportWait(id)) return false;
        const made = await this.controller(app).regenerate([id]);
        app.view?.render(["worldbar", "context"]);
        return made > 0;
    }

    /**
     * What changed since a settlement map was made, in words: "its population (2,900 to 3,400) and
     * a road" (every figure by Measure.count; the ranges' "to").
     * @param {string[]} changed - Its changed parts (OutOfDate).
     * @param {{was: number, now: number}|null} [people]
     * @returns {string}
     */
    static describe(changed, people = null) {
        const { i18n } = platform;
        const phrases = (changed ?? []).map((part) => (part === "people" && people ? i18n.format("FILRODENSWMB.UI.SettlementChangedPeople", { was: Measure.count(people.was), now: Measure.count(people.now) }) : i18n.localize(`FILRODENSWMB.UI.SettlementChanged.${part}`)));
        try {
            return new Intl.ListFormat(i18n.lang, { style: "long", type: "conjunction" }).format(phrases);
        } catch {
            return phrases.join(", ");
        }
    }

    /** What changed since one of the world's own settlement maps was made, in words, or null when nothing has. */
    static changesOf(app, id) {
        const card = this.#ownCards(app).find((each) => each.id === id);
        const state = card ? this.existing(app)?.stateOf(id) : null;
        return state?.changed?.length ? this.describe(state.changed, state.people ?? null) : null;
    }

    /** Why Generate again waits on a settlement map (its export drawing; L-surface step 5), or null. */
    static exportWaitOf(app, id) {
        return this.existing(app)?.exportWait?.(id) ?? null;
    }

    /** The pins with a settlement map of this world's own (kept since included), by id. */
    static linkedPinIds(app) {
        return new Set(this.#ownCards(app).map((card) => card.pinId));
    }

    /**
     * How many of the world's own settlement pins have no settlement map yet: what could be done,
     * offered quietly in the overview (never counted with what needs doing).
     */
    static pinsWithoutMap(app) {
        if (!this.available(app)) return 0;
        const linked = this.linkedPinIds(app);
        // On every map with settlement maps (L-under b): its places below and mines too
        let count = 0;
        for (const { type, pins } of this.#pinsByMap(app)) count += pins.filter((pin) => !linked.has(pin.id) && (type !== SURFACE || this.#ownPin(app, pin)) && SettlementSource.isPlace(app, pin)).length;
        return count;
    }

    /** Each map with settlement maps' pins, by its type: the Surface map's, then the others'. */
    static #pinsByMap(app) {
        const lists = [{ type: SURFACE, pins: onSurface(app, () => app.mapPins ?? []) }];
        for (const entry of app.worldMaps?.() ?? []) {
            if (entry.type === SURFACE || !entry.document || !this.#kind(app, entry.type)?.settlements) continue;
            lists.push({ type: entry.type, pins: entry.document.mapPins ?? [] });
        }
        return lists;
    }

    /** How many of these pins have a settlement map (a pin's deletion says so). */
    static mapsOfPins(app, pinIds) {
        const linked = this.linkedPinIds(app);
        return [...pinIds].filter((id) => linked.has(id)).length;
    }

    /** Delete settlement map… (board L1b): after its confirmation, gone at the next Save world. */
    static async deleteMap(app, id) {
        if (app.viewOnly) return false;
        const controller = this.controller(app);
        if (!controller || !(await controller.deleteMap(id))) return false;
        app.view?.render(["worldbar", "context"]);
        return true;
    }

    // ------------------------------------------------------------------ a held regional world's (2b)

    /**
     * The settlement maps of the worlds above a held regional world whose pins are on its map,
     * each with the world that owns it ({ owner: { worldId, name } }); loaded once a world is open,
     * the lists drawn again when they arrive. None for a world that is not held.
     */
    static #chainCards(app) {
        const world = app.world;
        if (!world?.held || !world.parentWorldId) return [];
        const state = this.#of(app);
        if (state.chain?.for === world.id) return state.chain.cards ?? [];
        state.chain = { for: world.id, cards: null, parentName: null };
        this.#loadChain(world)
            .then(({ cards, parentName }) => {
                if (state.chain?.for !== world.id) return;
                state.chain.cards = cards;
                state.chain.parentName = parentName;
                app.view?.render(["worldbar", "context"]);
            })
            .catch((error) => console.warn("FWMB | The parent world's settlement maps could not be read:", error));
        return [];
    }

    static async #loadChain(world) {
        const cards = [];
        const seen = new Set([world.id]);
        let parentName = null;
        let at = world;
        while (at?.held && at.parentWorldId && !seen.has(at.parentWorldId)) {
            const parent = await Worlds.get(at.parentWorldId);
            if (!parent) break;
            seen.add(parent.id);
            const owner = { worldId: parent.id, name: parent.name || platform.i18n.localize("FILRODENSWMB.UI.UnnamedWorld") };
            parentName ??= owner.name;
            for (const card of WorldRecord.settlementCards(parent)) cards.push({ ...card, owner });
            at = parent;
        }
        return { cards, parentName };
    }

    /** The world's own settlement maps and, on a held world, its parent's for the pins on its map. */
    static #allCards(app) {
        const own = this.#ownCards(app);
        const chain = this.#chainCards(app);
        if (!chain.length) return own;
        // By the map each pin is on: the places of its Underground and Aerial maps too (Ken's 25b tests)
        const key = (type, pinId) => `${type}:${pinId}`;
        const pins = new Set(this.#pinsByMap(app).flatMap(({ type, pins: list }) => list.map((pin) => key(type, pin.id))));
        const taken = new Set(own.map((card) => key(typeOf(card), card.pinId)));
        const inherited = [];
        for (const card of chain) {
            const at = key(typeOf(card), card.pinId);
            if (!pins.has(at) || taken.has(at)) continue;
            taken.add(at);
            inherited.push(card);
        }
        return [...own, ...inherited];
    }

    static #nameOf(app, card) {
        const pin = this.#pinObject(app, card.pinId, typeOf(card));
        return pin?.name || card.name || "";
    }

    // ------------------------------------------------------------------ the maps they are made from (L-under b)

    /** A map type's kind (MapKinds), as the studio's registration gives it. */
    static #kind(app, type) {
        return app.definition?.mapKindFor?.(type) ?? null;
    }

    /**
     * The map of a type a pin is on (as the studio's worldMaps gives it: `{id, type, map, document}`),
     * or the first of that type with no pin named; null where there is none. The Surface map's is
     * `{id: null, type}` (read through onSurface). Pins are found by their id among the maps of their
     * type, since an Underground map's id changes at its first save.
     */
    static #entry(app, type = SURFACE, pinId = null) {
        if (type === SURFACE) return { id: null, type: SURFACE, document: null };
        return (app.worldMaps?.() ?? []).find((entry) => entry.type === type && entry.document && (!pinId || (entry.document.mapPins ?? []).some((pin) => pin.id === pinId))) ?? null;
    }

    /** A pin on a map of a type, or null. */
    static #pinObject(app, pinId, type = SURFACE) {
        if (type === SURFACE) return onSurface(app, () => app.mapPins?.find((pin) => pin.id === pinId) ?? null);
        return this.#entry(app, type, pinId)?.document?.mapPins?.find((pin) => pin.id === pinId) ?? null;
    }

    /** A pin as the Local studio reads it ({id, biome}), from its map's kind, or null. */
    static #pinFor(app, pinId, type = SURFACE) {
        if (type === SURFACE) return onSurface(app, () => SettlementSource.pin(app, pinId));
        const entry = this.#entry(app, type, pinId);
        return entry ? (this.#kind(app, type)?.settlements?.pin(app, entry, pinId) ?? null) : null;
    }

    /**
     * The map a settlement map belongs to: the one its pin is on, or once the pin has gone the one
     * it was made from (its card's `sourceMapId`), or the world's only map of its type. Null when it
     * can't be told, or that map isn't read yet.
     */
    static #homeOf(app, type = SURFACE, pinId = null) {
        const entry = this.#entry(app, type, pinId);
        if (entry || type === SURFACE || !pinId) return entry;
        const maps = (app.worldMaps?.() ?? []).filter((each) => each.type === type && each.document);
        const from = this.#ownCards(app).find((card) => card.pinId === pinId && typeOf(card) === type)?.sourceMapId;
        const made = from ? maps.find((each) => each.map?.mapId === from) : null;
        if (made) return made;
        const listed = Math.max(maps.length, (app.world?.maps ?? []).filter((map) => map.type === type).length);
        return listed === 1 ? (maps[0] ?? null) : null;
    }

    /** The full name of the map a pin is on ("Surface map", an Underground map's name), for "Made from". */
    static #mapName(app, type = SURFACE, pinId = null) {
        const { i18n } = platform;
        if (type === SURFACE) return i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull");
        const entry = this.#homeOf(app, type, pinId);
        const kind = this.#kind(app, type);
        // Never the Surface map's name for another map's: its type's (`typeName`), where the map can't be told
        return (entry && kind?.title?.(app, entry.map)) || i18n.localize(kind?.settlements?.typeName ?? "FILRODENSWMB.UI.LayerSurfaceFull");
    }

    /** The map type in view, whose pins Make settlement map reads. */
    static #here(app) {
        return app.mapType ?? SURFACE;
    }

    /**
     * Make settlement map in <parent world>… (board L1b): the parent world opened on the pin. A pin
     * the parent's Surface map does not have was added on this one: its map is made here.
     */
    static async makeInOwner(app, pinId) {
        const parentId = app.world?.parentWorldId;
        const parent = parentId ? await Worlds.get(parentId) : null;
        const mapId = parent ? Worlds.mapOf(parent) : null;
        const data = mapId ? await platform.store.loadMapData(mapId) : null;
        if (!data?.mapPins?.some?.((pin) => pin?.id === pinId)) return this.make(app, pinId);
        return app.openWorldAt(parent.id, { pinId });
    }

    /** Whether a pin on a held regional world is its own (Fill in's) rather than its parent's. */
    static #ownPin(app, pin) {
        // Infilling.isInfill, read here so this module stays clear of the generator's
        return !app.world?.held || pin?.generated?.infill === true;
    }

    /**
     * A map's settlement source, kept while the map is unchanged (see invalidate): the Surface
     * map's, or (L-under b) the source of the map of a type a pin is on, from its kind.
     * @param {object} app
     * @param {string} [type] - The map's type; the Surface map's by default.
     * @param {string|null} [pinId] - The pin it is read for, finding which of the type's maps.
     */
    static source(app, type = SURFACE, pinId = null) {
        const state = this.#of(app);
        // Read from the Surface map even while another map is in view: kept, it would otherwise
        // hold that map's (no pins) until the Surface map next changed (Ken, 2026-12-05)
        if (type === SURFACE) {
            // None is not kept, as below: its land may not be made yet
            state.source ??= onSurface(app, () => SettlementSource.of(app));
            return state.source;
        }
        // By the map it was made from once its pin has gone, so it can say so (Pin gone)
        const entry = this.#homeOf(app, type, pinId);
        const kind = this.#kind(app, type);
        if (!entry || !kind?.settlements) return null;
        const key = `${type}:${entry.id}`;
        // The Surface map's source read only by a kind that asks for it (an Underground map's gates)
        const surface = () => this.source(app);
        if (!state.sources.has(key)) {
            const source = kind.settlements.source(app, entry, {
                get surface() {
                    return surface();
                },
            });
            // Not kept while the map can't be read yet (an Aerial map's terrain is made only once it
            // is shown): kept as none, its island towns could never be made after (L-under b)
            if (!source) return null;
            state.sources.set(key, source);
        }
        return state.sources.get(key);
    }

    /** What the Local controller asks of the world (see LocalController's class comment). */
    static #host(app) {
        const { i18n } = platform;
        return {
            // Each by the type of the map its pin is on (L-under b), the Surface map's by default
            source: (type = SURFACE, pinId = null) => this.source(app, type, pinId),
            pin: (pinId, type = SURFACE) => this.#pinFor(app, pinId, type),
            pinOf: (pinId, type = SURFACE) => this.#pinObject(app, pinId, type),
            // A pin's tier (its style's, else the run's), kept in its record
            tier: (pinId, type = SURFACE) => {
                const pin = this.#pinObject(app, pinId, type);
                return pin ? SettlementSource.tierOf(app, pin) : null;
            },
            world: () => app.world,
            // The saved id of the map a pin is on, for the record (the Surface map's file, or its own)
            surfaceMapId: (type = SURFACE, pinId = null) => (type === SURFACE ? (app.currentSaveId ?? null) : (this.#entry(app, type, pinId)?.map?.mapId ?? null)),
            mapName: (type = SURFACE, pinId = null) => this.#mapName(app, type, pinId),
            changed: () => app.settlementsChanged(),
            render: (regions) => app.view?.render(regions),
            goToPin: (pinId, type = SURFACE) => this.goToPin(app, pinId, type),
            leave: () => this.leave(app),
            openOwner: (owner, id) => app.openWorldAt(owner.worldId, { settlementId: id }),
            worldName: () => app.world?.name || i18n.localize("FILRODENSWMB.UI.UnnamedWorld"),
            // The world's unit (MapUnit.unitOf): settlement maps measure in its smaller unit (the Units track)
            unit: () => mapUnitOf(app.uiState),
            // Generate again's guard (FA3, 8.2): the Surface map's run first, if out of date and wanted
            beforeGenerate: (name) => app.beforeSettlementGenerate?.(name) ?? true,
            // What changed, in words (describe), and the settlement map's own notice block: its
            // items as the world's notice block words them (MapNotices; decision 69), its acts its own
            describeChanges: (state) => this.describe(state?.changed ?? [], state?.people ?? null),
            notices: (id, options) => app.settlementNotices?.(id, options) ?? null,
            // A world open view only (WL): explored, never changed, with its notice
            viewOnly: () => app.viewOnly === true,
            viewOnlyNotice: () => app.viewOnlyNotice?.() ?? null,
            // Each culture's colour, by name, for the households' Culture view (step 3)
            cultureColours: () => Object.fromEntries((app.uiState?.cultures ?? []).filter((c) => c?.name && c.color).map((c) => [c.name, c.color])),
            // The report's parent map inset (step 5b): the picture of a box of the map the pin is on
            // (kept on the map), drawn as an export of it is, at the scale that fits it in width ×
            // height, as its kind says (L-under c); null where it can't be drawn now
            inset: (box, width, height, type = SURFACE, pinId = null) => {
                const options = this.#kind(app, type)?.settlements?.inset?.(app, type === SURFACE ? null : this.#entry(app, type, pinId)) ?? null;
                return options ? this.#inset(app, box, width, height, options) : null;
            },
        };
    }

    /**
     * A map's picture of a box for a report's inset: { picture, box, scale }, or null. The Surface
     * map's is drawn even when the Geology map was the one in view before the settlement map was
     * opened (`surface`); a layer map's while it is the one on the canvas (`inset`); each as its map
     * controls show it but without a thematic view, trade lines or day bands (see drawExport).
     */
    static async #inset(app, box, width, height, options = { surface: true }) {
        const engine = app.canvasEngine;
        if (!engine?.drawExport || !(engine.mapWidth > 0)) return null;
        const area = ExportArea.clip(box, { width: engine.mapWidth, height: engine.mapHeight });
        const scale = Math.min(width / area.width, height / area.height);
        try {
            const picture = await engine.drawExport(area, scale, options);
            return picture ? { picture, box: area, scale } : null;
        } catch (error) {
            console.warn("FWMB | The report's inset could not be drawn:", error);
            return null;
        }
    }

    // ------------------------------------------------------------------ opening and leaving

    /**
     * Make settlement map… from a pin: its population asked for first when it has none (written to
     * the pin, one undo step), then the four versions.
     * @param {object} app
     * @param {string} pinId
     */
    static async make(app, pinId) {
        // A world open view only (WL) makes nothing
        if (app.viewOnly) return false;
        const pin = app.mapPins?.find((each) => each.id === pinId);
        const controller = this.controller(app);
        if (!pin || !controller || !app.meshSession?.mesh) return false;
        // On the map in view, whichever it is (L-under b); a mine has no people of its own to ask for
        const type = this.#here(app);
        if (UserFigures.takes(SettlementSource.tierOf(app, pin)) && UserFigures.shown(pin) === null) {
            const population = await this.#askPopulation(pin);
            if (population === null) return false;
            MapStateManager.pushVectorState(app);
            pin.userFigures = { ...(pin.userFigures ?? {}), population };
            this.invalidate(app);
            app._repaintVectors?.();
            app.markDirty();
        }
        await app.enterSettlement(() => controller.make(pinId, { type }));
        return true;
    }

    /**
     * Opens one of the world's settlement maps.
     * @param {object} app
     * @param {string} id - The settlement map's id.
     */
    static async open(app, id) {
        const controller = this.controller(app);
        if (!controller) return false;
        // A held world's parent's settlement map opens read only (its owner named)
        const card = this.#allCards(app).find((each) => each.id === id);
        const owner = card?.owner ? { ...card.owner, stale: card.stale ?? [] } : null;
        // Opened while a map is in view (L-under c): the map its pin is on shown first, so its
        // report's inset can draw it, and its way back is where it began
        if (card && !owner) await this.#showOwnMap(app, card);
        await app.enterSettlement(() => controller.open(id, { owner }));
        return true;
    }

    /** The map a settlement map's pin is on, shown when another map is in view (not from the world's own pages). */
    static async #showOwnMap(app, card) {
        if (app.inWorld || app.activeTool === "manage") return;
        const type = card.sourceType ?? SURFACE;
        const here = this.#here(app);
        if (type === SURFACE) {
            if (here !== SURFACE) await app.showMap();
            return;
        }
        // Shown already where its kind can draw its inset now (see MapKinds' settlements)
        const entry = this.#entry(app, type, card.pinId);
        const shown = type === here && !!this.#kind(app, type)?.settlements?.inset?.(app, entry);
        if (entry?.id && !shown) await app.showLayer(entry.id);
    }

    /** Back to the Surface map: the settlement map (or the choice) closed. */
    static leave(app) {
        if (!this.isOpen(app)) return false;
        this.existing(app).close();
        app.leaveSettlement();
        return true;
    }

    /** The settlement bar's way back: the map the pin is on (L-under b), the pin in its inspector. */
    static async goToPin(app, pinId, type = SURFACE) {
        await app.leaveSettlementForPin(pinId, { mapId: type === SURFACE ? null : (this.#entry(app, type, pinId)?.id ?? null) });
    }

    /** The population question (board L1b): a whole number of people, or null for Cancel. */
    static async #askPopulation(pin) {
        const { i18n } = platform;
        const name = pin.name || i18n.localize("FILRODENSWMB.UI.UnnamedPin");
        const content = await platform.templates.render("modules/filrodens-world-map-builder/templates/world/dialogs/settlement-population.hbs", { name, max: UserFigures.MAX });
        const answer = await platform.dialogs.prompt({
            title: i18n.format("FILRODENSWMB.UI.MakeSettlementMapOf", { name: pin.name || "" }),
            content,
            confirmLabel: i18n.localize("FILRODENSWMB.UI.MakeSettlementMap"),
            confirmIcon: "fwmb-icon fwmb-icon--location-city",
            onSubmit: (form) => UserFigures.parse(form.elements.settlementPopulation?.value),
        });
        return Number.isFinite(answer) && answer > 0 ? answer : null;
    }

    // ------------------------------------------------------------------ what the frame shows

    /**
     * The frame's regions while a settlement map is open: the Local controller's rail, panel, bar
     * and the line over its canvas, in place of the Surface map's.
     * @param {object} app
     * @param {string} regionId
     * @param {object} context - The region's context, changed in place.
     */
    static regionContext(app, regionId, context) {
        const controller = this.existing(app);
        if (regionId === "mapbar") {
            context.mapBar = controller?.isOpen ? controller.barContext() : null;
            return;
        }
        if (!controller?.isOpen) return;
        if (regionId === "toolbar") {
            const rail = controller.railContext();
            Object.assign(context, { railWorld: false, railStages: rail.railStages, activeTool: rail.activeTool, railOccasional: (context.railOccasional ?? []).filter((entry) => !entry.tool) });
        }
        if (regionId === "context") Object.assign(context, controller.panelContext(), { activeTool: controller.tool });
        if (regionId === "editToolbar") {
            context.toolbarPartial = "modules/filrodens-world-map-builder/templates/local/toolbar-settlement.hbs";
            context.settlementLine = controller.toolbarContext();
            // The state readout at the bar's end, as on every map (FA5a, 6.2): Viewing while open
            if (context.bar) context.bar.state = context.settlementLine.state ?? null;
        }
    }

    /**
     * The world bar's Settlement maps menu (board L3): the world's settlement maps by name, kind and
     * people, the open one marked; the button names it while one is open.
     */
    static menuContext(app) {
        const { i18n } = platform;
        const controller = this.existing(app);
        this.#ensureStates(app);
        const cards = this.#allCards(app);
        const open = controller?.isOpen ? (controller.openCard?.id ?? null) : null;
        const lang = i18n.lang;
        const rows = cards
            .map((card) => {
                const name = this.#nameOf(app, card);
                const meta = card.people > 0 ? i18n.format("FILRODENSWMB.UI.SettlementMenuMeta", { kind: this.tierLabel(card.tier), people: card.people.toLocaleString(lang) }) : this.tierLabel(card.tier);
                return {
                    id: card.id,
                    name,
                    meta: card.owner ? i18n.format("FILRODENSWMB.UI.SettlementMenuOwner", { meta, owner: card.owner.name }) : meta,
                    marks: this.#named(this.#marksOf(app, card)),
                    current: card.id === open,
                    search: name.toLocaleLowerCase(lang),
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name, lang, { numeric: true, sensitivity: "base" }));
        const openRow = rows.find((row) => row.current);
        // Grouped under the map each is made from (Ken's tests, L-under b), the maps in the layer
        // switcher's order (worldMaps: the Surface map, the Underground maps by depth, the Aerial map)
        const maps = app.worldMaps?.() ?? [];
        const groups = new Map();
        for (const [i, card] of cards.entries()) {
            const type = typeOf(card);
            const entry = this.#homeOf(app, type, card.pinId);
            const key = `${type}:${entry?.id ?? ""}`;
            if (!groups.has(key)) {
                const at = maps.findIndex((map) => map.type === type && (type === SURFACE || map.id === entry?.id));
                const rank = at < 0 ? maps.length : at;
                groups.set(key, { heading: this.#mapName(app, type, card.pinId), rank, ids: new Set() });
            }
            groups.get(key).ids.add(cards[i].id);
        }
        const byMap = [...groups.values()].sort((a, b) => a.rank - b.rank).map((group) => ({ heading: group.heading, rows: rows.filter((row) => group.ids.has(row.id)) }));
        const choosing = controller?.isOpen && controller.mode === "choosing";
        const label = openRow?.name ?? (choosing ? (this.#pinObject(app, controller.pinId, controller.pinType ?? SURFACE)?.name ?? "") : null);
        return {
            enabled: this.available(app) && rows.length > 0,
            open: !!controller?.isOpen,
            label: label || i18n.localize("FILRODENSWMB.UI.SettlementMaps"),
            count: rows.length,
            rows,
            // Headings only where the world's settlement maps come from more than one map
            groups: byMap.length > 1 ? byMap : [{ heading: null, rows }],
            tooltip: !this.available(app) ? null : rows.length ? i18n.localize("FILRODENSWMB.UI.SettlementMapsHint") : i18n.localize("FILRODENSWMB.UI.SettlementMapsNone"),
        };
    }

    static #savedCards(app) {
        return Array.isArray(app.world?.settlements) ? app.world.settlements : [];
    }

    /** A pin tier's name ("Town"), from its built-in style's. */
    static tierLabel(tier) {
        const key = tier ? `FILRODENSWMB.UI.PinStyle${tier.charAt(0).toUpperCase()}${tier.slice(1)}` : null;
        const name = key ? platform.i18n.localize(key) : null;
        return name && name !== key ? name : platform.i18n.localize("FILRODENSWMB.UI.SettlementPlace");
    }

    /**
     * A pin's Settlement map card (board L1, L1b), or null on a pin that is not a settlement.
     * In step 2a: none yet (Make settlement map…, asking for a population first where it has none)
     * and kept (Open settlement map); a held regional world's waits for step 2b.
     */
    static pinCard(app, pin) {
        if (!this.available(app)) return null;
        // On every map whose kind has settlement maps (L-under b): its towns, places below and mines
        const type = this.#here(app);
        if (type !== SURFACE && app.definition?.mapKindFor && !this.#kind(app, type)?.settlements) return null;
        if (!SettlementSource.isPlace(app, pin)) return null;
        const { i18n } = platform;
        const controller = this.existing(app);
        this.#ensureStates(app);
        const card = this.#allCards(app).find((each) => each.pinId === pin.id && typeOf(each) === type) ?? null;
        const name = pin.name || i18n.localize("FILRODENSWMB.UI.UnnamedPin");
        if (card?.owner) {
            // A held world's parent's settlement map: read only here, or opened in its world
            return { heldOwn: true, id: card.id, owner: card.owner.name, ownerId: card.owner.worldId, name, stale: card.stale?.length ? this.#named(this.#marksOf(app, card)) : [] };
        }
        if (card) {
            const state = controller?.stateOf(card.id) ?? null;
            const marks = this.#named(this.#marksOf(app, card));
            return {
                card: true,
                id: card.id,
                name,
                line: card.people > 0 ? i18n.format("FILRODENSWMB.UI.SettlementCardLine", { kind: this.tierLabel(card.tier), people: Measure.count(card.people) }) : this.tierLabel(card.tier),
                marks,
                // Its reason, as the notice block words it (decision 69)
                staleLine: state?.changed.length ? i18n.format("FILRODENSWMB.UI.NoticeSettlementStale", { changes: this.describe(state.changed, state.people ?? null) }) : null,
                unsaved: !!controller && !app.world?.settlements?.some?.((saved) => saved.id === card.id) ? this.unsavedMark : null,
            };
        }
        if (type === SURFACE && !this.#ownPin(app, pin)) {
            // Until the parent's name arrives with its settlement maps (see #chainCards)
            const parent = this.#state.get(app)?.chain?.parentName ?? "";
            return { heldNone: true, owner: parent };
        }
        // Read lazily: the source is worked out only when a settlement map is made
        const noMesh = !app.meshSession?.mesh;
        return {
            none: true,
            hint: UserFigures.takes(SettlementSource.tierOf(app, pin)) && UserFigures.shown(pin) === null ? i18n.format("FILRODENSWMB.UI.SettlementCardNoPopulation", { name }) : i18n.format("FILRODENSWMB.UI.SettlementCardNone", { name }),
            off: noMesh ? i18n.localize("FILRODENSWMB.UI.SettlementCardNoMesh") : null,
        };
    }

    /**
     * The world overview's settlement maps (board L4): a table of them, searchable, scrolling past
     * five rows.
     */
    static overview(app) {
        const { i18n } = platform;
        this.#ensureStates(app);
        const cards = this.#allCards(app);
        const lang = i18n.lang;
        // A world open view only (WL): its settlement maps opened, never made again or deleted
        const viewOnly = app.viewOnly === true;
        return cards
            .map((card) => {
                const name = this.#nameOf(app, card);
                return {
                    id: card.id,
                    name,
                    kind: this.tierLabel(card.tier),
                    people: card.people > 0 ? Measure.count(card.people) : "",
                    // The map it is made from by its kind's title (L-under b)
                    from: card.owner ? i18n.format("FILRODENSWMB.UI.SettlementMadeFromOwner", { owner: card.owner.name, map: this.#mapName(app, typeOf(card), card.pinId) }) : this.#mapName(app, typeOf(card), card.pinId),
                    marks: this.#named(this.#marksOf(app, card)).map((mark) => ({ ...mark, tooltip: this.#markTip(app, card, mark) })),
                    // A held world's parent's map is deleted in its own world (Ken, 2026-11-24: Delete here too)
                    deletable: !card.owner && !viewOnly,
                    search: name.toLocaleLowerCase(lang),
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name, lang, { numeric: true, sensitivity: "base" }));
    }

    /**
     * A mark's tooltip in the overview's table (board L4b): its reason, as the notice block words
     * it (decision 69), as the mark shows only its icon where the table is narrow.
     */
    static #markTip(app, card, mark) {
        const { i18n } = platform;
        if (mark.label === i18n.localize(MARKS.pinGone.label)) return i18n.localize("FILRODENSWMB.UI.NoticePinGone");
        if (mark.label === i18n.localize(MARKS.older.label)) return i18n.localize("FILRODENSWMB.UI.NoticeOlderSettlement");
        const state = card.owner ? { changed: card.stale ?? [] } : this.existing(app)?.stateOf(card.id);
        return state?.changed?.length ? i18n.format("FILRODENSWMB.UI.NoticeSettlementStale", { changes: this.describe(state.changed, state.people ?? null) }) : mark.label;
    }

    /**
     * A search typed into a settlement maps list (the world bar's menu, the overview's table):
     * rows not matching hidden, in place.
     */
    static filter(event) {
        const field = event.target;
        if (!field?.matches?.("[data-settlement-search]")) return false;
        const list = field.closest("[data-settlement-list]");
        const query = field.value.trim().toLocaleLowerCase();
        for (const row of list?.querySelectorAll("[data-settlement-row]") ?? []) row.hidden = !!query && !row.dataset.search.includes(query);
        // A map's heading goes with its last row shown (the world bar's menu, L-under b)
        for (const group of list?.querySelectorAll("[data-settlement-group]") ?? []) group.hidden = ![...group.querySelectorAll("[data-settlement-row]")].some((row) => !row.hidden);
        return true;
    }
}
