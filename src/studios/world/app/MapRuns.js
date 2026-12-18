import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { culturesBelow, panelSettings, resolveUnderground } from "../generator/GeneratorSettings.js";
import { AerialFile } from "../layers/AerialFile.js";
import { UndergroundFile } from "../layers/UndergroundFile.js";
import { AerialGeneration } from "./AerialGeneration.js";
import { BandGeneration } from "./BandGeneration.js";
import { Generation } from "./Generation.js";
import { AERIAL_INPUTS, RunInputs, SURFACE_INPUTS, UNDERGROUND_INPUTS } from "./RunInputs.js";
import { RUN_REVISIONS, RunRevisions } from "./RunRevisions.js";
import { RunSources } from "./RunSources.js";
import { SettlementMaps } from "./SettlementMaps.js";

/**
 * The order the world's maps are brought up to date (board S2): the Geology map first (its rock is
 * made from the Surface map's terrain, not its run, and a run reads the deposits in it), then the
 * surface, which everything else reads, then what lies under it and over it, then the settlement
 * maps, which read the maps they sit on. The Aerial map's run (Layers 4b) takes its place there.
 */
export const MAP_ORDER = Object.freeze(["geology", "surface", "underground", "aerial", "settlement"]);

/**
 * **A run per map type** (FA3, FA1's 8.1 to 8.3 and 8.5; FA4a): what bringing each kind of the
 * world's maps up to date takes, and what its notices say and offer, registered once, so Update
 * all, the notice block (MapNotices) wherever it shows, Generate and its guard read the map type's
 * run rather than tell map types apart by name (rules.md, comparable layers; decision 64). The
 * World studio's definition registers them (`runs`; StudioRegistry checks their shape). B3 adds the
 * Underground map's run here: a second step (`steps`), its inputs, its revision and what it reads.
 *
 * Each run:
 * - `maps(app, {compute})`: the world's maps of its kind, each `{id, type, name, short, state, also,
 *   offers}`, the state one of `noRun` (could be done), `current`, `stale` (needs doing, run by Update
 *   all), `older` (made by older rules: counted, but run only when ticked; Ken, FA3 §8),
 *   `regionalStale` (a held regional world whose parent has changed: Cut again…), `leftOut` (FA2: its
 *   file can't be read here) or `pinGone` (a settlement map with nothing to be made from). The last
 *   three are never run: they wait for the user's choice. A map can be several things at once (Ken,
 *   FA3 testing): its `state` is the most pressing, which says where its row goes, and `also` lists the
 *   other needs-doing states it is in besides, and `offers` what could be done besides (`terrain`: the
 *   Surface map's older terrain rules; `pins`: settlement pins with no settlement map; `cultures`:
 *   cultures living below that no run places), each its own item in Could be done;
 * - `steps(map)`: what bringing it up to date takes, in order (one step for every map type today);
 * - `run(app, maps, {ran})`: brings the chosen maps of its kind up to date without asking again
 *   (Update all's dialogue has asked); resolves with `{ran, stop}` (stop: end Update all here);
 * - `reason(map, state, app)`: the notice block's line for one of its states or offers (NU's words),
 *   localised; `tooltip(map, state, app)` optionally its chip's tooltip where it says more;
 * - `act(map, app, key, at)`: the one act that fixes its needs-doing states (`key` "needs"), or the
 *   act of an offer (`key` the offer, or `noRun`): `{label, icon, action, data, off, busy, go, danger}`.
 *   `at` is where it shows (`overview`, `panel`, `inspector`, `settlement`): an act whose settings
 *   must be seen first is a Go (`go`); an act that discards work is `danger` (Ken, FA4a §10, 9);
 * - `shows(key, map)`: where a state or offer shows at a panel's head: `"every"` tool of its map, a list
 *   of tool ids, or `"overview"` (the overview, its inspector card and Worlds only);
 * - `effect(map, app)`: what acting does, Update all's line for its row;
 * - `reads(app)`: the maps its run reads, as the guard asks about them (GenerateGuard); a read
 *   with `refreshFirst` is brought up to date first without asking (decision 58);
 * - `inputs` (RunInputs) and `revision` (RunRevisions), where the run keeps them.
 *
 * Every function reads only what it is given (an app may be a test's plain object).
 */

/** The Surface map's run and pins, read from its document while another map's is in view (Sub B2b1). */
const onSurface = (app, read) => (typeof app.onSurface === "function" ? app.onSurface(read) : read());

