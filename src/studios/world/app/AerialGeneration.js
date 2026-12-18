import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { RenderTimer } from "../../../kernel/util/RenderTimer.js";
import { generateInBackground } from "../generator/Generate.js";
import { culturesInSky, livesOf, panelSettings } from "../generator/GeneratorSettings.js";
import { isRunRoute } from "./Regeneration.js";
import { Generation, RunProgress } from "./Generation.js";
import { AERIAL_INPUTS } from "./RunInputs.js";
import { RunSources } from "./RunSources.js";
import { StyleSeeds } from "./StyleSeeds.js";

/**
 * The Aerial map's run (Layers 4b; plan §1 and §8, question 6): Peoples and realms on the Aerial
 * map. The Aerial map is a map of the Surface map's kind, so its run is the Surface map's
 * (Generation, Pipeline.runGenerator) on its own document's terrain and mesh, handed to SkyRun in
 * the worker for the world's ages as the sky takes them, and written onto its document by
 * Generation.apply with its own fingerprint (AERIAL_INPUTS), revision and air lanes.
 *
 * - **Its settings** are the Surface map's Peoples and realms settings (seed, name style, World,
 *   Output) with its own over them (`runSettings` in its file), as a band's (BandGeneration); its
 *   ages are always the world's. No Underground settlements or mines in the sky.
 * - **Its peoples** are the world's cultures that live in the sky (Lives' Sky tick), each with the
 *   Aerial map's own homelands for it (`homelands` in its file; Auto where none are given) and its
 *   own climate, as on the surface.
 * - **Its sea routes are air lanes** (GENERATOR.SKY.ROUTE_STYLES; the Sky lane styles seeded as first
 *   needed, ROUTES.SKY_STYLES), its ports reading as ports.
 * - **Out of date** by its own map (its islands and strokes, pins, routes, regions, influences,
 *   homelands, cultures of the sky, settings) and by the surface's climate it was made from, never
 *   by the Surface map's run (it reads none).
 */
export class AerialGeneration {
    /** The world's Aerial map whose document is in the studio's hands now (in view, or read through onMap), or null. */
    static mapIn(app) {
        const map = app?.aerial?.made ?? null;
        return map && app.document === map.document ? map : null;
    }

    /** Reads or writes on the Aerial map's document, whichever map is in view (see MapStudio.onMap). */
    static onMap(app, map, work) {
        if (!map || app.document === map.document) return work();
        if (typeof app.onMap === "function") return app.onMap(map.document, work);
        const was = app.document;
        app.document = map.document;
        try {
            return work();
        } finally {
            app.document = was;
        }
    }

    /** The world's cultures living in the sky (Lives' Sky tick). */
    static cultures(app) {
        return culturesInSky((app.worldState ?? app.uiState)?.cultures ?? []);
    }

    /**
     * Its Peoples and realms settings: the Surface map's, with its own over them, and the world's
     * ages; never Underground settlements or mines.
     * @returns {object} As GeneratorSettings.panelSettings gives them.
     */
    static settings(app, map) {
        const surface = (app.worldState ?? app.uiState)?.generatorSettings ?? {};
        const own = map?.file?.runSettings ?? {};
        return panelSettings({ ...surface, ...own, ages: surface.ages, underground: null });
    }

    /**
     * Keeps its own settings (its seed, name style, Society and Output) in its file: made from the
     * Surface map's when first changed or first run, its own after (as a band's).
     */
    static keepSettings(map, settings) {
        if (!map?.file) return;
        const { seed, nameBase, world, output } = panelSettings(settings);
        map.file = { ...map.file, runSettings: structuredClone({ seed, nameBase, world, output }) };
        map.changed = true;
    }

    /** Its homelands, by culture id: points in map pixels (see CultureMarkers). */
    static homelands(map) {
        return map?.file?.homelands ?? {};
    }

    /** Whether it can be run now: its terrain made and its mesh's per-cell summaries read (see MapStudio.aerialReady). */
    static ready(app, map = app?.aerial?.made) {
        return !!map && this.onMap(app, map, () => Generation.ready(app));
    }

    /**
     * Its cultures as its run reads them: each living in the sky, read as a people of the surface
     * there (its Lives the Surface tick alone), with the Aerial map's homelands for it.
     */
    static runCultures(app, map) {
        const homelands = this.homelands(map);
        return this.cultures(app).map((culture) => {
            const { dwelling: _dwelling, ...rest } = structuredClone(culture);
            return { ...rest, lives: ["surface"], homelands: structuredClone(homelands[culture.id] ?? []) };
        });
    }

    /**
     * Its run's payload (the Surface map's, on its document), with `sky`: who lives in the sky and
     * who only there, for the ages (SkyRun.skyAges). Read with its document in the studio's hands.
     */
    static payload(app, map, settings) {
        const all = this.cultures(app);
        const SKY = FILRODENSWMB.GENERATOR.SKY;
        const own = { ...settings, underground: { settlements: false, mines: false } };
        return this.onMap(app, map, () => {
            const payload = Generation.payload(app, own, { revision: SKY.SURFACE_RULES[SKY.REVISION], userRegions: RunSources.userRegions(app), cultures: this.runCultures(app, map) });
            payload.sky = {
                livesInSky: all.map((culture) => culture.id),
                onlyInSky: all.filter((culture) => livesOf(culture).every((type) => type === "aerial")).map((culture) => culture.id),
            };
            return payload;
        });
    }

