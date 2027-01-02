import { UpdateAll } from "./UpdateAll.js";
import { MapNotices } from "./MapNotices.js";
import { GenerateGuard } from "./GenerateGuard.js";
import { WorldEditors } from "./WorldEditors.js";
import { FILRODENSWMB } from "../../../config.js";
import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { GeneratorRevision } from "../generator/GeneratorRevision.js";
import { AerialGeneration } from "./AerialGeneration.js";
import { BandGeneration } from "./BandGeneration.js";
import { BandReads } from "./BandReads.js";
import { RunRevisions } from "./RunRevisions.js";
import { culturesBelow, dwellingOf, panelSettings, resolveUnderground } from "../generator/GeneratorSettings.js";
import { nameBaseNames } from "../generator/Names.js";
import { AgeEditor } from "./AgeEditor.js";
import { GeneratedDetails } from "./GeneratedDetails.js";
import { platform } from "../../../platform/index.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { mapUnitOf } from "../data/MapScale.js";
import { Generation } from "./Generation.js";
import { Inspector } from "./Inspector.js";
import { LinkSeats } from "./LinkSeats.js";
import { Regeneration, isKept } from "./Regeneration.js";
import { AERIAL_INPUTS, RunInputs, UNDERGROUND_INPUTS } from "./RunInputs.js";
import { WorldLinks } from "./WorldLinks.js";
import { WorldTables } from "./WorldTables.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/** Why a run could not build on a settlement pin as its style asked (see Pipeline.markSeatPlaces), in the order the notices list them. */
const SEAT_REASONS = Object.freeze(["water", "islet", "dry", "notCapital", "noPlace", "noRock"]);
/** Each reason's notice: its heading and its tooltip. */
const SEAT_NOTICE = Object.freeze({
    water: { heading: "FILRODENSWMB.UI.GenerateSeatWaterHeading", hint: "FILRODENSWMB.UI.GenerateSeatWaterHint" },
    islet: { heading: "FILRODENSWMB.UI.GenerateSeatIsletHeading", hint: "FILRODENSWMB.UI.GenerateSeatIsletHint" },
    dry: { heading: "FILRODENSWMB.UI.GenerateSeatDryHeading", hint: "FILRODENSWMB.UI.GenerateSeatDryHint" },
    notCapital: { heading: "FILRODENSWMB.UI.GenerateSeatNotCapitalHeading", hint: "FILRODENSWMB.UI.GenerateSeatNotCapitalHint" },
    noPlace: { heading: "FILRODENSWMB.UI.GenerateSeatNoPlaceHeading", hint: "FILRODENSWMB.UI.GenerateSeatNoPlaceHint" },
    noRock: { heading: "FILRODENSWMB.UI.GenerateSeatNoRockHeading", hint: "FILRODENSWMB.UI.GenerateSeatNoRockHint" },
});

/** The kinds of mine Results counts, in its order, with their row's label (U-surface). */
const MINE_KINDS = Object.freeze({ ore: "FILRODENSWMB.UI.GenerateResultMinesOre", stone: "FILRODENSWMB.UI.GenerateResultMinesStone", salt: "FILRODENSWMB.UI.GenerateResultMinesSalt", gems: "FILRODENSWMB.UI.GenerateResultMinesGems" });

/** The notice for the cultures with nowhere to live, by why (U-surface). */
const UNPLACED_NOTICE = Object.freeze({
    off: { heading: "FILRODENSWMB.UI.GenerateUnplacedHeading", hint: "FILRODENSWMB.UI.GenerateUnplacedOffHint" },
    noRock: { heading: "FILRODENSWMB.UI.GenerateUnplacedHeading", hint: "FILRODENSWMB.UI.GenerateUnplacedNoRockHint" },
});

/**
 * The Generate tool's panel (templates/world/tools-generate.hbs): the settings a run is made with, kept
 * with the map in uiState.generatorSettings (see GeneratorSettings.panelSettings), what a run is
 * expected to take, whether the last run is out of date, notices for maps where the result is
 * thin or inherited, and what the last run made.
 *
 * The panel's fields are named "generator.<path>" ("generator.world.density",
 * "generator.output.places.town"), so one handler writes them all (see handleInput).
 */

/** The prefix of the panel's field names. */
export const FIELD_PREFIX = "generator.";

/** France before the Black Death, people per km² (the density hint's comparison). */
const FRANCE_PER_KM2 = 40;

/** The world sliders, in order: each setting (GENERATOR.WORLD) with its name and hint. */
const WORLD_FIELDS = Object.freeze([
    Object.freeze({ key: "density", label: "FILRODENSWMB.UI.GenerateDensity", hint: "FILRODENSWMB.UI.GenerateDensityHint" }),
    Object.freeze({ key: "urbanisation", label: "FILRODENSWMB.UI.GenerateUrbanization", hint: "FILRODENSWMB.UI.GenerateUrbanizationHint" }),
    Object.freeze({ key: "realmSpacing", label: "FILRODENSWMB.UI.GenerateRealmSpacing", hint: "FILRODENSWMB.UI.GenerateRealmSpacingHint" }),
    Object.freeze({ key: "fragmentation", label: "FILRODENSWMB.UI.GenerateFragmentation", hint: "FILRODENSWMB.UI.GenerateFragmentationHint" }),
]);

/** The Output section's switches: the settlement tiers and the kinds of route, each with its name. */
const PLACE_FIELDS = Object.freeze({ city: "FILRODENSWMB.UI.GeneratePlacesCity", largeTown: "FILRODENSWMB.UI.GeneratePlacesLargeTown", town: "FILRODENSWMB.UI.GeneratePlacesTown", castle: "FILRODENSWMB.UI.GeneratePlacesCastle", underground: "FILRODENSWMB.UI.GeneratePlacesUnderground", ownMines: "FILRODENSWMB.UI.GeneratePlacesOwnMines" });
const ROUTE_FIELDS = Object.freeze({ road: "FILRODENSWMB.UI.GenerateRoutesRoad", river: "FILRODENSWMB.UI.GenerateRoutesRiver", sea: "FILRODENSWMB.UI.GenerateRoutesSea" });
/** The Output switches an Underground map's run reads (B3b): its places by tier, and roads on its floors (no rivers, sea or places below a band). */
const BAND_PLACE_FIELDS = Object.freeze(["city", "largeTown", "town", "castle"]);
const BAND_ROUTE_FIELDS = Object.freeze(["road"]);
/** The Output switches the Aerial map's run reads (Layers 4b): its places by tier (no mines, nothing below), and its roads, river trade and air lanes. */
const AERIAL_PLACE_FIELDS = Object.freeze(["city", "largeTown", "town", "castle"]);
/** The Aerial map's names for its switches where they differ: its sea lanes are air lanes. */
const AERIAL_ROUTE_LABELS = Object.freeze({ sea: "FILRODENSWMB.UI.GenerateRoutesAir" });