/** What of the map's own a run read has changed since (RunInputs.changed), named in its reason. */
const CHANGED_KINDS = Object.freeze({
    routes: "FILRODENSWMB.UI.GenerateChangedRoutes",
    seats: "FILRODENSWMB.UI.GenerateChangedSeats",
    regions: "FILRODENSWMB.UI.GenerateChangedRegions",
    cultures: "FILRODENSWMB.UI.GenerateChangedCultures",
    rivers: "FILRODENSWMB.UI.GenerateChangedRivers",
    features: "FILRODENSWMB.UI.GenerateChangedFeatures",
    influences: "FILRODENSWMB.UI.GenerateChangedInfluences",
    geology: "FILRODENSWMB.UI.GenerateChangedGeology",
    // An Underground map's run's own (B3b; see UNDERGROUND_INPUTS)
    tunnels: "FILRODENSWMB.UI.GenerateChangedTunnels",
    caverns: "FILRODENSWMB.UI.GenerateChangedCaverns",
    homelands: "FILRODENSWMB.UI.GenerateChangedHomelands",
    belowCultures: "FILRODENSWMB.UI.GenerateChangedBelowCultures",
    // The Aerial map's run's own (Layers 4b; see AERIAL_INPUTS)
    skyCultures: "FILRODENSWMB.UI.GenerateChangedSkyCultures",
    islands: "FILRODENSWMB.UI.GenerateChangedIslands",
    climate: "FILRODENSWMB.UI.GenerateChangedClimate",
    settings: "FILRODENSWMB.UI.GenerateChangedSettings",
    surfaceRun: "FILRODENSWMB.UI.GenerateChangedSurfaceRun",
    above: "FILRODENSWMB.UI.GenerateChangedAbove",
});

/**
 * Whether a band's caverns are out of date (refreshed from the surface first): its entry says so,
 * or, where it does not (a saved world's card), an Out of date band with no run.
 */
const cavernsOut = (map) => map?.state === "stale" && (map.caverns ?? !map.run);

/** An Underground map's changed kinds as its reason names them: its routes are its tunnels, its cultures those living below. */
const BAND_KIND_NAMES = Object.freeze({ routes: "tunnels", cultures: "belowCultures" });

/** A list in the reader's language ("a, b and c"). */
const listOf = (items) => {
    try {
        return new Intl.ListFormat(platform.i18n.lang, { type: "conjunction" }).format(items);
    } catch {
        return items.join(", ");
    }
};

/** An act's `data` as the partial writes it: data-* attributes, by their names. */
const dataOf = (data) =>
    Object.entries(data)
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([name, value]) => ({ name: name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), value: String(value) }));

/** An act: its words, icon and action, with its data attributes. */
const act = (label, icon, action, data = {}, extra = {}) => ({ label: platform.i18n.localize(label), icon, action, data: dataOf(data), off: null, busy: false, go: false, danger: false, ...extra });

/** A Go to a tool of a map (goToMapTool): its settings must be seen first (decision 69). */
const goTo = (tool, label, { section = null, map = "surface" } = {}) => ({
    label: platform.i18n.format("FILRODENSWMB.UI.GoToPlace", { place: platform.i18n.localize(label) }),
    icon: null,
    action: "goToMapTool",
    data: dataOf({ tool, section, map }),
    off: null,
    busy: false,
    go: true,
    danger: false,
});

/** Why an act is off in a world open view only (WL), or null. */
const viewOnlyOff = (app) => (app.viewOnly ? app.viewOnlyHint() : null);

/** A left-out map's reason (FA2): why it can't be opened, and what can be done. */
const leftOutReason = (leftOut) => {
    const { i18n } = platform;
    // A saved world's card (Worlds) knows only that it can't be opened: its chip says it
    if (!leftOut) return null;
    return leftOut.reason === "newer"
        ? `${i18n.format("FILRODENSWMB.UI.LeftOutNewerLine", { version: leftOut.version ?? "?" })} ${i18n.localize("FILRODENSWMB.UI.LeftOutNewerUpdate")}`
        : `${i18n.localize("FILRODENSWMB.UI.LeftOutUnreadableLine")} ${i18n.localize("FILRODENSWMB.UI.LeftOutUnreadableBackup")}`;
};

/** Make it again…: a left-out map made anew, losing its own edits (asked first; discards work). */
const makeAgain = (app, action, mapId = null) => act("FILRODENSWMB.UI.MakeItAgain", "sync", action, { mapId }, { off: viewOnlyOff(app), danger: true });

