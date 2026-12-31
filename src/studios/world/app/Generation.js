import { FILRODENSWMB } from "../../../config.js";
import { generateInBackground } from "../generator/Generate.js";
import { buildGeneratorPayload } from "../generator/GeneratorInput.js";
import { GeneratorRevision } from "../generator/GeneratorRevision.js";
import { materialise } from "../generator/Materialise.js";
import { createPoliticalSet } from "../generator/MaterialiseRegions.js";
import { culturesOnGround, panelSettings } from "../generator/GeneratorSettings.js";
import { encodeModelRun } from "../generator/ModelRun.js";
import { Geology } from "../layers/Geology.js";
import { effectiveKmPerPx } from "../mesh/Schema.js";
import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { RenderTimer } from "../../../kernel/util/RenderTimer.js";
import { DetailLevel } from "./DetailLevel.js";
import { FieldSpecs } from "./FieldSpecs.js";
import { MapDialogManager } from "./MapDialogManager.js";
import { MapStateManager } from "./MapStateManager.js";
import { PinStyles } from "./PinStyles.js";
import { Regeneration, isRunRoute } from "./Regeneration.js";
import { RunInputs } from "./RunInputs.js";
import { RunSources } from "./RunSources.js";
import { VectorHistory } from "./VectorHistory.js";
import { SettlementPins } from "../settlement/SettlementPins.js";
import { StyleSeeds } from "./StyleSeeds.js";

/**
 * Running the generator on the open map and writing what it makes onto it: the input is gathered
 * from the studio, the run goes to the background worker under the processing overlay (with its
 * progress and Cancel), and the result becomes a Political layer set, routes and pins beside the
 * map's own content (see Materialise), as one undo step.
 *
 * The styles generated content uses are the map's own: route styles by id (see
 * GENERATOR.ROUTE_STYLES) and pin styles by tier (see PINS.DEFAULT_STYLES), each added from the
 * defaults when the map lacks it, so a map whose styles were edited keeps its look and one whose
 * styles were deleted gets them back for the run.
 */
export class Generation {
    /**
     * Whether Generate is off on the open map: a regional map still under the map it was cut from
     * and holding that map's run (its parentRun), which Fill in builds on. A run here would be made
     * on the regional map's own, finer terrain, blind to the land beyond its edges, and so would not
     * match its parent whatever settings it carried. Clone as new (in Worlds) makes a copy
     * of its own, where Generate is back with the settings carried from the parent; a regional map
     * with no copy of its parent's run can still be generated, as can a world no longer cut from
     * anything (its parent deleted), whose map still names the map it came from.
     * @param {object} app
     */
    static heldByParent(app) {
        const world = app?.world;
        if (world && !world.held && !world.parentWorldId) return false;
        return !!(app?.currentParentId && app?.parentRun);
    }

