import { FILRODENSWMB } from "../../../config.js";
import { GeologyTypes } from "../layers/GeologyTypes.js";
import { MaskSettings } from "../generation/MaskSettings.js";
import { riverList } from "../generator/GeneratorInput.js";
import { INFLUENCE_KINDS, NO_INFLUENCE } from "../mesh/Influences.js";
import { culturesBelow, culturesInSky, panelSettings, resolveUnderground } from "../generator/GeneratorSettings.js";
import { BandReads } from "./BandReads.js";
import { LinkSeats } from "./LinkSeats.js";
import { Regeneration, isKept } from "./Regeneration.js";
import { RunSources } from "./RunSources.js";

/**
 * A short fingerprint of the map's own items a generator run reads, so the run can be shown out of
 * date once any of them changes, by whatever path: drawn, deleted, edited, mass edited or undone.
 *
 * Eight kinds, each hashed on its own:
 * - routes: the routes the run's trade uses (see RunSources.userRoutes);
 * - seats: the settlement pins it builds on (see RunSources.seats), and the links with a settlement
 *   at each end that end on it, by id and point (Layers 2.5b; see LinkSeats.withInputs);
 * - regions: the kept regions of the Political set it builds round (see RunSources.userRegions),
 *   each level's kept regions by land display cell, with their keys and Independent choice;
 * - cultures: the cultures those kept regions are given (see RunSources.regionCultures); a run
 *   saved before UC has none, and so is never marked for it;
 * - rivers: the traced rivers it reads (springs, custom rivers and the river settings all end
 *   there; see GeneratorInput.riverList);
 * - features: the drawn features that shape the terrain and rivers it reads: faults, custom
 *   rivers, land masks (in guided mode, the only engine they shape the land in) and river source
 *   pins, by what shapes the land (not their names, descriptions or visibility). With it kept, an
 *   edit to them marks a run out of date through the fingerprint alone, not through the lasting
 *   `generatorStale` flag (see MapStudio.requestTerrainUpdate), so undoing the edit clears it.
 * - influences: the values painted in the Influences tool (see Influences), by kind, cell and value.
 * - geology: the Geology map as the run reads it (U-surface): the digest it was made from, its
 *   painted rock, the types' behaviour and its deposits shown, each by its id, point, kind and
 *   richness (not its name, description or visibility). Kept only by a run that read the Geology
 *   map (Generation.belowReads), so a run that didn't, and every older run, is never marked for it.
 *
 * The fingerprint is taken once a run has been written onto the map (Generation.apply) and kept in
 * the saved run (`modelRun.inputs`). It describes the map as the run left it, not the run's own
 * input: a run adds only items it does not read on the next run (generated routes, pins and regions
 * it would replace), so the two agree, and a later change shows against the map the user saw.
 * Undoing a change brings the fingerprint back, and the run is no longer out of date for it. A run
 * saved without a fingerprint (made before it was kept) is given one as its map opens (MapStudio's
 * ingest; FA3), so an edit from then on shows it out of date; an edit made before that is not known.
 *
 * Only what the run reads counts: a route's name, style or visibility does not, nor a pin's look.
 *
 * **By map type** (FA3, 8.3): the kinds and how each is read are a description each map type's run
 * registers (`inputs` in MapRuns), so a later run (an Underground map's, B3) keeps a fingerprint of
 * its own kinds by registering them, and the methods here read whichever description they are
 * given. The Surface map's is SURFACE_INPUTS, the default.
 */
export const SURFACE_INPUTS = Object.freeze({
    /** The kinds, in the order they are listed. */
    kinds: Object.freeze(["routes", "seats", "regions", "cultures", "rivers", "features", "influences", "geology"]),
    /** Kinds kept only by a run that read them (the Geology map), each read only when asked for. */
    optional: Object.freeze(["geology"]),
    /** Each kind's fingerprint now. */
    read: Object.freeze({
        routes: (app) => hashText(JSON.stringify(RunSources.userRoutes(app))),
        seats: (app) => hashText(LinkSeats.withInputs(app, JSON.stringify(RunSources.seats(app)))),
        regions: (app) => regionsHash(app),
        cultures: (app) => hashText(JSON.stringify(RunSources.regionCultures(app))),
        rivers: (app) => riversHash(app.currentRiverData),
        features: (app) => hashText(featureText(app)),
        influences: (app) => influencesHash(app.meshSession?.influences),
        geology: (app) => geologyHash(app.geology),
    }),
    /** Where the map keeps the fingerprint its run was saved with. */
    saved: (app) => app.modelRun?.inputs ?? null,
});

