import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { NoiseTransform } from "./NoiseTransform.js";

/**
 * The vector side of the studio's undo and redo: everything except brush strokes on the terrain
 * and biomes (which the brush engine keeps itself). Each step is an entry of one of six kinds:
 *
 * - `{ kind: "vector", snapshot }`: the vector state as it was (see
 *   getVectorStateSnapshot below). Stepping through it restores the snapshot and keeps
 *   the state it replaced, for stepping back.
 * - `{ kind: "owners", levelId, patch }`: cells of one level that changed owner (an
 *   OwnerLayer patch, which holds each cell's owner before and after). Undo applies it backwards,
 *   redo forwards; the entry is the same both ways. A brush stroke on a region level is one such
 *   entry, however long the stroke, so region painting costs memory in proportion to what was
 *   painted, never a copy of the level.
 * - `{ kind: "levelOwners", levelId, before, after }`: a level's whole owner array, encoded (or
 *   null where the level has none), before and after a change too wide for a patch to be small
 *   (a level deleted, or every cell resampled). Undo puts `before` back, redo `after`.
 * - `{ kind: "noise", before, after }`: the noise frame (pan offsets and elevation scale; see
 *   NoiseTransform) before and after the noise was panned or rescaled. Undo puts the map back
 *   into `before`, redo into `after`, moving the brush strokes with it; the terrain is regenerated
 *   by the studio once the step is applied, since the frame is one of its inputs. Panning or
 *   rescaling records this beside a vector snapshot and the levels' owner arrays, so one Undo
 *   steps the terrain and everything on it back together.
 * - `{ kind: "modelRun", before, after }`: the generator's saved model-cell outputs (see
 *   ModelRun) before and after a run. Undo puts `before` back, redo `after`; both are kept as they
 *   are (a run's outputs are never changed in place), so the entry costs no copy.
 * - `{ kind: "influence", influence, patch }`: cells of one kind of the painted influences (see
 *   Influences) that changed step, as an OwnerLayer patch; applied as an owners entry is.
 * - `{ kind: "influenceLayer", influence, before, after }`: one kind's whole steps, encoded (or null
 *   for none), before and after a change across the map (Clear, or the steps moved with the noise).
 * - `{ kind: "links", before, after }`: the world's links before and after a step of this map that
 *   placed them again (an Underground map's run giving its gates; B3b). Undo puts `before` back,
 *   redo `after`.
 * - `{ kind: "composite", entries }`: several of the above made by one action (deleting a region
 *   changes the layer sets and its cells). Undo steps its entries backwards, redo forwards.
 *
 * Entries live in the studio's `pinHistory` (undo) and `pinRedoStack` (redo), and each counts as
 * one "vector" step in the studio's combined ledger, so a composite action is one Undo however
 * many entries it holds. HISTORY_MAX counts entries, as it always has.
 */
export class VectorHistory {
    static KIND = Object.freeze({ VECTOR: "vector", OWNERS: "owners", LEVEL_OWNERS: "levelOwners", NOISE: "noise", MODEL_RUN: "modelRun", EDITED: "edited", INFLUENCE: "influence", INFLUENCE_LAYER: "influenceLayer", LINKS: "links", COMPOSITE: "composite" });

    /**
     * Generates a deep-cloned snapshot of the current vector state.
     *
     * The custom biomes are not in it (S0 step 4): they are the world's (World › Biomes), whose
     * changes are put back by Revert changes, not undone with the map's edits (see WorldEditors).
     *
     * The layer sets are included (their levels, regions and styles), but not the owner arrays
     * of the levels: those are far larger and change by patches, which have history entries of
     * their own (the other kinds of entry above).
     *
     * The map's styles (`uiState.custom{Route,Region,Label,Pin}Styles`) are included as well: a
     * style edited in the inspector changes every object that follows it, so one undo step puts
     * the style and its objects back together, and undoing a Save as… takes away the style it made.
     */
    static getVectorStateSnapshot(app) {
        return VectorHistory.#vectorState(app, platform.utils.deepClone);
    }

    /**
     * The current vector state in the snapshot's shape, its lists the map's own (not copied): for
     * reading only, as Undo's name and outline compare it with a step's snapshot (PF: copying every
     * pin and route on each redraw of the buttons froze the Routes and pins tool).
     */
    static vectorStateNow(app) {
        return VectorHistory.#vectorState(app, (value) => value);
    }