    /**
     * Runs the generator with the map's Generate settings (see GeneratePanel) and adds its output
     * to the map. When the map already holds generated content, the user is asked first (the new
     * run is added beside it). Does nothing while the map's mesh or terrain is not ready, or when
     * other cancellable work is under way.
     * @param {object} app - The studio.
     * @param {{confirmed?: boolean}} [options] - `confirmed`: asked already (Generate all), so
     *     Generate again's question is not asked again.
     * @returns {Promise<boolean>} Whether content was added.
     */
    static async run(app, { confirmed = false } = {}) {
        // A world open view only (WL) runs nothing: its notice says why
        if (app.viewOnly) return false;
        if (this.heldByParent(app)) {
            platform.notify.warn(platform.i18n.localize("FILRODENSWMB.UI.GenerateHeldByParentWarn"));
            return false;
        }
        if (!this.ready(app)) {
            platform.notify.warn(platform.i18n.localize("FILRODENSWMB.UI.MapNotReady"));
            return false;
        }
        const settings = panelSettings(app.uiState.generatorSettings);
        // Use the default styles, when the reader has not chosen, follows whether the map's styles are an older set
        settings.output.defaultStyles ??= this.stylesLookOlder(app);
        // Generate all has asked already, for every map it runs
        if (!confirmed && !(await this.confirmAgain(app))) return false;
        let result;
        try {
            result = await app.runCancellable(this.stageText(STAGES[0].id, 0), (signal, overlay) => this.#runWork(app, settings, signal, overlay));
        } catch (error) {
            console.error("FWMB | Generation failed:", error);
            platform.notify.error(platform.i18n.localize("FILRODENSWMB.UI.GenerateFailed"));
            return false;
        }
        return !!result;
    }

    /**
     * Whether the Surface map can be run now: its mesh and terrain made (the Surface map's run's
     * `ready`; see MapRuns). A later map type's run reads its own map's buffers.
     */
    static ready(app) {
        return !!app.meshSession?.aggregates && !!app.currentElevationData;
    }

    /** The run under the overlay: the generator in the background, then the result written onto the map. */
    static async #runWork(app, settings, signal, overlay) {
        const progress = new RunProgress(overlay, (stage, pct, age, ages) => this.stageText(stage, pct, age, ages));
        // Once an age has finished, the run can end keeping the ages finished
        const stop = new AbortController();
        let offered = 0;
        const onProgress = ({ stage, pct, age, ages }) => {
            progress.update(stage, pct, age, ages);
            const finished = (age ?? 1) - 1;
            if (finished > offered && !stop.signal.aborted) {
                offered = finished;
                overlay.keep?.(platform.i18n.format("FILRODENSWMB.UI.GenerateKeepAges", { count: finished }), () => {
                    stop.abort();
                    overlay.keep?.(null);
                });
            }
        };
        // The run's times in the console, as a render's are, so a map's run can be timed in either host
        const timer = new RenderTimer();
        timer.begin("Peoples and realms");
        try {
            // What the run reads of the Geology map (U-surface), once it is loaded or made
            let mark = performance.now();
            const below = await this.belowReads(app, settings);
            mark = timer.lap("Reading the Geology map", mark, below ? [below.rock && "rock", below.deposits && "deposits"].filter(Boolean).join(" and ") : "not read");
            const result = await generateInBackground(() => this.payload(app, settings, { revision: GeneratorRevision.CURRENT, userRegions: RunSources.userRegions(app), below }), { signal, stopSignal: stop.signal, onProgress }).catch((error) => {
                if (error?.name === "AbortError") return null;
                throw error;
            });
            if (!result) return null;
            // Below ground, inside the run (U-surface): its own parts, so they can be told from the rest
            const { underground = 0, gates = 0, mines = 0 } = result.timings ?? {};
            const belowNote = underground || gates || mines ? `below ground ${underground + gates + mines}ms: rock cells and underground run ${underground}ms, gates ${gates}ms, mines ${mines}ms` : "";
            mark = timer.lap("The run (in the worker)", mark, belowNote);
            progress.update(MATERIALISE_STAGE, FULL);
            await nextPaint();
            this.apply(app, result, settings.output, { geology: !!below });
            timer.lap("Writing onto the map", mark);
            return result;
        } finally {
            const summary = timer.end();
            if (summary) console.log(summary);
            progress.stop();
        }
    }

    /** The progress line: the age (when there are several), the stage's name and how far the run has come. */
    static stageText(stage, pct, age = null, ages = null) {
        const line = platform.i18n.format("FILRODENSWMB.UI.GenerateProgress", { stage: platform.i18n.localize(`FILRODENSWMB.UI.GenerateStage${stage.charAt(0).toUpperCase()}${stage.slice(1)}`), pct: Math.round(pct) });
        return ages > 1 ? platform.i18n.format("FILRODENSWMB.UI.GenerateProgressAge", { age, ages, line }) : line;
    }

    /**
     * Before a run on a map that already holds generated content: a confirmation giving what the
     * run replaces and how much is kept (see Regeneration). True to go ahead (or when nothing would
     * be replaced).
     */
    static async confirmAgain(app) {
        return this.#confirmReplacing(app, "FILRODENSWMB.UI.GenerateAgain", "FILRODENSWMB.UI.GenerateAgainMessage", "FILRODENSWMB.UI.GenerateAgain");
    }