const SECONDS_PER_MINUTE = 60;
const SLIDER_STEP = 0.05;


export class GeneratePanel {
    /**
     * The Underground map in view whose Peoples and realms this is (B3b), or null on the Surface map.
     * One panel serves both: its sections are chosen by map type (b3-plan.md §3).
     */
    static band(app) {
        return BandReads.bandIn(app);
    }

    /** The Aerial map in view whose Peoples and realms this is (Layers 4b), or null. */
    static aerial(app) {
        return AerialGeneration.mapIn(app);
    }

    /**
     * The map's Generate settings, valid and complete (written back so the panel and a run agree):
     * the Surface map's in the UI state; an Underground map's its own over the Surface map's (see
     * BandGeneration.settings), a copy, written back by store.
     */
    static settings(app) {
        const band = this.band(app);
        if (band) return BandGeneration.settings(app, band);
        const aerial = this.aerial(app);
        if (aerial) return AerialGeneration.settings(app, aerial);
        app.uiState.generatorSettings = panelSettings(app.uiState.generatorSettings);
        return app.uiState.generatorSettings;
    }

    /**
     * Keeps the map's settings as changed: the Surface map's in the UI state; an Underground map's
     * own (its seed, name style, Society and Output) in its file, the ages always the world's.
     * @returns {object} The settings kept.
     */
    static store(app, settings) {
        const checked = panelSettings(settings);
        const band = this.band(app);
        const aerial = band ? null : this.aerial(app);
        if (!band && !aerial) {
            app.uiState.generatorSettings = checked;
            return checked;
        }
        if (band) BandGeneration.keepSettings(band, checked);
        else AerialGeneration.keepSettings(aerial, checked);
        app.uiState.generatorSettings = panelSettings({ ...app.uiState.generatorSettings, ages: checked.ages });
        return checked;
    }

    /** The seed a run follows when it is given none: the map's (an Underground map's its own). */
    static mapSeed(app) {
        const band = this.band(app);
        return String((band ? band.file?.seed : app.uiState.mapSeed) ?? "");
    }

    /**
     * The panel's context.
     * @param {object} app
     */
    static context(app) {
        const settings = this.settings(app);
        const hasRun = !!app.modelRun;
        const band = this.band(app);
        // The Aerial map's (Layers 4b): its own run, its sections as the Surface map's but its own Output and Results
        const aerial = band ? null : this.aerial(app);
        // Out of date: what the run read has changed, the map's own routes, pins, regions and rivers included
        const stale = band ? RunInputs.stale(app, UNDERGROUND_INPUTS) : aerial ? RunInputs.stale(app, AERIAL_INPUTS) || !!aerial.stale : RunInputs.stale(app);
        // A map made with an older generator keeps its rules (in Travel and Fill in too) until it
        // is generated again: one notice for every change since (see GeneratorRevision)
        const older = band ? RunRevisions.isOlder("underground", app, app.modelRun) : aerial ? RunRevisions.isOlder("aerial", app, app.modelRun) : GeneratorRevision.isOlder(app.uiState);
        // On a regional map holding its parent's run, Fill in only: the settings carried from the
        // parent are shown read only, for when the map leaves its parent (see Generation.heldByParent);
        // a held regional world's band shows its parent's run, read only too
        const held = band ? !!band.carried : aerial ? !!aerial.file?.carried : Generation.heldByParent(app);
        const mapSeed = this.mapSeed(app);
        const placeFields = band ? Object.entries(PLACE_FIELDS).filter(([field]) => BAND_PLACE_FIELDS.includes(field)) : aerial ? Object.entries(PLACE_FIELDS).filter(([field]) => AERIAL_PLACE_FIELDS.includes(field)) : Object.entries(PLACE_FIELDS);
        const routeFields = band ? Object.entries(ROUTE_FIELDS).filter(([field]) => BAND_ROUTE_FIELDS.includes(field)) : aerial ? Object.entries(ROUTE_FIELDS).map(([field, label]) => [field, AERIAL_ROUTE_LABELS[field] ?? label]) : Object.entries(ROUTE_FIELDS);
        return {
            held,
            band: !!band,
            aerial: !!aerial,
            // An Underground map with no people living below, or an Aerial map with none living in
            // the sky, has nothing to run: said quietly (could be done, never counted)
            quiet: band && !BandGeneration.cultures(app).length ? "FILRODENSWMB.UI.BandNoCulturesLine" : aerial && !AerialGeneration.cultures(app).length ? "FILRODENSWMB.UI.AerialNoCulturesLine" : null,
            // The seed the run uses reads as a value (FA5a, Ken's call 16): its own, or the map's
            // when it has none, which it follows; the placeholder only once the field is emptied
            seed: settings.seed || mapSeed,
            mapSeed,
            nameBases: this.nameBaseChoices(settings.nameBase),
            estimate: this.#estimate(app),
            stale,
            older,
            // The Generation section's heading: fill in only on a map holding its parent's run. It
            // carries no marks: the Run section's notice block just below says the run's state, with
            // its reason (FA5a, 2.10)
            runBadge: held ? "FILRODENSWMB.UI.GenerateHeldBadge" : null,
            notices: band || aerial ? this.#bandNotices(app) : this.#notices(app),
            // The Run section's notice block (FA4a, decision 69): this map's items (Generate is their
            // act), then each map the run reads that is out of date (U-surface, board M2; FA3, 8.2)
            runNotices: held ? null : this.runNotices(app),
            hasRun,
            world: WORLD_FIELDS.map(({ key, label, hint }) => {
                const range = FILRODENSWMB.GENERATOR.WORLD[key];
                return { name: `${FIELD_PREFIX}world.${key}`, label, hint, value: settings.world[key], min: range.min, max: range.max, step: SLIDER_STEP, resetTo: held ? null : String(range.default), disabled: held };
            }),
            output: {
                duchies: settings.output.duchies,
                counties: settings.output.counties,
                labels: settings.output.labels,
                // What the age before the present leaves, offered with more than one age
                history: settings.output.history,
                showHistory: settings.ages.length > 1,
                defaultStyles: settings.output.defaultStyles ?? Generation.stylesLookOlder(app),
                places: placeFields.map(([field, label]) => ({ name: `${FIELD_PREFIX}output.places.${field}`, label, checked: settings.output.places[field] })),
                routes: routeFields.map(([field, label]) => ({ name: `${FIELD_PREFIX}output.routes.${field}`, label, checked: settings.output.routes[field] })),
            },
            ages: this.#ages(app, settings.ages, held),
            // The Surface map's Underground section; a band's run is its own (b3-plan.md §3)
            underground: band || aerial ? null : this.#underground(app, settings, held),
            results: hasRun ? (band ? this.bandResults(app) : aerial ? this.aerialResults(app, aerial) : this.results(app)) : null,
            // Remove generated content, while anything a run made is on the map
            canRemove: Object.values(Generation.counts(app)).some((count) => count > 0),
        };
    }