    /**
     * Runs Peoples and realms on the Aerial map, as Generation.run does on the Surface map: under
     * the processing overlay with its progress and Cancel, then written onto its document as one
     * undo step of its own. Its terrain must be made (it is, once it has been in view this session).
     * @param {object} app
     * @param {object} map - The AerialMap.
     * @param {{confirmed?: boolean}} [options] - Asked already (Update all).
     * @returns {Promise<boolean>} Whether content was added.
     */
    static async run(app, map, { confirmed = false } = {}) {
        if (app.viewOnly || !map || map.file?.carried) return false;
        if (!this.cultures(app).length) {
            platform.notify.warn(platform.i18n.localize("FILRODENSWMB.UI.AerialNoCultures"));
            return false;
        }
        if (!((await app.aerialReady?.(map)) ?? this.ready(app, map))) {
            platform.notify.warn(platform.i18n.localize("FILRODENSWMB.UI.MapNotReady"));
            return false;
        }
        const settings = this.settings(app, map);
        settings.output.defaultStyles ??= Generation.stylesLookOlder(app);
        if (!confirmed && !(await this.onMap(app, map, () => Generation.confirmAgain(app)))) return false;
        try {
            const result = await app.runCancellable(Generation.stageText(FILRODENSWMB.GENERATOR.STAGES[0].id, 0), (signal, overlay) => this.#work(app, map, settings, signal, overlay));
            return !!result;
        } catch (error) {
            console.error("FWMB | The Aerial map's run failed:", error);
            platform.notify.error(platform.i18n.localize("FILRODENSWMB.UI.GenerateFailed"));
            return false;
        }
    }

    /** The run under the overlay: its payload here, the run in the worker, then written onto its document. */
    static async #work(app, map, settings, signal, overlay) {
        const progress = new RunProgress(overlay, (stage, pct, age, ages) => Generation.stageText(stage, pct, age, ages));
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
        const timer = new RenderTimer();
        timer.begin(`Peoples and realms on ${map.names.full}`);
        try {
            let mark = performance.now();
            // A fresh payload each time it is asked for: its buffers are moved to the worker
            const result = await generateInBackground(() => this.payload(app, map, settings), { signal, stopSignal: stop.signal, onProgress }).catch((error) => {
                if (error?.name === "AbortError") return null;
                throw error;
            });
            if (!result) return null;
            mark = timer.lap("The run (in the worker)", mark);
            progress.update("materialise", 100);
            this.apply(app, map, result, settings);
            timer.lap("Writing onto the map", mark);
            return result;
        } finally {
            const summary = timer.end();
            if (summary) console.log(summary);
            progress.stop();
        }
    }

    /**
     * Finds (or adds from their seeds) the route style of a transport and class on the Aerial map:
     * its air lanes' (GENERATOR.SKY.ROUTE_STYLES), else the Surface map's.
     */
    static routeStyleFinder(app) {
        const surface = Generation.routeStyleFinder(app);
        return (transport, routeClass) => {
            const id = FILRODENSWMB.GENERATOR.SKY.ROUTE_STYLES[transport]?.[routeClass];
            if (!id) return surface(transport, routeClass);
            const seed = FILRODENSWMB.ROUTES.SKY_STYLES.find((candidate) => candidate.id === id);
            return seed ? StyleSeeds.ensure(app, { set: "customRouteStyles", seeds: [seed] }).styles.get(id) : surface(transport, routeClass);
        };
    }

    /**
     * Writes its run onto its document (Generation.apply with its air lanes, fingerprint and
     * revision), as one undo step of the Aerial map.
     * @param {object} app
     * @param {object} map
     * @param {object} result - SkyRun's result.
     * @param {object} settings - The settings it ran with.
     */
    static apply(app, map, result, settings) {
        const inView = app.document === map.document;
        this.onMap(app, map, () =>
            Generation.apply(app, result, settings.output, {
                layer: {
                    inputs: AERIAL_INPUTS,
                    quiet: !inView,
                    routeStyleFor: this.routeStyleFinder(app),
                    written: (modelRun) => {
                        modelRun.aerialRevision = FILRODENSWMB.GENERATOR.SKY.REVISION;
                        modelRun.sky = report(result, map, modelRun.run);
                        // Its own flag (its terrain's changes set it; see MapStudio#markGeneratorStale)
                        app.uiState.generatorStale = false;
                    },
                },
            }),
        );
        // The settings it ran with are its own from now on, the Surface map's changes no longer followed
        this.keepSettings(map, settings);
        map.changed = true;
        map.stamp++;
        if (!inView) {
            app.view?.render(["context"]);
            app.markDirty?.();
        }
    }
}

/**
 * Its report as its run keeps it (modelRun.sky): the world's events kept and dropped, its islands,
 * those settled (a settlement of the run standing on them), and its air lanes.
 */
function report(result, map, runId) {
    const pins = map.document.mapPins ?? [];
    const summary = map.summary ?? { islands: 0, satellites: 0, drawn: 0 };
    const settled = new Set();
    for (const pin of pins) {
        if (pin.generated?.run !== runId || (pin.generated.kind ?? "town") !== "town") continue;
        const island = map.islandAt(pin.x, pin.y);
        if (island) settled.add(island.id);
    }
    const lanes = (map.document.mapRoutes ?? []).filter((route) => isRunRoute(route) && route.transport === "sea" && route.generated?.run === runId).length;
    const events = result.sky?.events ?? { kept: [], dropped: [] };
    return {
        events: { kept: events.kept?.length ?? 0, dropped: (events.dropped ?? []).map(({ age, kind, why }) => ({ age, kind, why })) },
        islands: summary.islands + summary.satellites + summary.drawn,
        settled: settled.size,
        lanes,
    };
}