    static async #confirmReplacing(app, titleKey, messageKey, actionKey) {
        const { removed, kept } = Regeneration.plan(app);
        if (!removed.realms && !removed.places && !removed.routes) return true;
        // Each count with its one form (FA5c: "1 realm"), and what is kept said only where there is some
        const shown = {
            realms: Measure.counted("FILRODENSWMB.UI.CountRealms", removed.realms),
            places: Measure.counted("FILRODENSWMB.UI.CountPlaces", removed.places),
            routes: Measure.counted("FILRODENSWMB.UI.CountRoutes", removed.routes),
            kept: kept ? Measure.counted("FILRODENSWMB.UI.GenerateKept", kept) : platform.i18n.localize("FILRODENSWMB.UI.GenerateKeptNone"),
        };
        return MapDialogManager._confirmDialog(platform.i18n.localize(titleKey), platform.i18n.format(messageKey, shown), { confirmLabel: platform.i18n.localize(actionKey) });
    }

    /**
     * Remove generated content (the Results section): every generated realm, place and route not
     * kept goes, after a confirmation, as one undo step (see Regeneration). Returns whether anything went.
     * @param {object} app
     * @returns {Promise<boolean>}
     */
    static async removeGenerated(app) {
        const { removed } = Regeneration.plan(app);
        if (!removed.realms && !removed.places && !removed.routes) {
            platform.notify.info(platform.i18n.localize("FILRODENSWMB.UI.RemoveGeneratedNothing"));
            return false;
        }
        if (!(await this.#confirmReplacing(app, "FILRODENSWMB.UI.RemoveGenerated", "FILRODENSWMB.UI.RemoveGeneratedMessage", "FILRODENSWMB.UI.RemoveGenerated"))) return false;
        const before = VectorHistory.snapshot(app);
        const removal = Regeneration.remove(app);
        // What the run gave hand-placed settlement pins goes with it; the pins stay
        for (const pin of app.mapPins ?? []) delete pin.modelled;
        // And so does what it made of the reader's own regions; the regions stay
        for (const set of app.layerSets ?? []) for (const level of set.levels) for (const region of level.regions) delete region.modelled;
        const modelRunBefore = app.modelRun ?? null;
        app.modelRun = null;
        const owners = removal.owners.map((entry) => VectorHistory.levelOwners(entry.levelId, entry.before, entry.after));
        VectorHistory.push(app, VectorHistory.composite([before, ...owners, VectorHistory.modelRun(modelRunBefore, null)]));
        this.#afterChange(app);
        return true;
    }

    static #afterChange(app) {
        app._repaintVectors();
        app.view?.render(["context"]);
        app.markDirty();
    }

    /**
     * How much generated content the map holds, from any run: realms, places (pins) and routes.
     * @param {object} app
     * @returns {{realms: number, places: number, routes: number}}
     */
    static counts(app) {
        const generated = (item) => !!item?.generated;
        const regions = (app.layerSets ?? []).flatMap((set) => set.levels ?? []).flatMap((level) => level.regions ?? []);
        return {
            realms: regions.filter((region) => region.generated?.kind === "realm").length,
            places: (app.mapPins ?? []).filter(generated).length,
            routes: (app.mapRoutes ?? []).filter(isRunRoute).length,
        };
    }

    /**
     * The generator's input from the open map (see GeneratorInput). Every array is a copy, so it
     * may be moved to the worker. It follows the generator rules the map does (see
     * GeneratorRevision), as Travel and Fill in must; a run asks for the current ones.
     * @param {object} app
     * @param {object} [settings]
     * @param {{revision?: number, userRegions?: object|null, influences?: boolean}} [options] -
     *     revision: the rules to follow instead of the map's; userRegions: the map's own regions a
     *     run builds round (see userRegions), which only a run needs; influences: whether to carry
     *     the painted influences (see Influences), which Travel's network and the Influences tool's
     *     own capacity layer leave out (neither reads them); cultures: the cultures it reads, those
     *     living on the ground by default (a culture of the sky alone is the Aerial map's; Layers 4b).
     */
    static payload(app, settings = panelSettings(app.uiState.generatorSettings), { revision = GeneratorRevision.of(app.uiState), userRegions = null, influences = true, below = null, cultures = culturesOnGround(app.uiState.cultures) } = {}) {
        const mesh = app.meshSession.mesh;
        const { params } = MapStateManager.getDerivedMapParameters(app.uiState, app.customBiomeColors);
        const payload = buildGeneratorPayload({
            mesh,
            buffers: { elevation: app.currentElevationData, moisture: app.currentMoistureData, temperature: app.currentTemperatureData, waterMask: app.bufferWaterMask, biomeOverrides: app.currentBiomeOverrides },
            seaLevel: app.uiState.seaLevel,
            kmPerPx: mesh.kmPerPx,
            riverData: app.currentRiverData,
            biomeParams: { customBiomeRules: params.customBiomeRules, biomePalette: params.biomePalette, biomeSides: params.biomeSides },
            customBiomes: app.uiState.customBiomes ?? [],
            mapSeed: app.uiState.mapSeed,
            // A sea of cloud (the Aerial map's) feeds no one: no fishing
            settings: { seed: settings.seed || undefined, nameBase: settings.nameBase, world: app.uiState.cloudSea === true ? { ...settings.world, fishing: false } : settings.world, ages: settings.ages, cultures, ...(settings.underground ? { underground: structuredClone(settings.underground) } : {}) },
            seats: [...RunSources.seats(app), ...RunSources.linkSeats(app)],
            revision,
            userRegions,
            routes: RunSources.userRoutes(app),
            influences: influences ? this.influencePixels(app) : null,
        });
        return below ? withBelow(payload, below) : payload;
    }

    /**
     * What a run reads of the open world's Geology map (U-surface's case B), after waiting for it to
     * be loaded or made (GeologyMap.ready): its rock as shown when Underground settlements is on
     * and a culture lives below, and its deposits as shown when Mines is on. Null when it reads
     * neither, or the world has no Geology map, so the run is as before (the run report says when
     * a culture living only below had nowhere to live).
     * @param {object} app
     * @param {object} settings - The Generate panel's settings (panelSettings).
     * @returns {Promise<{rock: (() => Uint8Array)|null, deposits: object[]|null, seed: number}|null>}
     */
    static async belowReads(app, settings) {
        const reads = RunSources.geologyReads(app, settings);
        if (!reads.rock && !reads.deposits) return null;
        const geology = app.geology;
        await geology?.ready?.().catch(() => {});
        if (!geology?.exists) return null;
        return {
            rock: reads.rock ? () => RunSources.rockClasses(geology.made.raster) : null,
            deposits: reads.deposits ? RunSources.depositsShown(geology.made.deposits) : null,
            seed: Geology.seedOf(geology.file?.seed ?? ""),
        };
    }

    /**
     * The influences painted on the map, per pixel as the generator reads them (see
     * Influences.pixels): each kind painted, or null when none is.
     * @param {object} app
     * @returns {{capacity: Int8Array|null, security: Int8Array|null}|null}
     */
    static influencePixels(app) {
        const session = app.meshSession;
        if (!session?.influences?.any()) return null;
        return { capacity: session.influences.pixels(session.mesh, "capacity"), security: session.influences.pixels(session.mesh, "security") };
    }

    /**
     * The user regions on the display mesh, for writing the run (see MaterialiseRegions): each
     * level of the target set by depth, its owners and the keys of the regions it keeps. Called
     * once the run's replaced regions are gone, so the target's regions are those it keeps.
     */
    static #userDisplay(app) {
        const levels = RunSources.userLevels(app);
        if (!levels) return null;
        return levels.map((level) => ({ owners: app.meshSession.layer(level.id).owners, keys: new Set(level.regions.map((region) => region.key)) }));
    }

    /**
     * Writes a run's output onto the map as one undo step: what earlier runs made and the reader
     * has not kept is replaced (see Regeneration), and the run's regions go into the Political set
     * that remains (a new one when none does), with its routes, its pins (none on a kept pin's
     * cell), any style the run needed that the map lacked, and its model-cell outputs (app.modelRun).
     * @param {object} app
     * @param {object} result - A generator run.
     * @param {object} [output] - What to write (see GeneratorSettings.resolveOutput); all of it when left out.
     * @param {{geology?: boolean, layer?: object|null}} [read] - geology: the run read the Geology map (see belowReads), so its
     *     fingerprint keeps it; layer: a layer map's own run (an Underground map's, B3b, see
     *     BandGeneration.apply; the Aerial map's, Layers 4b, see AerialGeneration.apply), which may
     *     write its pins by its own tiers and styles (`pinStyleFor`, `tiers`) and its routes by its own
     *     styles (`routeStyleFor`), gives its pins their records (`placed`), keeps its own fingerprint
     *     (`inputs`) and revision (`written`), may add links (`links`) and draw nothing (`quiet`), and
     *     leaves the Surface map's rules alone.
     */
    static apply(app, result, output = {}, { geology = false, layer = null } = {}) {
        const band = layer;
        const before = VectorHistory.snapshot(app);
        if (output.defaultStyles) this.resetStyles(app);
        this.ensureLabelStyles(app);
        const pinsBefore = app.mapPins ?? [];
        const removal = Regeneration.remove(app);
        const replaced = pinsBefore.filter((pin) => !app.mapPins.includes(pin));
        const session = app.meshSession;
        // The map's own regions the run was built round, as they stand once the rest has gone
        const userRegions = result.realms.some((realm) => realm.user !== undefined) || result.counties.some((county) => county.zone !== undefined) ? this.#userDisplay(app) : null;
        const runId = platform.utils.randomID();
        const made = materialise(session, result, {
            runId,
            idFactory: () => platform.utils.randomID(),
            layerSets: app.layerSets ?? [],
            names: this.names(),
            watersPx: this.watersPx(session.mesh.kmPerPx),
            routeStyleFor: band?.routeStyleFor ?? this.routeStyleFinder(app),
            routeStyleFields: (style) => MapDialogManager.routeStyleFields(style),
            pinStyleFor: band?.pinStyleFor ?? this.pinStyleFinder(app),
            applyPinStyle: (pin, style) => PinStyles.apply(app, pin, style),
            regionLabel: this.regionLabels(app),
            output,
            userRegions,
            // A mine of its own takes its deposit's visibility (U-surface)
            depositVisibility: (id) => app.geology?.deposit?.(id)?.visibility ?? "all",
            // An Underground map's tiers (B3b), registered with its run
            ...(band?.tiers ?? {}),
        });
        const owners = removal.owners.map((entry) => VectorHistory.levelOwners(entry.levelId, entry.before, entry.after));
        const merged = removal.target ? Regeneration.merge(app, removal.target, made.set) : null;
        let set = made.set;
        if (merged) {
            set = removal.target;
            owners.push(...merged.map((entry) => VectorHistory.levelOwners(entry.levelId, entry.before, entry.after)));
        } else {
            // A kept set the run could not write into (its levels differ) goes if it was left empty
            if (removal.target?.levels.every((level) => level.regions.length === 0)) owners.push(...this.#dropSet(app, removal.target));
            for (const level of made.set.levels) for (const region of level.regions) delete region.standsFor;
            app.layerSets = [...(app.layerSets ?? []), made.set];
            session.setLayerSets(app.layerSets);
            owners.push(...made.set.levels.map((level) => VectorHistory.levelOwners(level.id, null, made.owners[level.id])));
        }
        app.mapRoutes.push(...made.routes);
        this.#writeSeats(app, made.seated ?? []);
        const placed = Regeneration.placesBeside(app, made.pins, made.standing);
        // A settlement map follows its place, on every map: the new pin for it takes the old pin's id (L-surface)
        SettlementPins.follow(app, replaced, placed, app.settlementPinIds?.() ?? new Set());
        band?.placed?.(placed, result);
        app.mapPins.push(...placed);
        const modelRunBefore = app.modelRun ?? null;
        const revisionBefore = band ? null : GeneratorRevision.of(app.uiState);
        app.modelRun = encodeModelRun(result, runId);
        if (band) band.written?.(app.modelRun, result);
        else {
            // From now on the map follows the rules it was generated with (see GeneratorRevision)
            app.uiState.generatorRevision = GeneratorRevision.ofPayload(result);
            app.uiState.generatorStale = false;
        }
        app.activeLayerSetId = set.id;
        app.activeLevelId = set.levels[0].id;
        // The map's own items the run read, as the run leaves them, so a later change shows it out of date
        app.modelRun.inputs = band ? RunInputs.of(app, { inputs: band.inputs }) : RunInputs.of(app, { geology });
        // The links an Underground map's run gives its gates (B3b), undone with it
        const links = band?.links?.() ?? null;

        VectorHistory.push(app, VectorHistory.composite([before, ...owners, band ? VectorHistory.modelRun(modelRunBefore, app.modelRun) : VectorHistory.modelRun(modelRunBefore, app.modelRun, { before: revisionBefore, after: app.uiState.generatorRevision }), links ? VectorHistory.links(links.before, links.after) : null]));
        // An Underground map's run written while another map is in view draws nothing here (see BandGeneration.apply)
        if (band?.quiet) return;
        // The map is shown at the detail its scale leaves room for (a view setting, so not undone with the run)
        app.setDetailLevel?.(DetailLevel.forScale(session.mesh.kmPerPx), { repaint: false });
        app._repaintVectors();
        app.view?.render(["context"]);
        app.markDirty();
    }

    /**
     * What the run gave the places it built on settlement pins (see RunSources.seats): a hand-placed
     * pin keeps them as `modelled` (it stays the reader's, never moved or removed by a run); a kept
     * generated pin has its generated figures refreshed, keeping its name, place and style.
     */
    static #writeSeats(app, seated) {
        const byId = new Map((app.mapPins ?? []).map((pin) => [pin.id, pin]));
        for (const { pins, figures } of seated) {
            for (const id of pins) {
                const pin = byId.get(id);
                if (!pin) continue;
                if (!pin.generated) {
                    pin.modelled = { ...figures };
                    continue;
                }
                const { tier: _tier, capital: _capital, fortified: _fortified, port: _port, ...refreshed } = figures;
                for (const key of ["mix", "ages", "formerCapital"]) delete pin.generated[key];
                Object.assign(pin.generated, refreshed);
            }
        }
    }

    /**
     * An empty Political set as a run makes one (its three levels, named and drawn as a run's; see
     * MaterialiseRegions.createPoliticalSet), with the label styles generated regions use added
     * when the map lacks them, so a later run writes into it and keeps its levels' looks. Not added
     * to the map: the caller does that, inside its own undo step.
     * @param {object} app
     * @returns {object}
     */
    static newPoliticalSet(app) {
        this.ensureLabelStyles(app);
        // A new map's set is made before its mesh is built: its scale from the map's frame
        const kmPerPx = app.meshSession?.mesh?.kmPerPx ?? effectiveKmPerPx({ mapHeight: app.mapHeight, params: { latTop: app.uiState?.latTop, latBottom: app.uiState?.latBottom }, world: app.uiState?.world });
        return createPoliticalSet({ names: this.names(), watersPx: this.watersPx(kmPerPx), idFactory: () => platform.utils.randomID() });
    }

    /** Removes a set and its levels' owner arrays; returns the undo entries that bring them back. */
    static #dropSet(app, set) {
        const session = app.meshSession;
        const entries = set.levels.map((level) => VectorHistory.levelOwners(level.id, session.removeLevelOwners(level.id), null));
        app.layerSets = app.layerSets.filter((each) => each !== set);
        session.setLayerSets(app.layerSets);
        return entries;
    }

    /** The localised words generated content is named with (title and castle name templates hold "{name}"). */
    static names() {
        const word = (key) => platform.i18n.localize(key);
        return {
            set: word("FILRODENSWMB.UI.GeneratedPoliticalSet"),
            levels: [word("FILRODENSWMB.UI.GeneratedRealms"), word("FILRODENSWMB.UI.GeneratedDuchies"), word("FILRODENSWMB.UI.GeneratedCounties")],
            titles: { kingdom: word("FILRODENSWMB.UI.GeneratedKingdomTitle"), duchy: word("FILRODENSWMB.UI.GeneratedDuchyTitle"), county: word("FILRODENSWMB.UI.GeneratedCountyTitle") },
            castles: { castle: word("FILRODENSWMB.UI.GeneratedCastleName"), keep: word("FILRODENSWMB.UI.GeneratedKeepName"), hold: word("FILRODENSWMB.UI.GeneratedHoldName"), tower: word("FILRODENSWMB.UI.GeneratedTowerName") },
            formerCapital: word("FILRODENSWMB.UI.GeneratedFormerCapitalName"),
            mines: { ore: word("FILRODENSWMB.UI.GeneratedMineOre"), stone: word("FILRODENSWMB.UI.GeneratedMineStone"), gems: word("FILRODENSWMB.UI.GeneratedMineGems"), salt: word("FILRODENSWMB.UI.GeneratedMineSalt") },
        };
    }

    /** The realms' territorial waters: MESH.CLAIM_KM in map pixels, on the level editor's step. */
    static watersPx(kmPerPx) {
        const { STEP_PX, MAX_PX } = FILRODENSWMB.MESH.WATERS;
        const px = FILRODENSWMB.MESH.CLAIM_KM / kmPerPx;
        return Math.min(MAX_PX, Math.max(STEP_PX, Math.round(px / STEP_PX) * STEP_PX));
    }

    /**
     * Adds the label styles generated content uses (the political levels' and the settlement tiers')
     * from the defaults when the map lacks them, so pin styles that name them take their look.
     */
    static ensureLabelStyles(app) {
        const wanted = new Set([...Object.values(FILRODENSWMB.GENERATOR.REGION_LABEL_STYLES), ...FILRODENSWMB.PINS.DEFAULT_STYLES.map((tier) => tier.labelStyle).filter(Boolean)]);
        // From their seeds (StyleSeeds; FA3, 8.4)
        StyleSeeds.ensure(app, { set: "customLabelStyles", seeds: FILRODENSWMB.LABELS.DEFAULT_STYLES.filter((seed) => wanted.has(seed.id)) });
    }

    /** The label look of each political level's regions: its label style's fields, by kind. */
    static regionLabels(app) {
        const styles = app.uiState.customLabelStyles ?? [];
        return (kind) => {
            const style = styles.find((candidate) => candidate.id === FILRODENSWMB.GENERATOR.REGION_LABEL_STYLES[kind]);
            return style ? { quickStyle: style.id, ...FieldSpecs.labelStyleFields(style) } : {};
        };
    }

    /** Finds (or adds from the defaults) the route style of a transport and class. */
    static routeStyleFinder(app) {
        app.uiState.customRouteStyles ??= [];
        const styles = app.uiState.customRouteStyles;
        return (transport, routeClass) => {
            const id = FILRODENSWMB.GENERATOR.ROUTE_STYLES[transport]?.[routeClass];
            if (!id) return null;
            const style = styles.find((candidate) => candidate.id === id);
            if (style) return style;
            // From its seed (StyleSeeds; FA3, 8.4), as it is first needed
            const seed = FILRODENSWMB.ROUTES.DEFAULT_STYLES.find((candidate) => candidate.id === id);
            return seed ? StyleSeeds.ensure(app, { set: "customRouteStyles", seeds: [seed] }).styles.get(id) : null;
        };
    }

    /**
     * Finds (or adds from the defaults) the pin style of a tier: the style marked with the tier;
     * failing that, a style of a map made before styles were marked, recognised by its default
     * icon, which is marked now; failing that, the default style, added.
     */
    static pinStyleFinder(app) {
        PinStyles.ensure(app);
        const styles = app.uiState.customPinStyles;
        const defaults = PinStyles.defaults();
        return (tier) => {
            const found = this.#tierStyle(styles, tier);
            if (found) return found;
            const seed = defaults.find((style) => style.tier === tier);
            if (!seed) return null;
            styles.push(seed);
            return seed;
        };
    }

    /**
     * The map's pin style of a tier: the one marked with it, or failing that one of a map made
     * before styles were marked, recognised by the tier's default icon (and marked now); null when
     * there is neither.
     */
    static #tierStyle(styles, tier) {
        const marked = styles.find((style) => style.tier === tier);
        if (marked) return marked;
        // Only the older tiers (on the plain default colour) can be on a map from before marking
        const seed = FILRODENSWMB.PINS.DEFAULT_STYLES.find((candidate) => candidate.tier === tier);
        const icon = seed && !seed.color ? seed.icon : null;
        const unmarked = icon ? styles.find((style) => !style.tier && style.icon === icon) : null;
        if (unmarked) unmarked.tier = tier;
        return unmarked ?? null;
    }

    /**
     * Whether the map's settlement pin styles are still one of the module's older default sets
     * (GENERATOR.OLDER_PIN_SCALES), which suit an earlier scale: the Generate panel then starts
     * with Use the default styles on.
     * @param {object} app
     * @returns {boolean}
     */
    static stylesLookOlder(app) {
        const styles = app.uiState.customPinStyles ?? [];
        const MATCH = 1e-6;
        return FILRODENSWMB.GENERATOR.OLDER_PIN_SCALES.some((set) => {
            const compared = Object.entries(set).map(([tier, scale]) => {
                const style = styles.find((candidate) => candidate.tier === tier) ?? styles.find((candidate) => !candidate.tier && candidate.icon === FILRODENSWMB.PINS.DEFAULT_STYLES.find((seed) => seed.tier === tier)?.icon);
                return style ? Math.abs(style.scale - scale) < MATCH : null;
            });
            const found = compared.filter((match) => match !== null);
            return found.length >= FILRODENSWMB.GENERATOR.OLDER_PIN_SCALES_MIN && found.every(Boolean);
        });
    }

    /**
     * Use the default styles: the styles generated content takes (the settlement tiers' pin
     * styles, the political levels' and settlements' label styles, and the generated route styles)
     * are set back to the module's defaults, keeping their names, and everything that follows them
     * takes their new look. Part of the run's undo step.
     * @param {object} app
     */
    static resetStyles(app) {
        const config = MapDialogManager.QUICK_STYLE_CONFIG;
        const reset = (style, fields, type) => {
            Object.assign(style, fields);
            config[type].onCascade(app, style.id, style);
        };
        const labelIds = new Set([...Object.values(FILRODENSWMB.GENERATOR.REGION_LABEL_STYLES), ...FILRODENSWMB.PINS.DEFAULT_STYLES.map((tier) => tier.labelStyle).filter(Boolean)]);
        for (const { id, nameKey: _name, ...fields } of FILRODENSWMB.LABELS.DEFAULT_STYLES) {
            const style = labelIds.has(id) ? (app.uiState.customLabelStyles ?? []).find((candidate) => candidate.id === id) : null;
            if (style) reset(style, fields, "Label");
        }
        // The air lanes' styles too (Layers 4b), seeded once the Aerial map's run first made them
        const routeIds = new Set([FILRODENSWMB.GENERATOR.ROUTE_STYLES, FILRODENSWMB.GENERATOR.SKY.ROUTE_STYLES].flatMap((styles) => Object.values(styles).flatMap((byClass) => Object.values(byClass))));
        for (const { id, nameKey: _name, ...fields } of [...FILRODENSWMB.ROUTES.DEFAULT_STYLES, ...FILRODENSWMB.ROUTES.SKY_STYLES]) {
            const style = routeIds.has(id) ? (app.uiState.customRouteStyles ?? []).find((candidate) => candidate.id === id) : null;
            if (style) reset(style, fields, "Route");
        }
        const styles = app.uiState.customPinStyles ?? [];
        const generatedTiers = new Set(Object.values(FILRODENSWMB.GENERATOR.PIN_TIERS));
        for (const { id: _id, name: _name, ...fields } of PinStyles.defaults()) {
            const style = generatedTiers.has(fields.tier) ? this.#tierStyle(styles, fields.tier) : null;
            if (style) reset(style, fields, "Pin");
        }
    }
}