/**
 * An Underground map's run's fingerprint (B3b; b3-plan.md §2), read on the band whose document is
 * the studio's (BandReads.bandIn), each kind hashed on its own:
 * - routes: its tunnels as the run's cells read them (their ends, length, class and whether flooded);
 * - seats: the settlement pins of its own the run builds on (an Underground tier or a castle), and
 *   its links with a settlement at each end (Layers 2.5b);
 * - caverns: its caverns' records, its water (Water level, Lakes) and painted biomes, and the
 *   world's underground biomes' numbers;
 * - homelands: its homelands, by culture;
 * - influences: the influences painted on it (B3c), as the Surface map's kind;
 * - cultures: the world's cultures living below, as the run reads them;
 * - settings: its Peoples and realms settings and the world's ages;
 * - surfaceRun (the top band's): the surface's settlements and case B's gates near its caverns,
 *   which its gates keep clear of;
 * - above: the deposits worked by the runs above within its mines' reach.
 * It is never marked by the Surface map's lasting flag (`generatorStale`), only by these.
 */
export const UNDERGROUND_INPUTS = Object.freeze({
    kinds: Object.freeze(["routes", "seats", "caverns", "homelands", "influences", "cultures", "settings", "surfaceRun", "above"]),
    optional: Object.freeze([]),
    read: Object.freeze({
        routes: (app) => bandHash(app, (map) => (map.network?.tunnels ?? []).map((tunnel) => [tunnel.a, tunnel.b, tunnel.lengthKm, tunnel.class, tunnel.route?.quickStyle === FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE])),
        seats: (app) => {
            const map = BandReads.bandIn(app);
            return map ? hashText(LinkSeats.withInputs(app, JSON.stringify(bandSeats(app, map)))) : bandHash(app);
        },
        caverns: (app) => bandHash(app, (map) => [map.caverns, map.file?.settings?.waterLevel ?? null, map.file?.settings?.lakes ?? null, map.file?.strokes ?? [], map.biomeTable?.().map((row) => [row.key, row.where ?? null, row.numbers ?? null]) ?? []]),
        homelands: (app) => bandHash(app, (map) => map.file?.homelands ?? {}),
        influences: (app) => influencesHash(BandReads.bandIn(app)?.meshSession?.influences),
        cultures: (app) => hashText(JSON.stringify(culturesBelow(app.uiState?.cultures ?? []).map((culture) => ({ ...culture, homelands: undefined })))),
        settings: (app) =>
            bandHash(app, (map) => {
                const settings = panelSettings({ ...(app.uiState?.generatorSettings ?? {}), ...(map.file?.runSettings ?? {}), ages: app.uiState?.generatorSettings?.ages });
                return [settings.seed, settings.nameBase, settings.world, settings.ages, resolveUnderground(app.uiState?.generatorSettings?.underground, app.uiState?.cultures ?? []).mines];
            }),
        surfaceRun: (app) => bandHash(app, (map) => (BandReads.isTop(app, map) ? BandReads.clearOfInReach(app, map) : [])),
        above: (app) => bandHash(app, (map) => (app.geology?.exists ? BandReads.takenInReach(app, map, app.geology.made?.deposits) : [])),
    }),
    saved: (app) => app.modelRun?.inputs ?? null,
    /**
     * Kinds added after runs were saved without them, with what such a run read (B3c: a band run in
     * B3b read no influences, as none could be painted), so a run saved before is out of date once
     * one is painted (Ken's B3c tests).
     */
    added: Object.freeze({ influences: () => influencesHash(null) }),
    /** A band's run is out of date only by its own kinds (see RunInputs.stale). */
    flagged: () => false,
});