/** The Geology map: refreshed from the surface (GeologyMap; decision 58). */
export const GEOLOGY_RUN = Object.freeze({
    maps(app) {
        const geology = app.geology;
        const name = platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull");
        const id = WorldRecord.openId("geology", geology?.mapId ?? null);
        // Left out (FA2): listed apart, never refreshed over until the user chooses
        if (geology?.leftOut) return [{ id, type: "geology", name, short: name, state: "leftOut", leftOut: geology.leftOut, also: [], offers: [] }];
        if (!geology?.exists) return [];
        const older = !!(geology.older && geology.refreshable);
        const state = geology.stale ? "stale" : older ? "older" : "current";
        return [{ id, type: "geology", name, short: name, state, also: state === "stale" && older ? ["older"] : [], offers: [] }];
    },
    steps: () => ["refresh"],
    async run(app) {
        // Refreshed without asking again: Update all's dialogue named it
        return { ran: !!(await app.refreshLayerNow?.("geology")), stop: false };
    },
    reason(map, state) {
        const { i18n } = platform;
        if (state === "leftOut") return leftOutReason(map.leftOut);
        if (state === "older") return i18n.localize("FILRODENSWMB.UI.NoticeOlderGeology");
        return i18n.localize("FILRODENSWMB.UI.NoticeGeologyStale");
    },
    // Refresh from surface… fixes Out of date and older rules both (FA3); Make it again… a map that can't be opened
    act(map, app) {
        if (map.state === "leftOut") return makeAgain(app, "remakeGeology");
        return act("FILRODENSWMB.UI.RefreshFromSurface", "sync", "refreshFromSurface", { mapType: "geology" }, { off: viewOnlyOff(app), busy: !!app.geology?.busy });
    },
    shows: () => "every",
    effect(map) {
        const { i18n } = platform;
        if (map.state === "leftOut") return i18n.localize("FILRODENSWMB.UI.UpdateAllRemakeElsewhere");
        return i18n.localize(map.state === "older" || map.also?.includes("older") ? "FILRODENSWMB.UI.UpdateAllRefreshedOlder" : "FILRODENSWMB.UI.UpdateAllRefreshed");
    },
    reads: () => [],
    revision: RUN_REVISIONS.geology,
});

/**
 * Whether the open world's Surface map reads its parent's run (a held regional world, or a regional
 * map held by its parent): its runs are the parent's, so it is never Out of date by its own run, has
 * no first run to offer, and its one state is its parent's having changed since it was cut.
 */
const heldSurface = (app) => !!app.world?.held || Generation.heldByParent(app);