/** A payload with what the run reads of the Geology map (see Generation.belowReads): the rock a fresh copy each time, since it is transferred. */
function withBelow(payload, below) {
    if (below.rock) payload.rock = below.rock();
    if (below.deposits) payload.deposits = below.deposits.map((deposit) => ({ ...deposit }));
    payload.geologySeed = below.seed;
    return payload;
}

/** The run's stages, in order; writing onto the map follows them under its own name. */
const STAGES = FILRODENSWMB.GENERATOR.STAGES;
const MATERIALISE_STAGE = "materialise";
const FULL = 100;

/** Resolves once the window has painted (so the overlay shows a new line before blocking work). */
function nextPaint() {
    const frame = globalThis.requestAnimationFrame;
    if (!frame) return Promise.resolve();
    return new Promise((resolve) => frame(() => setTimeout(resolve, 0)));
}

/**
 * The overlay while a run works: the stage and percentage as its title, a bar showing how far it
 * has come, and a light-hearted line under it that changes every QUIP_MS (see GENERATOR.QUIPS).
 */
export class RunProgress {
    #overlay;
    #format;
    #timer = null;
    #quip;

    constructor(overlay, format) {
        this.#overlay = overlay;
        this.#format = format;
        const { QUIPS, QUIP_MS } = FILRODENSWMB.GENERATOR;
        this.#quip = 0;
        this.#showQuip();
        this.#timer = setInterval(() => {
            this.#quip = (this.#quip + 1) % QUIPS.length;
            this.#showQuip();
        }, QUIP_MS);
    }

    update(stage, pct, age = null, ages = null) {
        this.#overlay?.text(this.#format(stage, pct, age, ages));
        this.#overlay?.progress?.(pct / FULL);
    }

    stop() {
        clearInterval(this.#timer);
        this.#overlay?.detail?.(null);
        this.#overlay?.progress?.(null);
    }

    #showQuip() {
        this.#overlay?.detail?.(platform.i18n.localize(FILRODENSWMB.GENERATOR.QUIPS[this.#quip]));
    }
}