/**
 * The Aerial map's run's fingerprint (Layers 4b), read with its document in the studio's hands (in
 * view, or through onMap): the Surface map's own kinds on its document (its routes, settlement
 * pins, regions, rivers, drawn features (its islands, as guided land masks, among them) and
 * influences), and its own:
 * - homelands: its homelands, by culture;
 * - cultures: the world's cultures living in the sky, as the run reads them;
 * - settings: its Peoples and realms settings and the world's ages;
 * - climate: the surface's temperature it was made from (its digest's hash) and its Warmth.
 * Its lasting flag is its own (`generatorStale` in its own settings: its terrain's changes set it),
 * never the Surface map's; it reads no other map's run. Its terrain is made only once it is shown,
 * so until then what is read from it (its regions' land cells, its rivers, its influences on its
 * mesh) can't be told and counts as unchanged (`unread`): opened again, its run stays current.
 */
export const AERIAL_INPUTS = Object.freeze({
    kinds: Object.freeze(["routes", "seats", "regions", "rivers", "features", "influences", "homelands", "cultures", "settings", "climate"]),
    optional: Object.freeze([]),
    read: Object.freeze({
        routes: SURFACE_INPUTS.read.routes,
        seats: SURFACE_INPUTS.read.seats,
        regions: SURFACE_INPUTS.read.regions,
        rivers: SURFACE_INPUTS.read.rivers,
        features: SURFACE_INPUTS.read.features,
        influences: SURFACE_INPUTS.read.influences,
        homelands: (app) => aerialHash(app, (map) => map.file?.homelands ?? {}),
        cultures: (app) => hashText(JSON.stringify(culturesInSky(app.uiState?.cultures ?? []).map((culture) => ({ ...culture, homelands: undefined })))),
        settings: (app) =>
            aerialHash(app, (map) => {
                const world = app.worldState ?? app.uiState ?? {};
                const settings = panelSettings({ ...(world.generatorSettings ?? {}), ...(map.file?.runSettings ?? {}), ages: world.generatorSettings?.ages });
                return [settings.seed, settings.nameBase, settings.world, settings.ages];
            }),
        climate: (app) => aerialHash(app, (map) => [map.file?.madeFrom ?? null, map.file?.settings?.warmth ?? null]),
    }),
    saved: (app) => app.modelRun?.inputs ?? null,
    unread: (app) => (app.meshSession?.aggregates && app.currentRiverData ? [] : app.meshSession ? ["regions", "rivers"] : ["regions", "rivers", "influences"]),
});

/** A kind's fingerprint on the Aerial map whose document is the studio's: the hash of none off it. */
const aerialHash = (app, read) => {
    const map = app.aerial?.made;
    return map && map.document === app.document ? hashText(JSON.stringify(read(map))) : new Hash().add(NO_REGION).hex;
};

/** A kind's fingerprint on the band whose document is the studio's: the hash of none off a band. */
const bandHash = (app, read) => {
    const map = BandReads.bandIn(app);
    return map ? hashText(JSON.stringify(read(map))) : new Hash().add(NO_REGION).hex;
};

/** The pins of a band's own the run builds on (see BandGeneration.seats), by point and tier, and any population entered. */
function bandSeats(app, map) {
    const styles = new Map((app.uiState?.customPinStyles ?? []).map((style) => [style.id, style]));
    return (map.document?.mapPins ?? []).filter(isKept).flatMap((pin) => {
        const { kind, target } = RunSources.seatOf(pin, styles.get(pin.pinStyle)?.tier);
        return kind ? [[pin.id, pin.x, pin.y, kind, ...(target === null ? [] : [target])]] : [];
    });
}

export class RunInputs {
    /** The Surface map's kinds, in the order they are listed. */
    static KINDS = SURFACE_INPUTS.kinds;

    /**
     * The map's fingerprint now; an optional kind (the Geology map's) only when asked for (a run that read it).
     * @param {object} app
     * @param {{geology?: boolean, inputs?: object}} [options] - `inputs`: the map type's description (SURFACE_INPUTS).
     * @returns {Object<string, string>}
     */
    static of(app, { geology = false, inputs = SURFACE_INPUTS } = {}) {
        const wanted = new Set(geology ? ["geology"] : []);
        const kept = {};
        for (const kind of inputs.kinds) if (!inputs.optional?.includes(kind) || wanted.has(kind)) kept[kind] = inputs.read[kind](app);
        return kept;
    }