/** The Surface map: Peoples and realms' run (Generation). */
export const SURFACE_RUN = Object.freeze({
    maps(app) {
        const name = platform.i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull");
        const id = WorldRecord.openId("surface", app.currentSaveId ?? null);
        if (heldSurface(app)) {
            const stale = app.world?.held ? (app.regionalStale?.() ?? null) : null;
            return [{ id, type: "surface", name, short: name, state: stale?.lines?.length ? "regionalStale" : "current", regional: stale, also: [], offers: [] }];
        }
        const { state, also, pins, cultures } = onSurface(app, () => {
            const pins = SettlementMaps.pinsWithoutMap(app);
            const cultures = SURFACE_RUN.culturesBelow(app);
            if (!app.modelRun) return { state: "noRun", also: [], pins, cultures };
            const older = RunRevisions.isOlder("surface", app, app.uiState);
            if (RunInputs.stale(app)) return { state: "stale", also: older ? ["older"] : [], pins, cultures };
            return { state: older ? "older" : "current", also: [], pins, cultures };
        });
        // What could be done besides, each its own item: its older terrain rules, pins without a
        // settlement map, and cultures living below that no run places (never counted)
        const offers = [app.terrainOffer?.() ? "terrain" : null, pins ? "pins" : null, cultures ? "cultures" : null].filter(Boolean);
        return [{ id, type: "surface", name, short: name, state, also, offers, pins, cultures }];
    },
    steps: () => ["run"],
    async run(app) {
        // Run on the Surface map's document: another map's may be in view (Sub B2b1)
        if (app.surfaceDocument && app.document !== app.surfaceDocument) await app.showMap?.();
        const done = await Generation.run(app, { confirmed: true });
        return { ran: !!done, stop: !done };
    },
    /**
     * How many cultures live below while Underground settlements is off on the Surface map, so its
     * runs place none of their settlements (board M1b): could be done, never counted.
     */
    culturesBelow(app) {
        if (app.surfaceMade === false) return 0;
        const cultures = app.uiState?.cultures ?? [];
        const count = culturesBelow(cultures).length;
        if (!count || resolveUnderground(app.uiState?.generatorSettings?.underground, cultures).settlements) return 0;
        return count;
    },
    reason(map, state, app) {
        const { i18n } = platform;
        switch (state) {
            case "stale": {
                // A saved world's card (Worlds) knows only that it was Out of date at its save
                if (map.saved) return i18n.localize("FILRODENSWMB.UI.NoticeSurfaceStaleAny");
                const kinds = onSurface(app, () => RunInputs.changed(app)).filter((kind) => CHANGED_KINDS[kind]);
                return kinds.length ? i18n.format("FILRODENSWMB.UI.NoticeSurfaceStale", { changes: listOf(kinds.map((kind) => i18n.localize(CHANGED_KINDS[kind]))) }) : i18n.localize("FILRODENSWMB.UI.NoticeSurfaceStaleAny");
            }
            case "older":
                return i18n.localize("FILRODENSWMB.UI.NoticeOlderSurface");
            case "regionalStale":
                return i18n.format("FILRODENSWMB.UI.NoticeRegionalStale", { parent: map.regional?.parent ?? i18n.localize("FILRODENSWMB.UI.UnnamedWorld"), lines: (map.regional?.lines ?? []).join(" ") });
            case "noRun":
                return i18n.localize("FILRODENSWMB.UI.NoticeNoRun");
            case "terrain":
                return i18n.localize("FILRODENSWMB.UI.NoticeOlderTerrain");
            case "pins":
                return map.pins === 1 ? i18n.localize("FILRODENSWMB.UI.NoticePinsOne") : i18n.format("FILRODENSWMB.UI.NoticePins", { count: Measure.count(map.pins) });
            case "cultures":
                return map.cultures === 1 ? i18n.localize("FILRODENSWMB.UI.NoticeCulturesBelowOne") : i18n.format("FILRODENSWMB.UI.NoticeCulturesBelow", { count: Measure.count(map.cultures) });
            default:
                return null;
        }
    },
    // What the run reads, and what today's rules bring, said where there is room: the chip's tooltip
    tooltip(_map, state) {
        if (state === "stale") return platform.i18n.localize("FILRODENSWMB.UI.NoticeSurfaceStaleHint");
        if (state === "older") return platform.i18n.localize("FILRODENSWMB.UI.NoticeOlderSurfaceHint");
        return null;
    },
    /**
     * Its acts: a Go to Peoples and realms for its run (its settings live there, decision 69), Cut
     * again… for a held regional world (discards work: its own edits), Upgrade terrain… for its
     * older terrain, and a Go to the run's settings for the pins and cultures below.
     */
    act(map, app, key) {
        switch (key) {
            case "needs":
                if (map.state === "regionalStale") return act("FILRODENSWMB.UI.WorldCutAgain", "crop", "cutAgain", { worldId: app.world?.id }, { off: map.regional?.off ?? null, danger: true });
                return goTo("generate", "FILRODENSWMB.UI.ToolGenerate");
            case "noRun":
            case "pins":
                return goTo("generate", "FILRODENSWMB.UI.ToolGenerate");
            case "cultures":
                return goTo("generate", "FILRODENSWMB.UI.ToolGenerate", { section: "generateUnderground" });
            case "terrain":
                // It changes the land (its dialogue says how): the destructive style, as Map setup's button had
                return act("FILRODENSWMB.UI.UpgradeTerrain", "sync", "upgradeTerrain", {}, { off: viewOnlyOff(app), danger: true });
            default:
                return null;
        }
    },
    // Out of date and Older rules at the head of the Run section and the tools that read the run;
    // a held world's Out of date at every tool; the terrain offer at Map setup's head; Cultures' page
    shows(key, map) {
        if (key === "needs") return map?.state === "regionalStale" ? "every" : ["generate", "influences", "inspect", "history", "travel"];
        if (key === "terrain") return ["scene"];
        if (key === "cultures") return ["worldCultures"];
        return "overview";
    },
    effect(map) {
        const { i18n } = platform;
        if (map.state === "noRun") return i18n.localize("FILRODENSWMB.UI.UpdateAllFirstRun");
        return i18n.localize(map.state === "older" || map.also?.includes("older") ? "FILRODENSWMB.UI.UpdateAllGeneratedOlder" : "FILRODENSWMB.UI.UpdateAllGenerated");
    },
    /**
     * Its world's Geology map, while the run would read it (RunSources.geologyReads: Mines on, or
     * Underground settlements with a culture living below), out of date or not. Refreshed first
     * when out of date, never asked about (decision 58); the Run section shows its item.
     */
    reads(app) {
        const geology = app.geology;
        if (!geology?.exists) return [];
        const reads = RunSources.geologyReads(app, panelSettings(app.uiState?.generatorSettings));
        if (!reads.rock && !reads.deposits) return [];
        return [
            {
                id: WorldRecord.openId("geology", geology.mapId ?? null),
                type: "geology",
                name: platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"),
                state: geology.stale ? "stale" : "current",
                refreshFirst: true,
            },
        ];
    },
    ready: (app) => Generation.ready(app),
    inputs: SURFACE_INPUTS,
    revision: RUN_REVISIONS.surface,
});