    /**
     * The Underground section (U-surface, boards M2 and M2b): Underground settlements and Mines, each
     * Off or On as set, or as its default (settlements on once a culture lives underground), with
     * the line each says. The lines count cultures rather than name them. Read only where the map
     * holds its parent's run.
     */
    static #underground(app, settings, held) {
        const cultures = app.uiState.cultures ?? [];
        const resolved = resolveUnderground(settings.underground, cultures);
        const below = culturesBelow(cultures).length;
        const onlyBelow = cultures.filter((culture) => dwellingOf(culture) === "underground").length;
        const { i18n } = platform;
        let settlementsLine;
        if (!below) settlementsLine = i18n.localize("FILRODENSWMB.UI.UndergroundSettlementsNone");
        else if (resolved.settlements) settlementsLine = below === 1 ? i18n.localize("FILRODENSWMB.UI.UndergroundSettlementsOnOne") : i18n.format("FILRODENSWMB.UI.UndergroundSettlementsOnMany", { count: below });
        else if (onlyBelow) settlementsLine = onlyBelow === 1 ? i18n.localize("FILRODENSWMB.UI.UndergroundSettlementsOffOne") : i18n.format("FILRODENSWMB.UI.UndergroundSettlementsOffMany", { count: onlyBelow });
        else settlementsLine = i18n.localize("FILRODENSWMB.UI.UndergroundSettlementsOffBoth");
        const choices = (key, on) => [false, true].map((value) => ({ key, value: value ? "on" : "off", label: value ? "FILRODENSWMB.UI.On" : "FILRODENSWMB.UI.Off", on: value === on }));
        return {
            held,
            settlements: { choices: choices("settlements", resolved.settlements), line: settlementsLine, quiet: !resolved.settlements && onlyBelow > 0, cultures: !below },
            mines: { choices: choices("mines", resolved.mines), line: resolved.mines ? "FILRODENSWMB.UI.UndergroundMinesOn" : "FILRODENSWMB.UI.UndergroundMinesOff" },
        };
    }

    /**
     * Underground settlements or Mines set Off or On (the section's buttons): kept with the map's
     * settings from then on, so it no longer follows its default. A run made before is out of date
     * when what the run would do changes (U-surface's U2: setting a value to what it already
     * resolved to changes nothing a run reads).
     * @param {object} app
     * @param {"settlements"|"mines"} key
     * @param {boolean} on
     */
    static setUnderground(app, key, on) {
        if (!["settlements", "mines"].includes(key) || Generation.heldByParent(app) || app.viewOnly) return;
        const settings = this.settings(app);
        const cultures = app.uiState.cultures ?? [];
        const before = resolveUnderground(settings.underground, cultures)[key];
        settings.underground = { ...settings.underground, [key]: !!on };
        this.store(app, settings);
        app.markDirty();
        if (before !== !!on) app.markGeneratorStale?.();
        app.view?.render(["context"]);
    }

    /**
     * The Ages section's rows, oldest first (the last is the present): each age's name, its era,
     * strife and how many events in brief (see AgeEditor.summary), whether the inspector shows it,
     * and whether it can move or go.
     */
    static #ages(app, ages, held = false) {
        const shown = Inspector.current(app);
        const context = {
            // Read only: each row still opens its age in the inspector, read only too
            held,
            rows: ages.map((age, index) => ({
                index,
                id: age.id,
                label: AgeEditor.label(ages, index),
                summary: AgeEditor.summary(age),
                // The Ages and events page's columns (S0 step 4c-1, board C6)
                ...AgeEditor.columns(app, age),
                selected: shown?.kind === AgeEditor.KIND && shown.ref.id === age.id,
                canUp: index > 0,
                canDown: index < ages.length - 1,
                canRemove: ages.length > 1,
                held,
            })),
            canAdd: !held && ages.length < FILRODENSWMB.GENERATOR.MAX_AGES,
            count: ages.length,
        };
        // The Ages and events page's table, the one world table (FA5b)
        context.table = WorldTables.ages(context);
        return context;
    }

    /**
     * The Ages section's commands: add an age (a copy of the present's era and strife, with no
     * events, which becomes the present and opens in the inspector), remove one, or move one
     * earlier or later; each one undo step. Saved with the map; a run made before is out of date.
     * @param {object} app
     * @param {"add"|"remove"|"up"|"down"} command
     * @param {number} [index]
     */
    static editAges(app, command, index = -1) {
        if (Generation.heldByParent(app)) return;
        const settings = this.settings(app);
        const ages = settings.ages.map((age) => ({ ...age }));
        let opened = null;
        if (command === "add" && ages.length < FILRODENSWMB.GENERATOR.MAX_AGES) {
            const { id: _id, ...present } = ages.at(-1);
            ages.push({ ...present, events: [] });
            opened = ages.length - 1;
        } else if (command === "remove" && ages.length > 1 && ages[index]) ages.splice(index, 1);
        else if ((command === "up" || command === "down") && ages[index]) {
            const other = command === "up" ? index - 1 : index + 1;
            if (!ages[other]) return;
            [ages[index], ages[other]] = [ages[other], ages[index]];
        } else return;
        if (WorldEditors.readOnly(app)) return false;
        settings.ages = ages;
        this.store(app, settings);
        app.markGeneratorStale?.();
        app.markDirty();
        app.view?.render(["context"]);
        if (opened !== null) AgeEditor.open(app, app.uiState.generatorSettings.ages[opened].id, { keepFocus: true });
    }

    /** The name styles, by their localised names, with the chosen one marked (also a culture's Name style). */
    static nameBaseChoices(chosen) {
        return nameBaseNames()
            .map((name) => ({ value: name, label: platform.i18n.localize(`FILRODENSWMB.NameBase.${name.replaceAll(" ", "")}`), selected: name === chosen }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    /**
     * What a run on this map is expected to take, in seconds (see GENERATOR.ESTIMATE), with the
     * figure to show and its unit; null before the map's mesh is ready.
     * @returns {{seconds: number, value: number, unit: string, long: boolean}|null}
     */
    static #estimate(app) {
        const once = this.estimateSeconds(app.meshSession?.mesh);
        if (once === null) return null;
        // Each age runs the stages again (the model cells are built once, a small part of a run)
        const seconds = once * this.settings(app).ages.length;
        const { WARN_SECONDS } = FILRODENSWMB.GENERATOR.ESTIMATE;
        const minutes = seconds >= SECONDS_PER_MINUTE;
        return {
            seconds,
            value: minutes ? Math.round(seconds / SECONDS_PER_MINUTE) : Math.max(1, Math.round(seconds)),
            unit: minutes ? "FILRODENSWMB.UI.UnitMinutes" : "FILRODENSWMB.UI.UnitSeconds",
            long: seconds > WARN_SECONDS,
        };
    }

    /**
     * The expected time of a run on a mesh, in seconds; null without one.
     * @param {{width: number, height: number, modelCount: number, cellCount: number}|null|undefined} mesh
     * @returns {number|null}
     */
    static estimateSeconds(mesh) {
        if (!mesh?.modelCount) return null;
        const { PER_PIXEL, CELL_FACTOR, CELL_POWER, PER_DISPLAY_CELL } = FILRODENSWMB.GENERATOR.ESTIMATE;
        return mesh.width * mesh.height * PER_PIXEL + CELL_FACTOR * ExactMath.pow(mesh.modelCount, CELL_POWER) + mesh.cellCount * PER_DISPLAY_CELL;
    }

    /**
     * The Run section's notice block (FA4a, decision 69): the Surface map's items Peoples and realms
     * shows, drawn without their act (Generate, above, is it), then each map the run reads (the
     * run's `reads`: the Geology map while Mines or Underground settlements read it) that is out of
     * date, with its own act and, after its reason, that Generate refreshes it first in any case
     * (see GenerateGuard), then how many other maps need doing. Null when there is nothing to say.
     * @param {object} app
     * @returns {object|null}
     */
    static runNotices(app) {
        const entries = MapNotices.entries(app);
        const band = this.band(app);
        const aerial = band ? null : this.aerial(app);
        const layer = band ?? aerial;
        const own = MapNotices.items(app, { scope: "map", mapId: layer ? layer.id : app.mapId, tool: "generate", at: "panel", others: false, entries });
        const strip = (list) => (list ?? []).map((item) => ({ ...item, act: null }));
        const type = band ? MAP_TYPES.UNDERGROUND : aerial ? MAP_TYPES.AERIAL : MAP_TYPES.SURFACE;
        const stale = new Set(GenerateGuard.readsOf(app, type).filter((read) => read.state === "stale" && read.id !== layer?.id).map((read) => read.id));
        const first = platform.i18n.localize("FILRODENSWMB.UI.NoticeReadFirst");
        const reads = entries
            .filter((map) => stale.has(map.id))
            .flatMap((map) => MapNotices.itemsOf(app, map, { at: "panel" }).filter((item) => !item.could))
            .map((item) => ({ ...item, reasons: [...item.reasons, first], reason: [item.reason, first].filter(Boolean).join(" ") }));
        const items = [...strip(own.needs?.maps), ...strip(own.needs?.settlements?.items), ...reads, ...strip(own.could?.maps)];
        const block = MapNotices.block(items);
        const shown = new Set(items.map((item) => item.id));
        const rest = entries.flatMap((map) => MapNotices.itemsOf(app, map, { actions: false })).filter((item) => !item.could && !shown.has(item.id)).length;
        if (rest) block.others = MapNotices.others(rest);
        block.empty = !block.needs && !block.could && !block.others;
        return block.empty ? null : block;
    }

    /**
     * The notices the panel shows: on a regional map holding content generated on the map it was
     * cut from, that in-fill is the way to refine it; on a map covering a small area, that it will
     * get few realms and only the larger settlements; and, after a run, each culture whose
     * homelands were not all on land (some left out, and one placed for it when none was left),
     * and the settlement pins it could not build on as their styles asked, grouped by why.
     * @returns {(string|{text: string, hint?: string, items?: string[]})[]} Localisation keys, or
     *     text already put together (with a group's tooltip and the names it lists).
     */
    static #notices(app) {
        const notices = [];
        const ownRun = app.modelRun?.run ?? null;
        const inherited = (item) => item?.generated && item.generated.run !== ownRun;
        const regions = (app.layerSets ?? []).flatMap((set) => set.levels ?? []).flatMap((level) => level.regions ?? []);
        // Held by its parent, the map cannot be generated, so the notice has nothing to warn of
        if (app.currentParentId && !Generation.heldByParent(app) && [...(app.mapPins ?? []), ...(app.mapRoutes ?? []), ...regions].some(inherited)) notices.push("FILRODENSWMB.UI.GenerateInheritedNotice");
        const land = this.landModelCells(app.meshSession);
        if (land !== null && land < FILRODENSWMB.GENERATOR.SMALL_WORLD_LAND_CELLS && !Generation.heldByParent(app)) notices.push("FILRODENSWMB.UI.GenerateSmallWorldNotice");
        const ages = app.modelRun?.ages;
        if (ages && ages.run < ages.asked) notices.push({ text: platform.i18n.format("FILRODENSWMB.UI.GenerateAgesStoppedNotice", { run: ages.run, asked: ages.asked }) });
        for (const culture of app.modelRun?.cultures ?? []) {
            if (!(culture.homelandsLeftOut > 0)) continue;
            const key = culture.homelandsAuto ? "FILRODENSWMB.UI.GenerateHomelandsPlacedNotice" : "FILRODENSWMB.UI.GenerateHomelandsLeftOutNotice";
            notices.push({ text: platform.i18n.format(key, { name: culture.name, count: culture.homelandsLeftOut }) });
        }
        return notices;
    }

    /**
     * What the last run did with the settlement pins, for the Results section (board U3): one
     * notice per reason it could not build on a pin as its style asked (in SEAT_REASONS' order),
     * then, with entered populations (see UserFigures), the pins it could not bring to their figure
     * and the pins whose towns gave up people to keep to theirs. Each is a heading, a tooltip with
     * the detail, and the pins (with their figures) in alphabetical order. Pins deleted since are
     * left out, and a notice with none left is not given.
     *
     * The links with a settlement at each end it could not build at (Layers 2.5b) come after the
     * pins it could not build on, each with where and why; one unticked, moved or deleted since is
     * left out.
     */
    static #seatNotices(app) {
        const byId = new Map((app.mapPins ?? []).map((pin) => [pin.id, pin]));
        const unnamed = platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatUnnamed");
        const nameOf = (id) => byId.get(id).name || unnamed;
        const lang = platform.i18n.lang;
        const count = (value) => Math.round(value).toLocaleString(lang);
        const names = new Map(SEAT_REASONS.map((reason) => [reason, []]));
        const seats = app.modelRun?.seats;
        for (const { pin, reason } of seats?.unhonoured ?? []) {
            if (byId.has(pin) && names.has(reason)) names.get(reason).push(nameOf(pin));
        }
        const notices = SEAT_REASONS.filter((reason) => names.get(reason).length).map((reason) => {
            const { heading, hint } = SEAT_NOTICE[reason];
            return { text: platform.i18n.localize(heading), hint: platform.i18n.localize(hint), items: names.get(reason).sort((a, b) => a.localeCompare(b)) };
        });
        const here = LinkSeats.mapIdOf(app);
        const links = LinkSeats.refused(app).map(({ link, reason }) => WorldLinks.seatRefusal(app, link, here, reason));
        if (links.length) notices.push({ text: platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatLinksHeading"), hint: platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatLinksHint"), items: links.sort((a, b) => a.localeCompare(b)) });
        const byName = (a, b) => a.name.localeCompare(b.name);
        const short = (seats?.short ?? []).filter(({ pin }) => byId.has(pin)).map((entry) => ({ ...entry, name: nameOf(entry.pin) })).sort(byName);
        if (short.length) {
            notices.push({
                text: platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatShortHeading"),
                hint: platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatShortHint"),
                items: short.map(({ name, entered, made }) => platform.i18n.format("FILRODENSWMB.UI.GenerateSeatShortItem", { name, entered: count(entered), made: count(made) })),
            });
        }
        const given = (seats?.givenUp ?? []).filter(({ pin }) => byId.has(pin)).map((entry) => ({ ...entry, name: nameOf(entry.pin) })).sort(byName);
        if (given.length) {
            notices.push({
                text: platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatGivenHeading"),
                hint: platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatGivenHint"),
                items: given.map(({ name, toTowns, toCountry }) => {
                    if (!toCountry) return platform.i18n.format("FILRODENSWMB.UI.GenerateSeatGivenTowns", { name, towns: count(toTowns) });
                    if (!toTowns) return platform.i18n.format("FILRODENSWMB.UI.GenerateSeatGivenCountry", { name, country: count(toCountry) });
                    return platform.i18n.format("FILRODENSWMB.UI.GenerateSeatGivenBoth", { name, towns: count(toTowns), country: count(toCountry) });
                }),
            });
        }
        return notices;
    }

    /**
     * The regions whose chosen cultures the run could not make most of their people (UC phase 2;
     * see generator/RegionCultures): each region of the run's Political set whose first culture
     * holds under half its people, with that culture and its share, in alphabetical order. Regions
     * deleted since are left out, and the notice with none left is not given.
     */
    static #regionNotices(app) {
        const minority = app.modelRun?.regionCultures?.minority ?? [];
        const levels = Regeneration.chain(Regeneration.target(app));
        if (!minority.length || !levels) return [];
        const DEPTH = { realm: 0, duchy: 1, county: 2 };
        const unnamed = platform.i18n.localize("FILRODENSWMB.UI.GenerateSeatUnnamed");
        const items = minority
            .map(({ level, key, culture, share }) => {
                const region = levels[DEPTH[level]]?.regions.find((candidate) => candidate.key === key);
                if (!region) return null;
                const name = region.name || unnamed;
                return { name, text: platform.i18n.format("FILRODENSWMB.UI.GenerateRegionMinorityItem", { name, culture: GeneratedDetails.cultureName(app, culture) ?? platform.i18n.localize("FILRODENSWMB.UI.RegionCultureDeleted"), share: Math.round(share * 100) }) };
            })
            .filter(Boolean)
            .sort((a, b) => a.name.localeCompare(b.name));
        if (!items.length) return [];
        return [{ text: platform.i18n.localize("FILRODENSWMB.UI.GenerateRegionMinorityHeading"), hint: platform.i18n.localize("FILRODENSWMB.UI.GenerateRegionMinorityHint"), items: items.map((item) => item.text) }];
    }

    /**
     * About how many of the map's model cells are land: the model cells whose own display cell is
     * land (a model cell's site is a display site). Null before the map's mesh is ready.
     * @returns {number|null}
     */
    static landModelCells(session) {
        const land = session?.aggregates?.land;
        if (!land) return null;
        let count = 0;
        for (let cell = 0; cell < session.mesh.modelCount; cell++) count += land[cell] === 1 ? 1 : 0;
        return count;
    }

    /**
     * What the last run left on the map: its realms, duchies and counties, places by tier, routes
     * by kind, and the people it counted. Items deleted since are not counted.
     * @param {object} app
     * @returns {{rows: {label: string, value: number}[]}}
     */
    static results(app) {
        const run = app.modelRun?.run;
        const ofRun = (item) => item?.generated?.run === run;
        const regions = (app.layerSets ?? []).flatMap((set) => set.levels ?? []).flatMap((level) => level.regions ?? []).filter(ofRun);
        const pins = (app.mapPins ?? []).filter(ofRun);
        const routes = (app.mapRoutes ?? []).filter(ofRun);
        const count = (list, test) => list.filter(test).length;
        const T = FILRODENSWMB.GENERATOR.PIN_TIERS;
        const rows = [
            ["FILRODENSWMB.UI.GenerateResultRealms", count(regions, (region) => region.generated.kind === "realm")],
            ["FILRODENSWMB.UI.GenerateResultDuchies", count(regions, (region) => region.generated.kind === "duchy")],
            ["FILRODENSWMB.UI.GenerateResultCounties", count(regions, (region) => region.generated.kind === "county")],
            ["FILRODENSWMB.UI.GenerateResultCapitals", count(pins, (pin) => pin.generated.tier === T.capital)],
            ["FILRODENSWMB.UI.GenerateResultCities", count(pins, (pin) => pin.generated.tier === T.city)],
            ["FILRODENSWMB.UI.GenerateResultTowns", count(pins, (pin) => pin.generated.kind === "town" && ![T.capital, T.city].includes(pin.generated.tier))],
            ["FILRODENSWMB.UI.GenerateResultCastles", count(pins, (pin) => pin.generated.kind === "castle")],
            ["FILRODENSWMB.UI.GenerateResultRoads", count(routes, (route) => route.transport === "road" && !route.generated.oldRoad)],
            ["FILRODENSWMB.UI.GenerateResultRiverTrade", count(routes, (route) => route.transport === "river")],
            ["FILRODENSWMB.UI.GenerateResultSeaLanes", count(routes, (route) => route.transport === "sea")],
        ];
        // What the age before left, when it left anything
        const former = [
            ["FILRODENSWMB.UI.GenerateResultRuins", count(pins, (pin) => pin.generated.kind === "ruin")],
            ["FILRODENSWMB.UI.GenerateResultAbandonedCastles", count(pins, (pin) => pin.generated.kind === "abandonedCastle")],
            ["FILRODENSWMB.UI.GenerateResultOldRoads", count(routes, (route) => route.generated.oldRoad === true)],
        ];
        if (former.some(([, value]) => value > 0)) rows.push(...former);
        // The settlement pins it built on, when there were any
        const seats = (app.mapPins ?? []).filter((pin) => pin.modelled?.run === run || (pin.generated?.run === run && isKept(pin))).length;
        if (seats > 0) rows.push(["FILRODENSWMB.UI.GenerateResultSeats", seats]);
        const population = Number(app.modelRun?.stats?.population) || 0;
        const below = this.#belowResults(app, pins);
        return {
            below,
            rows: rows.map(([label, value]) => ({ label, value: value.toLocaleString(platform.i18n.lang) })),
            population: population.toLocaleString(platform.i18n.lang),
            density: this.#density(app, population, Number(app.modelRun?.stats?.landKm2) || 0),
            densityLabel: platform.i18n.format("FILRODENSWMB.UI.GenerateResultDensity", { unit: mapUnitOf(app.uiState).name }),
            // The hint's real-world comparison, worked out in the world's unit
            densityFrance: Measure.density(mapUnitOf(app.uiState), FRANCE_PER_KM2),
            cultures: this.#cultureShares(app, regions),
            // What the run did with the settlement pins (moved here from Run: UC, board U3)
            notices: [...this.#seatNotices(app), ...this.#regionNotices(app), ...(below?.notices ?? [])],
        };
    }

    /**
     * What the Aerial map's last run left on it (Layers 4b): the Surface map's Results, its sea
     * lanes read as air lanes, with its own row: the islands settled (a settlement of the run
     * standing on them) of those it holds. Items deleted since are not counted.
     * @param {object} app
     * @param {object} map - The AerialMap.
     */
    static aerialResults(app, map) {
        const results = this.results(app);
        const run = app.modelRun?.run;
        const settled = new Set();
        for (const pin of app.mapPins ?? []) {
            if (pin.generated?.run !== run || (pin.generated.kind ?? "town") !== "town") continue;
            const island = map.islandAt(pin.x, pin.y);
            if (island) settled.add(island.id);
        }
        const summary = map.summary ?? { islands: 0, satellites: 0, drawn: 0 };
        const islands = summary.islands + summary.satellites + summary.drawn;
        const lang = platform.i18n.lang;
        const rows = results.rows.map((row) => (row.label === "FILRODENSWMB.UI.GenerateResultSeaLanes" ? { ...row, label: "FILRODENSWMB.UI.GenerateResultAirLanes" } : row));
        rows.unshift({ label: "FILRODENSWMB.UI.GenerateResultIslandsSettled", value: platform.i18n.format("FILRODENSWMB.UI.GenerateResultOf", { count: settled.size.toLocaleString(lang), total: islands.toLocaleString(lang) }) });
        return { ...results, rows, below: null };
    }

    /**
     * The notices an Underground map's panel shows after its run: the ages it stopped at, and each
     * culture whose homelands on the band were not all on open floor.
     */
    static #bandNotices(app) {
        const notices = [];
        const ages = app.modelRun?.ages;
        if (ages && ages.run < ages.asked) notices.push({ text: platform.i18n.format("FILRODENSWMB.UI.GenerateAgesStoppedNotice", { run: ages.run, asked: ages.asked }) });
        for (const culture of app.modelRun?.cultures ?? []) {
            if (!(culture.homelandsLeftOut > 0)) continue;
            const key = culture.homelandsAuto ? "FILRODENSWMB.UI.GenerateHomelandsPlacedNotice" : "FILRODENSWMB.UI.GenerateHomelandsLeftOutNotice";
            notices.push({ text: platform.i18n.format(key, { name: culture.name, count: culture.homelandsLeftOut }) });
        }
        return notices;
    }

    /**
     * What an Underground map's last run left on it (B3b; Ken on board Sb8), following the Surface
     * map's Results: its realms, duchies and counties; places by the band's tiers; its main and side
     * tunnels and the roads on its floors; what the age before left; the pins it built on; its people
     * and people per the world's unit squared of open floor; each culture's share; with the band's
     * own rows (near the surface, their ways up and those clear of the surface's settlements, the
     * mines of its own against the demand left). Items deleted since are not counted.
     * @param {object} app
     */
    static bandResults(app) {
        const run = app.modelRun?.run;
        const report = app.modelRun?.band ?? {};
        const ofRun = (item) => item?.generated?.run === run;
        const regions = (app.layerSets ?? []).flatMap((set) => set.levels ?? []).flatMap((level) => level.regions ?? []).filter(ofRun);
        const pins = (app.mapPins ?? []).filter(ofRun);
        const routes = (app.mapRoutes ?? []).filter(ofRun);
        const tunnels = (app.mapRoutes ?? []).filter((route) => route.transport === FILRODENSWMB.ROUTES.TUNNEL_TRANSPORT);
        const count = (list, test) => list.filter(test).length;
        const T = FILRODENSWMB.GENERATOR.PIN_TIERS;
        const lang = platform.i18n.lang;
        const rows = [
            ["FILRODENSWMB.UI.GenerateResultRealms", count(regions, (region) => region.generated.kind === "realm")],
            ["FILRODENSWMB.UI.GenerateResultDuchies", count(regions, (region) => region.generated.kind === "duchy")],
            ["FILRODENSWMB.UI.GenerateResultCounties", count(regions, (region) => region.generated.kind === "county")],
            ["FILRODENSWMB.UI.GenerateResultCapitals", count(pins, (pin) => pin.generated.tier === T.capital)],
            ["FILRODENSWMB.UI.GenerateResultCities", count(pins, (pin) => pin.generated.tier === T.city)],
            ["FILRODENSWMB.UI.GenerateResultTowns", count(pins, (pin) => pin.generated.kind === "town" && ![T.capital, T.city].includes(pin.generated.tier))],
            ["FILRODENSWMB.UI.GenerateResultCastles", count(pins, (pin) => pin.generated.kind === "castle")],
            ["FILRODENSWMB.UI.GenerateResultMainTunnels", count(tunnels, (route) => route.class === "main")],
            ["FILRODENSWMB.UI.GenerateResultSideTunnels", count(tunnels, (route) => route.class !== "main")],
            ["FILRODENSWMB.UI.GenerateResultFloorRoads", count(routes, (route) => route.transport === "road" && !route.generated.oldRoad)],
        ];
        const former = [
            ["FILRODENSWMB.UI.GenerateResultRuins", count(pins, (pin) => pin.generated.kind === "ruin")],
            ["FILRODENSWMB.UI.GenerateResultAbandonedCastles", count(pins, (pin) => pin.generated.kind === "abandonedCastle")],
            ["FILRODENSWMB.UI.GenerateResultOldRoads", count(routes, (route) => route.generated.oldRoad === true)],
        ];
        if (former.some(([, value]) => value > 0)) rows.push(...former);
        const seats = (app.mapPins ?? []).filter((pin) => pin.modelled?.run === run || (pin.generated?.run === run && isKept(pin))).length;
        if (seats > 0) rows.push(["FILRODENSWMB.UI.GenerateResultSeats", seats]);
        // The band's own: its places near the surface and their ways up (the top band's)
        if (report.top) {
            const near = pins.filter((pin) => pin.generated.nearSurface);
            const clearKm = FILRODENSWMB.GENERATOR.BAND.GATE_CLEAR_KM;
            rows.push(["FILRODENSWMB.UI.GenerateResultNearSurface", near.length]);
            rows.push(["FILRODENSWMB.UI.GenerateResultCaveMouths", near.filter((pin) => pin.generated.gate && !String(pin.generated.gate).startsWith("g")).length]);
            rows.push(["FILRODENSWMB.UI.GenerateResultGatesClearCount", near.filter((pin) => !(pin.generated.gateClearKm < clearKm)).length]);
        }
        const mines = report.mines
            ? [
                  ...Object.entries(MINE_KINDS).map(([kind, label]) => ({ label, value: platform.i18n.format("FILRODENSWMB.UI.GenerateResultMinesValue", { worked: Math.round(report.mines.worked?.[kind] ?? 0).toLocaleString(lang), demand: Math.round(report.mines.demand?.[kind] ?? 0).toLocaleString(lang) }) })),
                  { label: "FILRODENSWMB.UI.GenerateResultMinesOwn", value: count(pins, (pin) => pin.generated.kind === "mine").toLocaleString(lang) },
              ]
            : null;
        const population = Number(app.modelRun?.stats?.population) || Number(report.people) || 0;
        return {
            rows: rows.map(([label, value]) => ({ label, value: value.toLocaleString(lang) })),
            population: population.toLocaleString(lang),
            density: this.#density(app, population, Number(report.openKm2) || 0),
            densityLabel: platform.i18n.format("FILRODENSWMB.UI.GenerateResultDensityBelow", { unit: mapUnitOf(app.uiState).name }),
            densityFrance: Measure.density(mapUnitOf(app.uiState), FRANCE_PER_KM2),
            cultures: this.#cultureShares(app, regions),
            below: mines ? { places: null, cultures: [], mines, notices: [] } : null,
            notices: [...this.#seatNotices(app), ...this.#regionNotices(app)],
        };
    }

    /**
     * What the last run made below ground (U-surface's case B; board M4), when it had anything to do
     * there: its underground places on the map by tier, their people, the share of gates clear of
     * the surface's settlements and the people below by culture; with Mines on, each kind's stopes worked against the world's
     * demand (gems by the mine) and who works them (surface towns, places below, mines of their
     * own); and the cultures with nowhere to live, as notices. Pins deleted since are not counted.
     * @returns {{places: {label: string, value: string}[], cultures: {name: string, color: string|null, share: string}[], mines: {label: string, value: string}[]|null, notices: object[]}|null}
     */
    static #belowResults(app, pins) {
        const report = app.modelRun?.underground;
        if (!report) return null;
        const lang = platform.i18n.lang;
        const count = (value) => Math.round(value).toLocaleString(lang);
        const T = FILRODENSWMB.GENERATOR.PIN_TIERS;
        const tally = (test) => pins.filter(test).length;
        const places = [
            ["FILRODENSWMB.UI.GenerateResultUndergroundCities", tally((pin) => pin.generated.tier === T.undergroundCity)],
            ["FILRODENSWMB.UI.GenerateResultUndergroundLargeTowns", tally((pin) => pin.generated.tier === T.undergroundLargeTown)],
            ["FILRODENSWMB.UI.GenerateResultUndergroundTowns", tally((pin) => pin.generated.tier === T.undergroundTown)],
        ].map(([label, value]) => ({ label, value: count(value) }));
        if (report.places > 0) {
            places.push({ label: "FILRODENSWMB.UI.GenerateResultUndergroundPeople", value: count(report.people ?? 0) });
            if (Number.isFinite(report.gatesClear)) places.push({ label: "FILRODENSWMB.UI.GenerateResultGatesClear", value: platform.i18n.format("FILRODENSWMB.UI.GeneratePercent", { value: Math.round(report.gatesClear) }), hint: platform.i18n.format("FILRODENSWMB.UI.GenerateResultGatesClearHint", { distance: Measure.distance(mapUnitOf(app.uiState), FILRODENSWMB.GENERATOR.UNDERGROUND.GATE_CLEAR_KM) }) });
        }
        const mines = report.mines
            ? [
                  ...Object.entries(MINE_KINDS).map(([kind, label]) => ({ label, value: platform.i18n.format("FILRODENSWMB.UI.GenerateResultMinesValue", { worked: count(report.worked?.[kind] ?? 0), demand: count(report.demand?.[kind] ?? 0) }) })),
                  { label: "FILRODENSWMB.UI.GenerateResultMinesSurface", value: count(tally((pin) => pin.generated.kind === "town" && !!pin.generated.mine)) },
                  { label: "FILRODENSWMB.UI.GenerateResultMinesBelow", value: count(tally((pin) => pin.generated.kind === "underground" && !!pin.generated.mine)) },
                  { label: "FILRODENSWMB.UI.GenerateResultMinesOwn", value: count(tally((pin) => pin.generated.kind === "mine")) },
              ]
            : null;
        const notices = Object.entries(UNPLACED_NOTICE).flatMap(([reason, { heading, hint }]) => {
            const names = (report.unplaced ?? []).filter((entry) => entry.reason === reason).map((entry) => GeneratedDetails.cultureName(app, entry.culture) ?? entry.name);
            return names.length ? [{ text: platform.i18n.localize(heading), hint: platform.i18n.localize(hint), items: names.sort((a, b) => a.localeCompare(b)) }] : [];
        });
        const shown = report.places > 0 || places.some((row) => row.value !== "0");
        return { places: shown ? places : null, cultures: shown ? this.#belowShares(app, pins) : [], mines, notices };
    }

    /**
     * The people below ground by culture (U-surface): each underground place's culture mix weighted
     * by its people, as the surface's shares weight each realm's, read from the run's pins.
     */
    static #belowShares(app, pins) {
        const totals = new Map();
        let sum = 0;
        for (const pin of pins) {
            const { kind, mix, population } = pin.generated;
            if (kind !== "underground" || !Array.isArray(mix) || !Number.isFinite(population)) continue;
            for (const { culture, share } of mix) {
                totals.set(culture, (totals.get(culture) ?? 0) + share * population);
                sum += share * population;
            }
        }
        if (!sum) return [];
        const colorOf = (id) => (app.uiState.cultures ?? []).find((culture) => culture.id === id)?.color ?? null;
        return [...totals.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([id, value]) => ({ name: GeneratedDetails.cultureName(app, id) ?? "", color: colorOf(id), share: platform.i18n.format("FILRODENSWMB.UI.GeneratePercent", { value: Math.round((value / sum) * 100) }) }));
    }

    /**
     * The run's people per the world's unit squared of land (a run saved before the run counted
     * its land has none), with the one precision rule (see Measure).
     * @returns {string|null}
     */
    static #density(app, population, landKm2) {
        if (!(population > 0 && landKm2 > 0)) return null;
        return platform.i18n.format("FILRODENSWMB.UI.GenerateResultDensityValue", { value: Measure.densityValue(mapUnitOf(app.uiState), population / landKm2) });
    }

    /**
     * Each culture's share of the people of the run's realms still on the map, largest first (its
     * realms' people by culture), with its name and colour; none for a run with no cultures.
     * @returns {{name: string, color: string|null, share: string}[]}
     */
    static #cultureShares(app, regions) {
        const totals = new Map();
        let sum = 0;
        for (const region of regions) {
            const { kind, mix, population } = region.generated;
            if (kind !== "realm" || !Array.isArray(mix) || !Number.isFinite(population)) continue;
            for (const { culture, share } of mix) {
                totals.set(culture, (totals.get(culture) ?? 0) + share * population);
                sum += share * population;
            }
        }
        if (!sum) return [];
        const known = app.modelRun?.cultures ?? [];
        const colorOf = (id) => (app.uiState.cultures ?? []).find((culture) => culture.id === id)?.color ?? known.find((culture) => culture.id === id)?.color ?? null;
        return [...totals.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([id, value]) => ({ name: GeneratedDetails.cultureName(app, id) ?? "", color: colorOf(id), share: platform.i18n.format("FILRODENSWMB.UI.GeneratePercent", { value: Math.round((value / sum) * 100) }) }));
    }

    /**
     * A field of the panel changed: its value is written into the map's settings (a slider when it
     * is let go, a text field when it is left, a tick or a choice at once), the map is marked
     * changed, and the panel redrawn where the change alters it.
     * @param {object} app
     * @param {Event} event
     * @returns {boolean} Whether the field was the panel's.
     */
    static handleInput(app, event) {
        const target = event.target;
        const name = target?.name ?? "";
        if (!name.startsWith(FIELD_PREFIX)) return false;
        const isText = target.type === "text";
        if ((target.type === "range" || isText) && event.type === "input") return true;
        // The settings carried from the parent are read only while the map holds its parent's run,
        // bar the default name style, which names what Fill in and Name all add there too
        if (Generation.heldByParent(app) && name !== `${FIELD_PREFIX}nameBase`) return true;
        const path = name.slice(FIELD_PREFIX.length).split(".");
        const settings = this.settings(app);
        let value = target.value;
        if (target.type === "checkbox") value = target.checked;
        else if (target.type === "range" || target.type === "number") value = Number(target.value);
        // The map's seed shown in the run's field is kept as none, so the run goes on following it
        if (name === `${FIELD_PREFIX}seed` && value === this.mapSeed(app)) value = "";
        setPath(settings, path, value);
        this.store(app, settings);
        app.markDirty();
        // Turning duchies off takes counties with them, which the panel shows; an age's change
        // changes what a run makes
        if (path[0] === "output") app.view?.render(["context"]);
        // The ages are the world's (the Surface map's run reads them); a layer map's World is its own,
        // its run out of date for it by its own fingerprint
        if (path[0] === "ages" || (path[0] === "world" && !this.band(app) && !this.aerial(app))) app.markGeneratorStale?.();
        return true;
    }

    /** Randomise: a new seed for the next run. */
    static randomizeSeed(app) {
        if (Generation.heldByParent(app) || this.band(app)?.carried || this.aerial(app)?.file?.carried) return;
        const settings = this.settings(app);
        settings.seed = platform.utils.randomID();
        this.store(app, settings);
        app.markDirty();
        app.view?.render(["context"]);
    }

    /** Remove generated content: what runs made and the reader has not kept goes (see Regeneration). */
    static async removeGenerated(app) {
        const done = await Generation.removeGenerated(app);
        if (done) app.view?.render(["context"]);
        return done;
    }

    /** Generate (or Generate again): the run, then the panel redrawn with its results. */
    static async generate(app) {
        // An Underground map's own run (B3b): its guard reads what it reads (the maps above it)
        const band = this.band(app);
        if (band) {
            const name = band.names?.full ?? platform.i18n.localize("FILRODENSWMB.UI.LayerUndergroundFull");
            const first = await GenerateGuard.before(app, name, MAP_TYPES.UNDERGROUND);
            if (first === null) return false;
            if (first.length) await UpdateAll.runMaps(app, first, { follow: false });
            const done = await BandGeneration.run(app, band);
            if (done) app.view?.render(["context"]);
            return done;
        }
        // The Aerial map's own run (Layers 4b): its guard reads only its own climate
        const aerial = this.aerial(app);
        if (aerial) {
            const first = await GenerateGuard.before(app, aerial.names.full, MAP_TYPES.AERIAL);
            if (first === null) return false;
            if (first.length) await UpdateAll.runMaps(app, first, { follow: false });
            const done = await AerialGeneration.run(app, aerial);
            if (done) app.view?.render(["context"]);
            return done;
        }
        // The guard: a run that reads another map out of date asks first (the Surface map's run's reads; see GenerateGuard)
        const first = await GenerateGuard.before(app, platform.i18n.localize("FILRODENSWMB.UI.LayerSurfaceFull"), "surface");
        if (first === null) return false;
        // What it reads brought up to date first, as Update all does it (the Geology map refreshed from the surface, never asked)
        if (first.length) await UpdateAll.runMaps(app, first, { follow: false });
        const done = await Generation.run(app);
        if (done) app.view?.render(["context"]);
        return done;
    }
}

/** Keys that would reach an object's prototype rather than its own fields. */
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Writes a value at a path of plain objects ("world", "density"), making the objects on the way.
 * A path through a prototype key is ignored.
 */
function setPath(target, path, value) {
    if (path.some((key) => UNSAFE_KEYS.has(key))) return;
    let node = target;
    for (const key of path.slice(0, -1)) {
        if (!node[key] || typeof node[key] !== "object") node[key] = {};
        node = node[key];
    }
    node[path.at(-1)] = value;
}