    /**
     * Whether the map's run keeps a fingerprint of the drawn terrain features, so an edit to them
     * shows it out of date without the lasting flag (a run saved before it was kept needs the flag).
     * @param {object} app
     */
    static tracksFeatures(app) {
        return typeof app.modelRun?.inputs?.features === "string";
    }

    /**
     * The fingerprint's description of the map in view's run (its kind's `inputs`, see MapRuns):
     * an Underground map's (UNDERGROUND_INPUTS) or the Surface map's.
     * @param {object} app
     */
    static inView(app) {
        return app.definition?.runFor?.(app.mapType)?.inputs ?? SURFACE_INPUTS;
    }

    /**
     * The kinds that differ from the fingerprint the map's run was saved with; none when the map
     * has no run, or its run has no fingerprint.
     * @param {object} app
     * @returns {string[]}
     */
    static changed(app, inputs = SURFACE_INPUTS) {
        const saved = inputs.saved(app);
        if (!saved) return [];
        const now = this.of(app, { geology: saved.geology !== undefined, inputs });
        // A kind a run was saved without counts as what such a run read, where the inputs say (`added`)
        const was = (kind) => saved[kind] ?? inputs.added?.[kind]?.();
        // A kind that can't be read yet (`unread`: the Aerial map's terrain not made) counts as unchanged
        const unread = new Set(inputs.unread?.(app) ?? []);
        return inputs.kinds.filter((kind) => !unread.has(kind) && was(kind) !== undefined && was(kind) !== now[kind]);
    }

    /**
     * Whether the map's run is out of date: what it read has changed (`generatorStale`, set by the
     * terrain, climate, culture and Generate settings that change it), or the map's own items it
     * read differ from its fingerprint.
     * @param {object} app
     */
    static stale(app, inputs = SURFACE_INPUTS) {
        if (!app.modelRun) return false;
        const flagged = inputs.flagged ? inputs.flagged(app) : app.uiState?.generatorStale === true;
        return flagged || this.changed(app, inputs).length > 0;
    }

    /** A text's fingerprint (eight hex digits), as each kind's (for Fill in's own; see Infilling.inputs). */
    static hash(text) {
        return hashText(text);
    }

    /** The painted influences' fingerprint, of every kind or of those given. */
    static influencesHash(influences, kinds = INFLUENCE_KINDS) {
        return influencesHash(influences, kinds);
    }
}

// ------------------------------------------------------------------ hashing

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX_DIGITS = 8;

/** FNV-1a over 32-bit words, as an unsigned number. */
class Hash {
    #value = FNV_OFFSET;

    add(word) {
        this.#value = Math.imul(this.#value ^ (word | 0), FNV_PRIME) >>> 0;
        return this;
    }

    addAll(words) {
        for (const word of words) this.add(word);
        return this;
    }

    get hex() {
        return this.#value.toString(16).padStart(HEX_DIGITS, "0");
    }
}

function hashText(text) {
    const hash = new Hash();
    for (let at = 0; at < text.length; at++) hash.add(text.charCodeAt(at));
    return hash.hex;
}

/** Any number not a key: what the hash of no Political set starts from. */
const NO_REGION = -1;

/**
 * The kept regions of the Political set a run writes into (see RunSources.userRegions), level by
 * level: each land display cell a kept region holds, with its region, and each kept region's key
 * and Independent choice. With no such set, or one whose levels are not a chain, the hash of none.
 */