/**
 * An Underground map: its caverns refreshed from the surface (UndergroundStudio), and its run
 * (B3b; BandGeneration), top band first. Out of date when its caverns are (the Surface map's terrain
 * changed) or what its run read has changed (UNDERGROUND_INPUTS); Update all refreshes its caverns
 * first, then runs it again where it has a run (or one was asked for). A band with no run, in a world
 * with peoples living below, could be done; a held regional world's band shows its parent's.
 */
export const UNDERGROUND_RUN = Object.freeze({
    maps(app) {
        const underground = app.underground;
        const below = BandGeneration.cultures(app).length > 0;
        const made = (underground?.made ?? []).map((map) => {
            const base = { id: map.id, type: "underground", name: map.names.full, short: map.names.full, also: [], offers: [] };
            const run = map.document?.modelRun ?? null;
            // A held regional world's band shows its parent's run, never run here (b3-plan.md §1, Out)
            if (map.carried) return { ...base, state: "current", caverns: false, run: !!run };
            const caverns = !!map.stale;
            if (!run) return { ...base, state: caverns ? "stale" : below && !map.carried ? "noRun" : "current", caverns, run: false };
            const older = RunRevisions.isOlder("underground", app, run);
            const changed = BandGeneration.onBand(app, map, () => RunInputs.changed(app, UNDERGROUND_INPUTS));
            if (caverns || changed.length) return { ...base, state: "stale", also: older ? ["older"] : [], caverns, run: true, changed };
            return { ...base, state: older ? "older" : "current", caverns: false, run: true, changed: [] };
        });
        const format = (key, values) => platform.i18n.format(key, values);
        const leftOut = (underground?.leftOut ?? []).map((held) => {
            const name = UndergroundFile.names(held, format).full;
            return { id: held.mapId, type: "underground", name, short: name, state: "leftOut", leftOut: held, also: [], offers: [] };
        });
        return [...made, ...leftOut];
    },
    steps: (map) => [cavernsOut(map) ? "refresh" : null, map?.run || map?.state === "noRun" ? "run" : null].filter(Boolean),
    /**
     * Each chosen band, top first: its caverns refreshed from the surface where they are out of
     * date, then its run where it has one or one was asked for (a band with no run ticked), unless
     * it is only refreshed (a guard's chain before its own run; `refreshOnly`). A run cancelled stops.
     */
    async run(app, maps) {
        let ran = false;
        const bands = app.underground?.ordered ?? [];
        const ordered = [...maps].sort((a, b) => bands.findIndex((map) => map.id === a.id) - bands.findIndex((map) => map.id === b.id));
        for (const chosen of ordered) {
            const band = app.underground?.find(chosen.id);
            if (!band) continue;
            if (band.stale) {
                if (!(await app.refreshLayerNow?.("underground", chosen.id))) continue;
                ran = true;
                // Its refresh line (Sub B2b2): what of the reader's it kept, where there was any
                const report = band.report;
                if (report && (report.caverns.kept || report.tunnels.kept)) {
                    platform.notify.info(platform.i18n.format("FILRODENSWMB.UI.UpdateAllUndergroundKept", { name: chosen.name, caverns: Measure.counted("FILRODENSWMB.UI.UndergroundEditsCaverns", report.caverns.kept), tunnels: Measure.counted("FILRODENSWMB.UI.UndergroundEditsTunnels", report.tunnels.kept) }));
                }
            }
            const wanted = !chosen.refreshOnly && (!!band.document?.modelRun || chosen.state === "noRun");
            if (!wanted || !BandGeneration.cultures(app).length) continue;
            const done = await BandGeneration.run(app, band, { confirmed: true });
            if (!done) return { ran, stop: true };
            ran = true;
        }
        return { ran, stop: false };
    },
    reason(map, state) {
        const { i18n } = platform;
        if (state === "leftOut") return leftOutReason(map.leftOut);
        if (state === "noRun") return i18n.localize("FILRODENSWMB.UI.NoticeBandNoRun");
        if (state === "older") return i18n.localize("FILRODENSWMB.UI.NoticeOlderBand");
        const lines = [];
        if (cavernsOut(map)) lines.push(i18n.localize("FILRODENSWMB.UI.NoticeUndergroundStale"));
        else if (map.run) {
            const kinds = (map.changed ?? []).map((kind) => BAND_KIND_NAMES[kind] ?? kind).filter((kind) => CHANGED_KINDS[kind]);
            lines.push(kinds.length ? i18n.format("FILRODENSWMB.UI.NoticeSurfaceStale", { changes: listOf(kinds.map((kind) => i18n.localize(CHANGED_KINDS[kind]))) }) : i18n.localize("FILRODENSWMB.UI.NoticeSurfaceStaleAny"));
        }
        // A saved world's card (Worlds) knows only its state
        return lines.length ? lines.join(" ") : i18n.localize("FILRODENSWMB.UI.NoticeUndergroundStale");
    },
    tooltip(_map, state) {
        if (state === "older") return platform.i18n.localize("FILRODENSWMB.UI.NoticeOlderBandHint");
        return null;
    },
    /** Refresh from surface… while its caverns are out of date; else a Go to its Peoples and realms. */
    act(map, app, key) {
        if (map.state === "leftOut") return makeAgain(app, "remakeUnderground", map.id);
        if (key === "needs" && cavernsOut(map)) return act("FILRODENSWMB.UI.RefreshFromSurface", "sync", "refreshFromSurface", { mapType: "underground", mapId: map.id }, { off: viewOnlyOff(app), busy: !!app.underground?.find?.(map.id)?.busy });
        return goTo("generate", "FILRODENSWMB.UI.ToolGenerate", { map: map.id });
    },
    // Out of date caverns at every tool's head (as before B3b); its run's states where its run is read
    shows(key, map) {
        if (key === "needs") return cavernsOut(map) ? "every" : ["generate", "inspect"];
        return "overview";
    },
    effect(map) {
        const { i18n } = platform;
        if (map.state === "leftOut") return i18n.localize("FILRODENSWMB.UI.UpdateAllRemakeElsewhere");
        if (map.state === "noRun") return i18n.localize("FILRODENSWMB.UI.UpdateAllFirstRun");
        if (cavernsOut(map)) return i18n.localize(map.run ? "FILRODENSWMB.UI.UpdateAllCavernsThenRun" : "FILRODENSWMB.UI.UpdateAllCaverns");
        return i18n.localize(map.state === "older" || map.also?.includes("older") ? "FILRODENSWMB.UI.UpdateAllGeneratedOlder" : "FILRODENSWMB.UI.UpdateAllGenerated");
    },
    /**
     * What a band's run reads (its guard; FA3, 8.2): the Geology map when it reads its deposits
     * (refreshed first), the Surface map's run, the bands above it, and its own caverns (refreshed
     * first, never asked about, as the Geology map is).
     * @param {object} app
     * @param {object} [band] - The band about to run (the one in view when left out).
     */
    reads(app, band = app.undergroundShown) {
        if (!band) return [];
        const reads = [];
        const geology = app.geology;
        if (geology?.exists && BandGeneration.readsDeposits(app, BandGeneration.settings(app, band))) {
            reads.push({ id: WorldRecord.openId("geology", geology.mapId ?? null), type: "geology", name: platform.i18n.localize("FILRODENSWMB.UI.LayerGeologyFull"), state: geology.stale ? "stale" : "current", refreshFirst: true });
        }
        const surface = SURFACE_RUN.maps(app)[0];
        if (surface && surface.state !== "regionalStale") reads.push(surface);
        for (const map of UNDERGROUND_RUN.maps(app)) {
            if (map.state === "leftOut") continue;
            if (map.id === band.id) {
                if (map.caverns) reads.push({ ...map, state: "stale", refreshOnly: true, refreshFirst: true });
                break;
            }
            reads.push(map.state === "noRun" ? { ...map, state: "current" } : map);
        }
        return reads;
    },
    ready: (app, band = app.undergroundShown) => BandGeneration.ready(band),
    inputs: UNDERGROUND_INPUTS,
    revision: RUN_REVISIONS.underground,
});