    /** The vector state, each of its lists passed through `copy` (see getVectorStateSnapshot). */
    static #vectorState(app, copy) {
        return {
            tectonicFaults: copy(app.tectonicFaults),
            activeFaultId: app.activeFaultId,
            manualRivers: copy(app.manualRivers),
            activeRiverId: app.activeRiverId,
            landMasks: copy(app.landMasks || []),
            activeLandMaskId: app.activeLandMaskId,
            pins: copy(app.mapPins),
            routes: copy(app.mapRoutes),
            layerSets: copy(app.layerSets ?? []),
            mapLabels: copy(app.mapLabels),
            // The document's own, never the Geology map's, which keeps its decorations in its own history (FA4d)
            mapDecorations: copy((app.document ?? app).mapDecorations),
            // The map in view's scale bar where it was moved to (Ken's FA4d tests, 8), as one item so an
            // Undo's outline finds it as it finds a decoration (see MapStudio#firstChangedEntity)
            scaleBar: VectorHistory.scaleBarOf(app),
            activeRouteId: app.activeRouteId,
            activeRegionId: app.activeRegionId,
            // What the last fill-in read (see Infilling.inputs), so undoing a fill-in gives back the one before
            infill: app.infillInputs ? { ...app.infillInputs } : null,
            styles: Object.fromEntries(VectorHistory.STYLE_LISTS.map((key) => [key, copy(app.uiState?.[key] ?? null)])),
        };
    }

    /**
     * Restores the vector arrays and active IDs from a history snapshot.
     */
    static restoreVectorStateSnapshot(app, state) {
        app.tectonicFaults = state.tectonicFaults || app.tectonicFaults;
        app.activeFaultId = state.activeFaultId || null;
        app.manualRivers = state.manualRivers || app.manualRivers;
        app.activeRiverId = state.activeRiverId || null;
        app.landMasks = state.landMasks || app.landMasks || [];
        app.activeLandMaskId = state.activeLandMaskId || null;
        app.mapPins = state.pins || app.mapPins;
        app.mapRoutes = state.routes || app.mapRoutes;
        app.layerSets = state.layerSets || app.layerSets;
        // The session draws from the layer sets it was given, so it is given the restored ones
        app.meshSession?.setLayerSets(app.layerSets);
        app.mapLabels = state.mapLabels || app.mapLabels;
        const holder = app.document ?? app;
        holder.mapDecorations = state.mapDecorations || holder.mapDecorations;
        if (state.scaleBar) VectorHistory.setScaleBar(app, state.scaleBar);
        app.activeRouteId = state.activeRouteId || null;
        app.activeRegionId = state.activeRegionId || null;
        if ("infill" in state) app.infillInputs = state.infill;
        for (const key of VectorHistory.STYLE_LISTS) if (state.styles && key in state.styles) app.uiState[key] = state.styles[key];
    }

    /**
     * The map in view's scale bar's place, as a one-item list (see getVectorStateSnapshot), or
     * null where there are no Cartography settings to read (FA4d).
     * @returns {Array<{id: string, x: number, y: number}>|null}
     */
    static scaleBarOf(app) {
        const settings = app.cartographySettings ?? app.uiState;
        return settings ? [{ id: "scaleBar", x: settings.cartographyScaleX, y: settings.cartographyScaleY }] : null;
    }

    /** Puts the map in view's scale bar back where a snapshot had it (see scaleBarOf). */
    static setScaleBar(app, scaleBar) {
        const settings = app.cartographySettings ?? app.uiState;
        const [place] = scaleBar;
        if (!settings || !place) return;
        settings.cartographyScaleX = place.x;
        settings.cartographyScaleY = place.y;
    }

    /** The map's style lists in uiState, which the undo history keeps (see getVectorStateSnapshot). */
    static STYLE_LISTS = Object.freeze(["customRouteStyles", "customRegionStyles", "customLabelStyles", "customPinStyles"]);

    /** An entry restoring the vector state as it is now. Take it before changing anything. */
    static snapshot(app) {
        return { kind: this.KIND.VECTOR, snapshot: VectorHistory.getVectorStateSnapshot(app) };
    }

    /** An entry for a patch of one level's owners (null for a patch that changed nothing). */
    static owners(levelId, patch) {
        return patch?.cells.length ? { kind: this.KIND.OWNERS, levelId, patch } : null;
    }

    /** An entry for a patch of one kind of influence's steps (null for a patch that changed nothing). */
    static influence(kind, patch) {
        return patch?.cells.length ? { kind: this.KIND.INFLUENCE, influence: kind, patch } : null;
    }

    /** An entry replacing one kind of influence's whole steps (encoded, or null for none). */
    static influenceLayer(kind, before, after) {
        return { kind: this.KIND.INFLUENCE_LAYER, influence: kind, before, after };
    }

    /** An entry replacing a level's whole owner array (encoded, or null for none). */
    static levelOwners(levelId, before, after) {
        return { kind: this.KIND.LEVEL_OWNERS, levelId, before, after };
    }

    /** An entry moving the map between two noise frames (see NoiseTransform.current). */
    static noise(before, after) {
        return { kind: this.KIND.NOISE, before, after };
    }

    /**
     * An entry replacing the generator's saved outputs (app.modelRun; null for none) and, when
     * given, the generator rules the map follows with them (uiState.generatorRevision, see
     * GeneratorRevision), so undoing a run on an older map gives it back its older rules too.
     * @param {object|null} before
     * @param {object|null} after
     * @param {{before: number, after: number}} [revision]
     */
    static modelRun(before, after, revision = null) {
        return revision ? { kind: this.KIND.MODEL_RUN, before, after, revision } : { kind: this.KIND.MODEL_RUN, before, after };
    }

    /** An entry putting the world's links back (see WorldLinks); null when they did not change. */
    static links(before, after) {
        return JSON.stringify(before) === JSON.stringify(after) ? null : { kind: this.KIND.LINKS, before, after };
    }

    /**
     * Every links entry a map document's vector history holds, those inside a composite included,
     * with its links before and after given by `rename`: a save renames the maps they join (see
     * WorldLinks.saved).
     * @param {object} document - The map document (its `pinHistory` and `pinRedoStack`).
     * @param {(links: object[]) => object[]} rename
     */
    static renameLinks(document, rename) {
        const visit = (entry) => {
            if (entry.kind === this.KIND.COMPOSITE) entry.entries.forEach(visit);
            else if (entry.kind === this.KIND.LINKS) {
                entry.before = rename(entry.before);
                entry.after = rename(entry.after);
            }
        };
        for (const entry of [...(document.pinHistory ?? []), ...(document.pinRedoStack ?? [])]) visit(entry);
    }

    /** Generated regions a change marked edited (see GeneratedEdits.markPatched), by id; null when none. */
    static edited(regionIds) {
        return regionIds?.length ? { kind: this.KIND.EDITED, regionIds } : null;
    }

    /** One entry for several, leaving out empty ones; a single entry stands on its own. */
    static composite(entries) {
        const kept = entries.filter(Boolean);
        return kept.length === 1 ? kept[0] : { kind: this.KIND.COMPOSITE, entries: kept };
    }

    /**
     * Records an undo step: the entry goes onto the undo stack (the oldest is dropped past
     * HISTORY_MAX), the redo stack is cleared, and the combined ledger gains a vector step.
     * @param {object} app
     * @param {object} entry
     */
    static push(app, entry) {
        if (!entry || (entry.kind === this.KIND.COMPOSITE && entry.entries.length === 0)) return;
        app.pinHistory.push(entry);
        if (app.pinHistory.length > FILRODENSWMB.LIMITS.HISTORY_MAX) app.pinHistory.shift();
        app.pinRedoStack = [];

        app.globalHistoryLedger ??= [];
        app.globalHistoryLedger.push("vector");
        app.globalRedoLedger = [];
        if (app.globalHistoryLedger.length > FILRODENSWMB.LIMITS.HISTORY_MAX) app.globalHistoryLedger.shift();
    }

    /**
     * Steps one entry back (undo) or forward (redo): takes it from one stack, applies it, and puts
     * what reverses it on the other.
     * @param {object} app
     * @param {boolean} isUndo
     * @returns {boolean} Whether there was an entry to step through.
     */
    static step(app, isUndo) {
        const source = isUndo ? app.pinHistory : app.pinRedoStack;
        const target = isUndo ? app.pinRedoStack : app.pinHistory;
        if (!source.length) return false;
        target.push(this.#apply(app, source.pop(), isUndo));
        return true;
    }

    /**
     * Applies an entry in one direction and returns the entry that reverses it.
     * @returns {object}
     */
    static #apply(app, entry, isUndo) {
        switch (entry.kind) {
            case this.KIND.OWNERS:
                return this.#applyOwners(app, entry, isUndo);
            case this.KIND.LEVEL_OWNERS:
                app.meshSession?.restoreLevelOwners(entry.levelId, isUndo ? entry.before : entry.after);
                return entry;
            case this.KIND.NOISE:
                NoiseTransform.apply(app, isUndo ? entry.before : entry.after);
                return entry;
            case this.KIND.MODEL_RUN:
                app.modelRun = isUndo ? entry.before : entry.after;
                if (entry.revision && app.uiState) app.uiState.generatorRevision = isUndo ? entry.revision.before : entry.revision.after;
                return entry;
            case this.KIND.EDITED:
                this.#applyEdited(app, entry, isUndo);
                return entry;
            case this.KIND.LINKS: {
                app.worldLinks = isUndo ? entry.before : entry.after;
                // The maps at their ends are written again at the next save
                const ends = new Set([...entry.before, ...entry.after].flatMap((link) => [link.upper, link.lower]));
                app.linksChanged?.(ends);
                return entry;
            }
            case this.KIND.INFLUENCE:
                this.#applyInfluence(app, entry, isUndo);
                return entry;
            case this.KIND.INFLUENCE_LAYER:
                app.meshSession?.influences?.restoreKind(entry.influence, isUndo ? entry.before : entry.after);
                return entry;
            case this.KIND.COMPOSITE: {
                const order = isUndo ? [...entry.entries].reverse() : entry.entries;
                const reversed = order.map((inner) => this.#apply(app, inner, isUndo));
                return { kind: this.KIND.COMPOSITE, entries: isUndo ? reversed.reverse() : reversed };
            }
            default: {
                const current = this.snapshot(app);
                VectorHistory.restoreVectorStateSnapshot(app, entry.snapshot);
                return current;
            }
        }
    }

    /** Undo unmarks the regions a change marked edited; redo marks them again. */
    static #applyEdited(app, entry, isUndo) {
        const ids = new Set(entry.regionIds);
        for (const set of app.layerSets ?? []) {
            for (const level of set.levels) {
                for (const region of level.regions) if (ids.has(region.id) && region.generated) region.generated.edited = !isUndo;
            }
        }
    }

    static #applyInfluence(app, entry, isUndo) {
        const layer = app.meshSession?.influences?.layer(entry.influence);
        if (!layer) return;
        if (isUndo) layer.revert(entry.patch);
        else layer.apply(entry.patch);
    }

    static #applyOwners(app, entry, isUndo) {
        const session = app.meshSession;
        if (!session) return entry;
        const layer = session.layer(entry.levelId);
        if (isUndo) layer.revert(entry.patch);
        else layer.apply(entry.patch);
        session.ownersChanged(entry.levelId, entry.patch);
        return entry;
    }

    /** Whether an entry changes the painted influences (so the Influences tool's overlay must be drawn again). */
    static touchesInfluences(entry) {
        if (!entry) return false;
        if (entry.kind === this.KIND.COMPOSITE) return entry.entries.some((inner) => this.touchesInfluences(inner));
        return entry.kind === this.KIND.INFLUENCE || entry.kind === this.KIND.INFLUENCE_LAYER;
    }

    /**
     * Whether an entry changes any owner array (so the regions must be redrawn even if no vector
     * snapshot differs).
     */
    static touchesOwners(entry) {
        if (!entry) return false;
        if (entry.kind === this.KIND.COMPOSITE) return entry.entries.some((inner) => this.touchesOwners(inner));
        return entry.kind === this.KIND.OWNERS || entry.kind === this.KIND.LEVEL_OWNERS;
    }

    /**
     * The vector snapshot an entry would restore, if it holds one (a composite's first), for the
     * undo preview's comparison with the state now.
     */
    static snapshotOf(entry) {
        if (!entry) return null;
        if (entry.kind === this.KIND.VECTOR) return entry.snapshot;
        if (entry.kind === this.KIND.COMPOSITE) return entry.entries.map((inner) => this.snapshotOf(inner)).find(Boolean) ?? null;
        return null;
    }

    /**
     * The bounds of the cells an entry's owner patches change, for the undo preview: the sites of
     * the changed cells widened by a cell's reach. Null when the entry changes no cells in place
     * (or the session is gone).
     * @returns {{minX: number, minY: number, maxX: number, maxY: number}|null}
     */
    static patchBounds(app, entry) {
        const mesh = app.meshSession?.mesh;
        if (!mesh || !entry) return null;
        const patches = this.#patches(entry);
        let box = null;
        for (const patch of patches) {
            for (const cell of patch.cells) {
                const x = mesh.siteX(cell);
                const y = mesh.siteY(cell);
                if (!box) box = { minX: x, minY: y, maxX: x, maxY: y };
                else {
                    box.minX = Math.min(box.minX, x);
                    box.minY = Math.min(box.minY, y);
                    box.maxX = Math.max(box.maxX, x);
                    box.maxY = Math.max(box.maxY, y);
                }
            }
        }
        return box;
    }

    static #patches(entry) {
        if (entry.kind === this.KIND.OWNERS || entry.kind === this.KIND.INFLUENCE) return [entry.patch];
        if (entry.kind === this.KIND.COMPOSITE) return entry.entries.flatMap((inner) => this.#patches(inner));
        return [];
    }
}