function regionsHash(app) {
    const session = app.meshSession;
    const set = Regeneration.target(app);
    const levels = Regeneration.chain(set);
    // A hash all the same, so a set made later still shows (an empty value is no key, and is not kept)
    if (!session?.mesh || !session.aggregates || !levels) return new Hash().add(NO_REGION).hex;
    const kept = Regeneration.keptKeys(set);
    const land = session.aggregates.land;
    const hash = new Hash();
    levels.forEach((level, depth) => {
        const keys = kept[depth];
        hash.add(depth);
        for (const region of level.regions) if (keys.has(region.key)) hash.add(region.key).add(region.independent === true ? 1 : 0);
        const owners = session.layer(level.id).owners;
        // Only the land cells a kept region holds, so a change to the land elsewhere (a lake
        // a river source makes or takes away) does not count as a change to the regions
        for (let cell = 0; cell < owners.length; cell++) if (land[cell] === 1 && keys.has(owners[cell])) hash.add(cell).add(owners[cell]);
    });
    return hash.hex;
}

/** The traced rivers as the generator reads them: each river's points, lake flags, merging and flow. */
function riversHash(riverData) {
    const { pixelsPerBaseline, list } = riverList(riverData);
    const hash = new Hash().add(Math.round(pixelsPerBaseline * FLOW_SCALE)).add(list.length);
    for (const river of list) {
        hash.add(river.merges ? 1 : 0).add(river.x.length).addAll(river.x).addAll(river.y).addAll(river.lake);
        if (river.flow) hash.addAll(new Int32Array(river.flow.buffer, river.flow.byteOffset, river.flow.length));
    }
    return hash.hex;
}

/** Each painted cell of each kind of influence, with its value; unpainted cells count for nothing, so the hash costs what is painted. */
function influencesHash(influences, kinds = INFLUENCE_KINDS) {
    const hash = new Hash();
    INFLUENCE_KINDS.forEach((kind, index) => {
        if (!kinds.includes(kind)) return;
        hash.add(index);
        const levels = influences?.layer(kind)?.owners;
        if (!levels) return;
        for (let cell = 0; cell < levels.length; cell++) if (levels[cell] !== NO_INFLUENCE) hash.add(cell).add(levels[cell]);
    });
    return hash.hex;
}

/**
 * The Geology map as the run reads it (see RunSources.rockClasses and depositsShown): the digest
 * its rock was made from, the rock painted over it, what each rock and deposit type behaves like,
 * and the deposits shown. The hash of none while the world has no Geology map.
 */
function geologyHash(geology) {
    if (!geology?.exists) return new Hash().add(NO_REGION).hex;
    const types = GeologyTypes.current;
    const deposits = (geology.made.deposits ?? []).map((deposit) => [deposit.id, deposit.x, deposit.y, types.deposit(deposit.kind)?.behavesLike ?? deposit.kind, deposit.richness]);
    return hashText(JSON.stringify([geology.madeFrom ?? null, geology.file?.strokes ?? [], [...types.behaves], types.deposits.map((type) => [type.key, type.behavesLike]), deposits]));
}

/** Fields of a drawn feature that do not shape the land, left out of its fingerprint. */
const NOT_SHAPING = new Set(["name", "description", "visibility", "hidden", "journalPageId", "label"]);
const shaping = (key, value) => (NOT_SHAPING.has(key) ? undefined : value);

/** The fields of a river source pin (or a pin removing one) the rivers are traced from. */
const featurePinFields = (pin) => ({ type: pin.type ?? null, x: pin.x, y: pin.y, radius: pin.radius ?? null, inflow: pin.inflow ?? null });

/**
 * The drawn features that shape the terrain and rivers, as text: faults, custom rivers, guided
 * land masks with their settings, and the feature pins (pins without an icon: river sources and
 * the pins that remove one).
 */
function featureText(app) {
    const minVertices = FILRODENSWMB.LIMITS.MIN_POLYGON_VERTICES;
    const masks = app.uiState?.generationEngine === "guided" ? (app.landMasks ?? []).filter((mask) => mask.points?.length >= minVertices).map((mask) => [mask.operation, mask.points, ...MaskSettings.inputsOf(mask)]) : [];
    const pins = (app.mapPins ?? []).filter((pin) => !pin.icon).map(featurePinFields);
    return JSON.stringify([app.tectonicFaults ?? [], app.manualRivers ?? [], masks, pins], shaping);
}

/** pixelsPerBaseline as a whole number for hashing (its exact bits do not matter, its changes do). */
const FLOW_SCALE = 1000;