/**
 * The Aerial map (Layers 4b): the surface's climate refreshed (Refresh from surface…, AerialStudio),
 * and its run (AerialGeneration). Out of date when its climate is (the surface's digest changed) or
 * what its run read has changed (AERIAL_INPUTS); Update all refreshes it first, then runs it again
 * where it has a run (or one was asked for). With no run in a world with peoples living in the sky
 * it could be done; with none in the sky it is quiet. A held regional world's shows its parent's.
 */
export const AERIAL_RUN = Object.freeze({
    maps(app) {
        const aerial = app.aerial;
        const format = (key, values) => platform.i18n.format(key, values);
        if (aerial?.leftOut) {
            const name = AerialFile.names(aerial.leftOut, format).full;
            return [{ id: aerial.leftOut.mapId, type: "aerial", name, short: name, state: "leftOut", leftOut: aerial.leftOut, also: [], offers: [] }];
        }
        const map = aerial?.made;
        if (!map) return [];
        const base = { id: map.id, type: "aerial", name: map.names.full, short: map.names.full, also: [], offers: [] };
        const run = map.document?.modelRun ?? null;
        if (map.file?.carried) return [{ ...base, state: "current", climate: false, run: !!run }];
        const climate = !!map.stale;
        const sky = AerialGeneration.cultures(app).length > 0;
        if (!run) return [{ ...base, state: climate ? "stale" : sky ? "noRun" : "current", climate, run: false }];
        const older = RunRevisions.isOlder("aerial", app, run);
        const { changed, flagged } = AerialGeneration.onMap(app, map, () => ({ changed: RunInputs.changed(app, AERIAL_INPUTS), flagged: app.uiState?.generatorStale === true }));
        if (climate || changed.length || flagged) return [{ ...base, state: "stale", also: older ? ["older"] : [], climate, run: true, changed }];
        return [{ ...base, state: older ? "older" : "current", climate: false, run: true, changed: [] }];
    },
    steps: (map) => [map?.climate ? "refresh" : null, map?.run || map?.state === "noRun" ? "run" : null].filter(Boolean),
    /**
     * Its climate refreshed from the surface where out of date, then its run where it has one or one
     * was asked for: shown first (its terrain is made only while in view), then the map left in view
     * shown again. A run cancelled stops Update all.
     */
    async run(app, maps) {
        let ran = false;
        const chosen = maps[0];
        const map = chosen ? app.aerial?.find(chosen.id) : null;
        if (!map) return { ran, stop: false };
        if (map.stale) {
            if (!(await app.refreshLayerNow?.("aerial", chosen.id))) return { ran, stop: false };
            ran = true;
        }
        const wanted = !chosen.refreshOnly && (!!map.document?.modelRun || chosen.state === "noRun");
        if (!wanted || !AerialGeneration.cultures(app).length) return { ran, stop: false };
        const away = app.document !== map.document ? app.document : null;
        if (away && typeof app.showLayer === "function") await app.showLayer(map.id);
        const done = await AerialGeneration.run(app, map, { confirmed: true });
        if (away && app.document !== away) {
            if (away === app.surfaceDocument) await app.showMap?.();
            else {
                const back = app.worldMaps?.().find((entry) => entry.document === away);
                if (back) await app.showLayer(back.id);
            }
        }
        if (!done) return { ran, stop: true };
        return { ran: true, stop: false };
    },
    reason(map, state) {
        const { i18n } = platform;
        if (state === "leftOut") return leftOutReason(map.leftOut);
        if (state === "noRun") return i18n.localize("FILRODENSWMB.UI.NoticeAerialNoRun");
        if (state === "older") return i18n.localize("FILRODENSWMB.UI.NoticeOlderAerial");
        const lines = [];
        if (map.climate) lines.push(i18n.localize("FILRODENSWMB.UI.NoticeAerialStale"));
        if (map.run) {
            const kinds = (map.changed ?? []).map((kind) => AERIAL_KIND_NAMES[kind] ?? kind).filter((kind) => CHANGED_KINDS[kind]);
            if (kinds.length) lines.push(i18n.format("FILRODENSWMB.UI.NoticeSurfaceStale", { changes: listOf(kinds.map((kind) => i18n.localize(CHANGED_KINDS[kind]))) }));
            else if (!map.climate) lines.push(i18n.localize("FILRODENSWMB.UI.NoticeSurfaceStaleAny"));
        }
        // A saved world's card (Worlds) knows only its state
        return lines.length ? lines.join(" ") : i18n.localize("FILRODENSWMB.UI.NoticeAerialStale");
    },
    tooltip(_map, state) {
        if (state === "older") return platform.i18n.localize("FILRODENSWMB.UI.NoticeOlderAerialHint");
        return null;
    },
    /** Make it again… when left out; Refresh from surface… while its climate is out of date; else a Go to its Peoples and realms. */
    act(map, app, key) {
        if (map.state === "leftOut") return makeAgain(app, "remakeAerial", map.id);
        if (key === "needs" && map.climate) return act("FILRODENSWMB.UI.RefreshFromSurface", "sync", "refreshFromSurface", { mapType: "aerial", mapId: map.id }, { off: viewOnlyOff(app), busy: !!app.aerial?.find?.(map.id)?.busy });
        return goTo("generate", "FILRODENSWMB.UI.ToolGenerate", { map: map.id });
    },
    // Its climate out of date at every tool's head; its run's states where its run is read
    shows(key, map) {
        if (key === "needs") return map?.climate ? "every" : ["generate", "inspect", "influences"];
        return "overview";
    },
    effect(map) {
        const { i18n } = platform;
        if (map.state === "leftOut") return i18n.localize("FILRODENSWMB.UI.UpdateAllRemakeElsewhere");
        if (map.state === "noRun") return i18n.localize("FILRODENSWMB.UI.UpdateAllFirstRun");
        if (map.climate) return i18n.localize(map.run ? "FILRODENSWMB.UI.UpdateAllCavernsThenRun" : "FILRODENSWMB.UI.UpdateAllRefreshed");
        return i18n.localize(map.state === "older" || map.also?.includes("older") ? "FILRODENSWMB.UI.UpdateAllGeneratedOlder" : "FILRODENSWMB.UI.UpdateAllGenerated");
    },
    /**
     * What its run reads (its guard): only its own climate, refreshed first when out of date, never
     * asked about (as a band's caverns). It reads no other map's run.
     */
    reads(app) {
        const map = AERIAL_RUN.maps(app)[0];
        if (!map || map.state === "leftOut" || !map.climate) return [];
        return [{ ...map, state: "stale", refreshOnly: true, refreshFirst: true }];
    },
    ready: (app) => AerialGeneration.ready(app),
    inputs: AERIAL_INPUTS,
    revision: RUN_REVISIONS.aerial,
});

/** The Aerial map's changed kinds as its reason names them: its cultures those living in the sky, its features its islands. */
const AERIAL_KIND_NAMES = Object.freeze({ cultures: "skyCultures", features: "islands" });

/** Settlement maps: each made again from its pin as it is now (SettlementMaps, LocalController.regenerate). */
export const SETTLEMENT_RUN = Object.freeze({
    maps(app, { compute = false } = {}) {
        return onSurface(app, () => SettlementMaps.forUpdateAll(app, { compute })).map((map) => ({ ...map, short: map.name, name: platform.i18n.format("FILRODENSWMB.UI.SettlementMapNamed", { name: map.name }), offers: [] }));
    },
    steps: () => ["regenerate"],
    // Run after the maps before it whenever any of them ran, chosen or not: the Surface map's run
    // can leave more settlement maps Out of date than the dialogue listed
    followsRuns: true,
    /**
     * The chosen settlement maps and those Out of date now (the Surface map's run may have changed
     * more of them since the dialogue), each made again from its pin, without being opened.
     */
    async run(app, maps) {
        const made = await SettlementMaps.regenerateStale(app, { also: maps.map((map) => map.id) });
        return { ran: made > 0, stop: false };
    },
    reason(map, state, app) {
        const { i18n } = platform;
        if (state === "pinGone") return i18n.localize("FILRODENSWMB.UI.NoticePinGone");
        if (state === "older") return i18n.localize("FILRODENSWMB.UI.NoticeOlderSettlement");
        const changes = map.saved ? SettlementMaps.describe(map.changed ?? []) : SettlementMaps.changesOf(app, map.id);
        return changes ? i18n.format("FILRODENSWMB.UI.NoticeSettlementStale", { changes }) : null;
    },
    /**
     * Generate again (fixes Out of date and older rules both), or Delete settlement map… once its pin
     * is gone (discards work). On the settlement map itself, its own actions (the Local studio's).
     */
    act(map, app, _key, at) {
        const own = at === "settlement";
        const off = app.viewOnly ? viewOnlyOff(app) : (SettlementMaps.exportWaitOf(app, map.id) ?? null);
        if (map.state === "pinGone") {
            return own ? act("FILRODENSWMB.UI.DeleteSettlementMapEllipsis", "delete", "local", { local: "deleteMap" }, { danger: true }) : act("FILRODENSWMB.UI.DeleteSettlementMapEllipsis", "delete", "deleteSettlementMap", { settlementId: map.id }, { off: viewOnlyOff(app), danger: true });
        }
        return own ? act("FILRODENSWMB.UI.GenerateAgain", "run", "local", { local: "generateAgain" }, { off }) : act("FILRODENSWMB.UI.GenerateAgain", "run", "regenerateSettlementMap", { settlementId: map.id }, { off });
    },
    shows: () => "every",
    effect(map) {
        const { i18n } = platform;
        if (map.state === "pinGone") return i18n.localize("FILRODENSWMB.UI.UpdateAllDeleteElsewhere");
        return i18n.localize(map.state === "older" || map.also?.includes("older") ? "FILRODENSWMB.UI.UpdateAllFromPinOlder" : "FILRODENSWMB.UI.UpdateAllFromPin");
    },
    /** The Surface map's run, which a settlement map is made from (FA3, 8.2: its Generate again asks the guard). */
    reads(app) {
        const run = SURFACE_RUN.maps(app)[0];
        return run.state === "noRun" || run.state === "regionalStale" ? [] : [run];
    },
    revision: RUN_REVISIONS.settlement,
});

/** The runs by map type, in MAP_ORDER. */
export const MAP_RUNS = Object.freeze({ geology: GEOLOGY_RUN, surface: SURFACE_RUN, underground: UNDERGROUND_RUN, aerial: AERIAL_RUN, settlement: SETTLEMENT_RUN });

export const MapRuns = Object.freeze({
    /** A map type's run, or null. */
    of(type) {
        return MAP_RUNS[type] ?? null;
    },

    /** Every registered run with its type, in MAP_ORDER. */
    all() {
        return MAP_ORDER.filter((type) => MAP_RUNS[type]).map((type) => ({ type, run: MAP_RUNS[type] }));
    },
});
