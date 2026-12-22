import { RegionalRecord } from "./RegionalRecord.js";
import { Sanitize } from "../data/Sanitize.js";

/**
 * The world record (v5's family records; `claude/v5-s0-shell-handoff.md` §4) and the version gate
 * that tells a store written before it.
 *
 * A world record, kept by the store beside the maps it names:
 *
 *     {
 *       id, name,
 *       formatVersion: 5,
 *       settings: { setup, cultures, ages, nameStyle, styles, biomes, geology, climate, icons },
 *       settingsRevision, settingsSavedAt,   // raised and set by each save that changes the settings
 *       maps: [{ id, type, ...card }],       // the world's maps: its Surface map, its Geology map and its Underground maps
 *                                            // (each with what Worlds shows of it, see mapCard)
 *       datum,                               // the absolute height the surface digest measures
 *                                            // heights from (its sea level when the world's first
 *                                            // digest was taken), or null before that
 *       links: [link],                       // the world's links between its maps (Sub B2b3; see
 *                                            // link): cave mouths and shafts, the world's and
 *                                            // neither map's, absent until it has one
 *       settlements: [card],                 // its settlement maps (L-surface; see settlementCard),
 *                                            // each kept by the store as part of the world (a
 *                                            // page of its journal in Foundry), never a saved map
 *       parentWorldId,                       // the world it was cut from, or null
 *       held,                                // a regional world still held by its parent: its
 *                                            // settings, all but its World setup, are read from
 *                                            // the top of its held chain (see settingsSource)
 *       regional,                            // a regional world's record, or null (step 2b)
 *       migration,                           // how a world made from a 4.3 map was made, or absent
 *     }
 *
 * And beside each map's data, its `meta`: `{ worldId, mapType, studio, revision, savedAt }`, where
 * `studio` is absent for the World studio's maps, `revision` rises by one with each save of the map
 * changed, and `savedAt` is when that save was (an ISO date; null for a map migrated from 4.3, whose
 * last save v5 did not see).
 *
 * The settings' groups are the shell's: every studio's world has them. What each group holds in a
 * map's data is the studio's (the World studio's is WorldSettings).
 */

/** The world record's format; a store with maps but no world records was written before it. */
export const WORLD_FORMAT = 5;

/** Every group of a world's settings, in the order the editors list them. */
export const WORLD_GROUPS = Object.freeze(["setup", "cultures", "ages", "nameStyle", "styles", "biomes", "geology", "climate", "icons"]);

/** The groups a held regional world takes from the world above it: all but its own World setup. */
export const LINKED_GROUPS = Object.freeze(WORLD_GROUPS.filter((group) => group !== "setup"));

/**
 * The fields of World setup a held regional world reads from the world above it, all the same:
 * the unit's name, its size and settlement maps' smaller unit (the Units track; Ken, 2026-12-10),
 * so the whole family measures alike. Its own copy is kept as it is, for when it is released.
 */
export const LINKED_SETUP_FIELDS = Object.freeze(["unit", "unitKm", "smallUnit", "smallPer"]);

/**
 * The map types a world can hold: its Surface map; its Geology map, made from the Surface map's
 * digest (every world has one once its Surface map is made); and its Underground maps (Sub B2a2),
 * each a band below the datum with its caverns and tunnels made from the same digest, as many as
 * the user adds; and its Aerial map (Layers 4), floating islands over a sea of cloud above the
 * Surface map, in a band of height above the datum, one a world.
 */
export const MAP_TYPES = Object.freeze({ SURFACE: "surface", GEOLOGY: "geology", UNDERGROUND: "underground", AERIAL: "aerial" });

/**
 * The order a world's maps are listed in (the layer switcher's, Worlds' and the overview's): by
 * type, and Underground maps by depth, the top band first (see orderedMaps).
 */
export const MAP_ORDER = Object.freeze([MAP_TYPES.SURFACE, MAP_TYPES.GEOLOGY, MAP_TYPES.UNDERGROUND, MAP_TYPES.AERIAL]);

/**
 * The bands an Underground map can hold, in km below the datum (plan §3, question 4): each between
 * 0.2 and 10 km down and at least 0.2 km thick, and no two of a world's overlapping.
 */
export const BAND_LIMITS = Object.freeze({ TOP_KM: 0.2, BOTTOM_KM: 10, MIN_KM: 0.2 });

/**
 * The band the Aerial map can hold (Layers 4, Ken's answer 4), in km above the datum: its base,
 * where the islands' ground is measured from, between 0.2 and 40 km up, and its top at least
 * 0.2 km above it, no higher than 50 km.
 */
export const SKY_LIMITS = Object.freeze({ BASE_KM: 0.2, TOP_KM: 50, MAX_BASE_KM: 40, MIN_KM: 0.2 });

/** The most Underground maps a world holds, and so the highest number one is given. */
export const MAX_UNDERGROUND = 16;
/** The longest name an Underground map is given. */
export const MAX_MAP_NAME = 60;

/**
 * The map types a world holds once at most (Sub B2a1): today's two. A map of one of these is
 * found by its type where no id is known yet (its first save), and listed once; a type a world can
 * hold several of (B2a2's Underground maps) is always found by id.
 */
export const SINGLE_TYPES = Object.freeze(new Set([MAP_TYPES.SURFACE, MAP_TYPES.GEOLOGY, MAP_TYPES.AERIAL]));

/** The parts of a settlement map's input its card keeps a fingerprint of (see the Local studio's OutOfDate). */
export const SETTLEMENT_PARTS = Object.freeze(["people", "style", "routes", "rivers", "ground", "cultures", "run", "ways", "gate", "cavern", "mine", "waysDown", "supply"]);
/** The map types a settlement map may be made from (L-under b): a word, as a map type is. */
const SOURCE_TYPE = /^[a-z][A-Za-z]{0,39}$/;
/** A settlement map's supply figures on its card (SettlementRecord.supplyOf), each with its bound. */
const SETTLEMENT_SUPPLY = Object.freeze({ density: 1e6, country: 100, bought: 100, imports: 100, exports: 100 });

/**
 * The links between a world's maps (Sub B2b3; plan §2.3): its kinds in v5.0 and the maps each
 * joins, the most a world keeps, and how long its words may be. A **cave mouth** joins the Surface
 * map and the top band; a **shaft** joins two neighbouring bands (the prototype's LINK_JOINS); a
 * **sky anchor** (generated under an island's heart) and a **landing** (placed by hand) join the
 * Aerial map and the Surface map below it (Layers 4).
 */
export const LINK_KINDS = Object.freeze({ CAVE_MOUTH: "caveMouth", SHAFT: "shaft", SKY_ANCHOR: "skyAnchor", LANDING: "landing" });
export const LINK_LIMITS = Object.freeze({ MAX: 2000, NAME: 120, DESCRIPTION: 2000, NEAREST: 3, ROAD: 120, CULTURE: 120 });
/** A link's id: a generated one from its caverns (`m<cavern>`, `s<upper>-<lower>`), a hand-placed one from the id factory. */
const LINK_ID = /^[A-Za-z0-9_-]{1,80}$/;
/** Plain text: no markup kept (a name is shown as text everywhere, but a reading's names come from another map). */
const plain = (value, most) => (typeof value === "string" ? value.replace(/[<>]/g, "").trim().slice(0, most) : "");

/** A record id (Foundry's and the web's random ids, and ids a test gives). */
const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** An 8-hex fingerprint. */
const PRINT = /^[0-9a-f]{8}$/;
/** The longest name a card keeps. */
const MAX_NAME = 200;
/** The most people a card shows (well past any settlement). */
const MAX_PEOPLE = 1e8;

const copy = (value) => (value === undefined ? undefined : structuredClone(value));

/** The largest thumbnail a map's card keeps (a data URL), well past the 320px images the studio makes. */
const MAX_THUMBNAIL = 256 * 1024;
const THUMBNAIL = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
/** A map's or settlement map's states as its card keeps them (FA4a; MapNotices.saved), by name. */
const CARD_STATES = Object.freeze(["stale", "older", "leftOut", "pinGone", "noRun"]);
/** What could be done on a map as its card keeps it (FA4a): an offer's kind, with a count where it has one. */
const CARD_OFFERS = Object.freeze(["terrain", "pins", "cultures"]);
/** A card's states read safely: the known names, each once, in CARD_STATES' order; null when not a list. */
const statesOf = (value) => (Array.isArray(value) ? CARD_STATES.filter((state) => value.includes(state)) : null);
/** A card's offers read safely: the known kinds, each once, a count kept where it is a whole number. */
const offersOf = (value) => {
    if (!Array.isArray(value)) return null;
    return CARD_OFFERS.map((kind) => value.find((offer) => offer?.kind === kind))
        .filter(Boolean)
        .map((offer) => (Number.isInteger(offer.count) && offer.count >= 1 && offer.count <= MAX_PEOPLE ? { kind: offer.kind, count: offer.count } : { kind: offer.kind }));
};

export class WorldRecord {
    /** The map types a world's record keeps, in their listed order (see useTypes). */
    static #types = MAP_ORDER;

    /**
     * The map types a world's record keeps, in order: MAP_ORDER, or the World studio's registered
     * map kinds' (FA4b; MapKinds.use hands them over), so a type registered there is kept as these
     * are. A type not among them is left out (one a newer version made).
     * @param {string[]|null} types - Null for MAP_ORDER.
     */
    static useTypes(types) {
        WorldRecord.#types = Object.freeze([...(types ?? MAP_ORDER)]);
    }

    /** A new world's pin icons: the built-ins only, none hidden. */
    /**
     * What Worlds shows of a map, kept on its entry in the world's `maps` (S0 step 3b): its
     * thumbnail (a small image drawn at each save), whether it has a run, and whether an older
     * generator made it. A Surface map's card also keeps the hash of the digest it gives
     * (`digest`), and a Geology map's the hash of the digest it was made from (`madeFrom`), so
     * whether the Geology map is out of date is known without loading either map. Read safely: a
     * field that is not one is left out.
     * @param {*} card
     * A Surface map's card keeps, too, whether its run was Out of date when saved (`edited`) and
     * whether its older terrain rules were on offer (`terrain`; FA3). Since FA4a every map card keeps
     * its states and offers as the notice block said them at the save (`states`, `offers`; see
     * cardStates), so Worlds shows what the overview showed; FA3's fields are read for a card saved
     * before.
     * @returns {{thumbnail?: string, run?: boolean, older?: boolean, edited?: boolean, terrain?: boolean, states?: string[], offers?: object[], digest?: string, madeFrom?: string}}
     */
    static mapCard(card) {
        const out = {};
        if (!card || typeof card !== "object") return out;
        if (typeof card.thumbnail === "string" && card.thumbnail.length <= MAX_THUMBNAIL && THUMBNAIL.test(card.thumbnail)) out.thumbnail = card.thumbnail;
        if (typeof card.run === "boolean") out.run = card.run;
        if (typeof card.older === "boolean") out.older = card.older;
        if (typeof card.edited === "boolean") out.edited = card.edited;
        if (typeof card.terrain === "boolean") out.terrain = card.terrain;
        const states = statesOf(card.states);
        if (states) out.states = states;
        const offers = offersOf(card.offers);
        if (offers) out.offers = offers;
        // The map's revision and last changed save, as its record has them (shown in Worlds)
        if (Number.isInteger(card.revision) && card.revision >= 1) out.revision = card.revision;
        if (Sanitize.date(card.savedAt)) out.savedAt = card.savedAt;
        if (Sanitize.isHash(card.digest)) out.digest = card.digest;
        if (Sanitize.isHash(card.madeFrom)) out.madeFrom = card.madeFrom;
        // An Underground map's number, its name (when given) and its band (Sub B2a2)
        if (Number.isInteger(card.number) && card.number >= 1 && card.number <= MAX_UNDERGROUND) out.number = card.number;
        if (typeof card.name === "string" && card.name.trim()) out.name = card.name.trim().slice(0, MAX_MAP_NAME);
        const band = WorldRecord.band(card.band);
        if (band) out.band = band;
        // The Aerial map's band of height (Layers 4)
        const sky = WorldRecord.skyBand(card.sky);
        if (sky) out.sky = sky;
        return out;
    }

    /**
     * A band read safely (see BAND_LIMITS), its depths kept to the metre, or null when it is not one.
     * @param {*} band
     * @returns {{top: number, bottom: number}|null}
     */
    static band(band) {
        if (!band || typeof band !== "object") return null;
        const top = Math.round(Number(band.top) * 1000) / 1000;
        const bottom = Math.round(Number(band.bottom) * 1000) / 1000;
        if (!Number.isFinite(top) || !Number.isFinite(bottom)) return null;
        // A thousandth's slack, so a band entered at the limits in another unit still reads
        const slack = 1e-3;
        if (top < BAND_LIMITS.TOP_KM - slack || bottom > BAND_LIMITS.BOTTOM_KM + slack || bottom - top < BAND_LIMITS.MIN_KM - slack) return null;
        return { top, bottom };
    }

    /**
     * The Aerial map's band read safely (see SKY_LIMITS), its heights kept to the metre, or null
     * when it is not one: `base` (where its ground is measured from) and `top`, in km above the datum.
     * @param {*} band
     * @returns {{base: number, top: number}|null}
     */
    static skyBand(band) {
        if (!band || typeof band !== "object") return null;
        const base = Math.round(Number(band.base) * 1000) / 1000;
        const top = Math.round(Number(band.top) * 1000) / 1000;
        if (!Number.isFinite(base) || !Number.isFinite(top)) return null;
        const slack = 1e-3;
        if (base < SKY_LIMITS.BASE_KM - slack || base > SKY_LIMITS.MAX_BASE_KM + slack || top > SKY_LIMITS.TOP_KM + slack || top - base < SKY_LIMITS.MIN_KM - slack) return null;
        return { base, top };
    }

    /**
     * Whether two bands overlap (touching is not overlapping: one may start where another ends).
     * @param {{top: number, bottom: number}} a
     * @param {{top: number, bottom: number}} b
     * @returns {boolean}
     */
    static bandsOverlap(a, b) {
        return a.top < b.bottom - 1e-6 && b.top < a.bottom - 1e-6;
    }

    /**
     * The free depths between bands (Sub B2a2b1, the depth gauge): every gap between the limits
     * (BAND_LIMITS) that no band takes, top first, each saying whether a band fits in it (at least
     * BAND_LIMITS.MIN_KM thick). Bands touching leave no gap between them.
     * @param {{top: number, bottom: number}[]} bands - The bands taken.
     * @returns {{top: number, bottom: number, usable: boolean}[]}
     */
    static freeBands(bands) {
        const taken = (bands ?? []).filter(Boolean).map((band) => ({ top: Number(band.top), bottom: Number(band.bottom) })).sort((a, b) => a.top - b.top);
        const gaps = [];
        const metre = (value) => Math.round(value * 1000) / 1000;
        let at = BAND_LIMITS.TOP_KM;
        const close = (to) => {
            if (to - at > 1e-6) gaps.push({ top: metre(at), bottom: metre(to), usable: to - at >= BAND_LIMITS.MIN_KM - 1e-6 });
        };
        for (const band of taken) {
            close(Math.min(band.top, BAND_LIMITS.BOTTOM_KM));
            at = Math.max(at, band.bottom);
        }
        close(BAND_LIMITS.BOTTOM_KM);
        return gaps;
    }

    /**
     * Whether a world's Geology map is out of date: the digest its Surface map gave when last saved
     * differs from the one the Geology map was made from. False when either is not known (a world
     * saved before it had a Geology map, or one whose Surface map is not made yet).
     * @param {object} world
     * @returns {boolean}
     */
    static geologyStale(world) {
        const maps = Array.isArray(world?.maps) ? world.maps : [];
        return maps.some((map) => map?.type === MAP_TYPES.GEOLOGY && cardStale(maps, map));
    }

    /**
     * Whether any of a world's Underground maps is out of date: made from a digest the Surface map
     * no longer gives (see mapStale). A held regional world's are carried from its parent, so
     * their cards name no digest and they never are.
     * @param {object} world
     * @returns {boolean}
     */
    static undergroundStale(world) {
        const maps = Array.isArray(world?.maps) ? world.maps : [];
        return maps.some((map) => map?.type === MAP_TYPES.UNDERGROUND && cardStale(maps, map));
    }

    /**
     * Whether one of a world's maps, by id, is out of date by its card: a map made from the Surface
     * map's digest (the Geology map, an Underground map) whose digest has moved on since (Sub B2a1: marks by map).
     * False for a map that isn't made from the digest, and when either digest is not known.
     * @param {object} world
     * @param {string} mapId
     * @returns {boolean}
     */
    static mapStale(world, mapId) {
        const maps = Array.isArray(world?.maps) ? world.maps : [];
        const map = mapId ? maps.find((each) => each?.id === mapId) : null;
        return !!map && cardStale(maps, map);
    }

    /**
     * A map's id in its open world (Sub B2a1): its saved id, or, until its first save, its type,
     * which names it while a world holds one of that type (SINGLE_TYPES). A saved id is never a
     * type's name, so the two never meet.
     * @param {string} type
     * @param {string|null} [savedId]
     * @returns {string}
     */
    static openId(type, savedId = null) {
        return savedId || type;
    }

    /**
     * Whether a reference to a map (an id the studio gave it, see openId) names a map: by its id,
     * or, for a type a world holds once, by its type, as it was named before its first save (so a
     * card chosen before a save is still found after it).
     * @param {string} ref
     * @param {{id?: string|null, type: string}} map
     * @returns {boolean}
     */
    static names(ref, map) {
        return !!ref && !!map && (ref === WorldRecord.openId(map.type, map.id) || (SINGLE_TYPES.has(map.type) && ref === map.type));
    }

    /**
     * A world's datum (an absolute height, see the class comment), or null when it has none yet or
     * the value is damaged.
     * @param {object} world
     * @returns {number|null}
     */
    static datumOf(world) {
        return Number.isFinite(world?.datum) ? world.datum : null;
    }

    /**
     * A world's maps in their listed order (MAP_ORDER by type, or the registered types', see
     * useTypes; maps of one type in the order the record keeps them), each once by id, and a type a
     * world holds once (SINGLE_TYPES) only once; a type this version doesn't know is left out.
     * @param {object} world
     * @returns {object[]}
     */
    static orderedMaps(world) {
        const maps = Array.isArray(world?.maps) ? world.maps : [];
        const seen = new Set();
        const listed = [];
        for (const type of WorldRecord.#types) {
            const ofType = maps.filter((map) => map?.type === type);
            // Underground maps by depth, the top band first, then by number (Sub B2a2)
            if (type === MAP_TYPES.UNDERGROUND) ofType.sort(byDepth);
            for (const map of ofType) {
                if (map.id && seen.has(map.id)) continue;
                if (map.id) seen.add(map.id);
                listed.push(map);
                if (SINGLE_TYPES.has(type)) break;
            }
        }
        return listed;
    }

    /**
     * What a world keeps of each of its settlement maps (L-surface), on its record's `settlements`:
     * enough to list it (its name, its pin's tier and people), to find its pin and the map it was
     * made from, and to tell whether it is Out of date without loading it (its input's
     * fingerprint by part, and the parts that differed at the last save). Read safely: a field
     * that is not one is left out, and a card without a usable id is null.
     * @param {*} card
     * @returns {object|null}
     */
    static settlementCard(card) {
        if (!card || typeof card !== "object" || !ID.test(card.id ?? "")) return null;
        const out = { id: card.id };
        if (ID.test(card.pinId ?? "")) out.pinId = card.pinId;
        if (ID.test(card.sourceMapId ?? "")) out.sourceMapId = card.sourceMapId;
        // The type of map its pin is on (L-under b), absent for the Surface map's
        if (SOURCE_TYPE.test(card.sourceType ?? "") && card.sourceType !== "surface") out.sourceType = card.sourceType;
        if (typeof card.name === "string") out.name = card.name.trim().slice(0, MAX_NAME);
        if (typeof card.tier === "string" && /^[A-Za-z]{1,40}$/.test(card.tier)) out.tier = card.tier;
        if (Number.isFinite(card.people) && card.people >= 0) out.people = Math.min(MAX_PEOPLE, Math.round(card.people));
        if (card.parts && typeof card.parts === "object" && !Array.isArray(card.parts)) {
            const parts = {};
            for (const part of SETTLEMENT_PARTS) if (PRINT.test(card.parts[part] ?? "")) parts[part] = card.parts[part];
            if (Object.keys(parts).length) out.parts = parts;
        }
        if (Array.isArray(card.stale)) out.stale = SETTLEMENT_PARTS.filter((part) => card.stale.includes(part));
        // Its states as the notice block said them at the save (FA4a): Out of date, Older rules, Pin gone
        const states = statesOf(card.states);
        if (states) out.states = states.filter((state) => state !== "leftOut" && state !== "noRun");
        if (card.supply && typeof card.supply === "object" && !Array.isArray(card.supply)) {
            const supply = {};
            for (const [figure, most] of Object.entries(SETTLEMENT_SUPPLY)) if (Number.isFinite(card.supply[figure]) && card.supply[figure] >= 0 && card.supply[figure] <= most) supply[figure] = card.supply[figure];
            if (Object.keys(supply).length) out.supply = supply;
        }
        if (Number.isInteger(card.revision) && card.revision >= 1) out.revision = card.revision;
        if (Sanitize.date(card.savedAt)) out.savedAt = card.savedAt;
        // The settlement engine's revision that kept it (FA2), absent on a card saved before
        if (Number.isInteger(card.engineRevision) && card.engineRevision >= 1) out.engineRevision = card.engineRevision;
        return out;
    }

    /**
     * The maps a link may join in a world (Sub B2b3): its Surface map, its Underground maps from
     * the top band down, each with the map above and below it, and its Aerial map (Layers 4).
     * @param {object} world - A world record, or anything with its `maps`.
     * @returns {{surface: string|null, bands: string[], aerial: string|null}} The map ids.
     */
    static linkMaps(world) {
        const maps = world?.maps ?? [];
        const surface = maps.find((map) => map.type === MAP_TYPES.SURFACE)?.id ?? null;
        const bands = maps
            .filter((map) => map.type === MAP_TYPES.UNDERGROUND && WorldRecord.band(map.band))
            .sort((a, b) => a.band.top - b.band.top)
            .map((map) => map.id);
        const aerial = maps.find((map) => map.type === MAP_TYPES.AERIAL)?.id ?? null;
        return { surface, bands, aerial };
    }

    /**
     * Whether a link of a kind may join two maps (plan §2.3): a cave mouth the Surface map (upper)
     * and the top band (lower); a shaft a band (upper) and the band right below it (lower); a sky
     * anchor or a landing the Aerial map (upper) and the Surface map (lower).
     * @param {string} kind
     * @param {string} upper
     * @param {string} lower
     * @param {{surface: string|null, bands: string[]}} maps - See linkMaps.
     * @returns {boolean}
     */
    static linkJoins(kind, upper, lower, maps) {
        if (kind === LINK_KINDS.CAVE_MOUTH) return !!maps.surface && upper === maps.surface && lower === maps.bands[0];
        if (kind === LINK_KINDS.SHAFT) {
            const at = maps.bands.indexOf(upper);
            return at >= 0 && maps.bands[at + 1] === lower;
        }
        if (kind === LINK_KINDS.SKY_ANCHOR || kind === LINK_KINDS.LANDING) return !!maps.aerial && !!maps.surface && upper === maps.aerial && lower === maps.surface;
        return false;
    }

    /**
     * A link read safely (Sub B2b3; plan §2.3), or null when it is not one: its kind and the maps
     * it joins by the rules (linkJoins), its point finite and, given the world's size, inside it,
     * its words plain text, its reading's numbers bounded and names plain, `generated` as the
     * module's other generated records.
     * @param {*} raw
     * @param {{surface: string|null, bands: string[]}} maps - See linkMaps.
     * @param {{width: number, height: number}|null} [root] - The world's root size in pixels, when known.
     * @returns {object|null}
     */
    static link(raw, maps, root = null) {
        if (!raw || typeof raw !== "object" || !LINK_ID.test(raw.id ?? "")) return null;
        if (!Object.values(LINK_KINDS).includes(raw.kind)) return null;
        const x = Number(raw.x);
        const y = Number(raw.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) return null;
        if (root && (x > root.width || y > root.height)) return null;
        if (typeof raw.upper !== "string" || typeof raw.lower !== "string" || !WorldRecord.linkJoins(raw.kind, raw.upper, raw.lower, maps)) return null;
        const out = { id: raw.id, kind: raw.kind, x: Math.round(x * 16) / 16, y: Math.round(y * 16) / 16, upper: raw.upper, lower: raw.lower };
        const name = plain(raw.name, LINK_LIMITS.NAME);
        if (name) out.name = name;
        const description = plain(raw.description, LINK_LIMITS.DESCRIPTION);
        if (description) out.description = description;
        // Who sees it (Sub B2b3b): GM only or hidden kept, everyone (the default) left out
        if (raw.visibility === "gm" || raw.visibility === "none") out.visibility = raw.visibility;
        // A settlement at each end (Layers 2.5b): kept only when ticked, and only `true` is a tick
        if (raw.seat === true) out.seat = true;
        // The place a run's gate leads to (B3b): its pin's id on the lower map, else none
        out.place = typeof raw.place === "string" && LINK_ID.test(raw.place) ? raw.place : null;
        // A cave mouth's and a sky anchor's reading of the surface where it stands (Layers 4)
        const reading = raw.kind === LINK_KINDS.CAVE_MOUTH || raw.kind === LINK_KINDS.SKY_ANCHOR ? WorldRecord.#linkReading(raw.reading) : null;
        out.reading = reading;
        const generated = raw.generated;
        out.generated =
            generated && typeof generated === "object" && generated.kind === "link" && typeof generated.key === "string" && LINK_ID.test(generated.key)
                ? { kind: "link", key: generated.key, edited: generated.edited === true, locked: generated.locked === true }
                : null;
        return out;
    }

    /** A cave mouth's reading of the surface above it, read safely, or null. */
    static #linkReading(raw) {
        if (!raw || typeof raw !== "object" || !Sanitize.isHash(raw.digest)) return null;
        const number = (value, low, high) => (Number.isFinite(Number(value)) ? Math.min(high, Math.max(low, Number(value))) : null);
        const out = {
            digest: raw.digest,
            height: number(raw.height, -20000, 20000),
            slope: number(raw.slope, 0, 90),
            land: ["land", "sea", "lake"].includes(raw.land) ? raw.land : "land",
            faces: number(raw.faces, 0, 360),
            road: plain(raw.road, LINK_LIMITS.ROAD) || null,
            nearest: (Array.isArray(raw.nearest) ? raw.nearest : [])
                .slice(0, LINK_LIMITS.NEAREST)
                .map((place) => ({ name: plain(place?.name, LINK_LIMITS.NAME), km: number(place?.km, 0, 1e5), bearing: number(place?.bearing, 0, 360) }))
                .filter((place) => place.name && place.km !== null),
            culture: plain(raw.culture, LINK_LIMITS.CULTURE) || null,
        };
        if (Sanitize.date(raw.at)) out.at = raw.at;
        return out;
    }

    /**
     * A world's links read safely (Sub B2b3): each through link, each id once, at most
     * LINK_LIMITS.MAX. A link that breaks a rule is dropped alone, as a card is.
     * @param {object} world - Its maps decide what a link may join.
     * @param {*} [links] - The links to read (the world's own when left out).
     * @param {{width: number, height: number}|null} [root]
     * @returns {object[]}
     */
    static validLinks(world, links = world?.links, root = null) {
        const maps = WorldRecord.linkMaps(world);
        const seen = new Set();
        const out = [];
        for (const raw of Array.isArray(links) ? links : []) {
            if (out.length >= LINK_LIMITS.MAX) break;
            const link = WorldRecord.link(raw, maps, root);
            if (!link || seen.has(link.id)) continue;
            seen.add(link.id);
            out.push(link);
        }
        return out;
    }

    /**
     * The ids of the generated links the reader deleted (Sub B2b3), so the generator never places
     * them again (as an Underground map's `removed` caverns): each a link id, once, at most
     * LINK_LIMITS.MAX. A generated link's id starts with its kind's letter: a cave mouth's "m", a
     * shaft's "s", a sky anchor's "a" and a run's gate's "g" (WorldLinks.generate).
     */
    static removedLinks(ids) {
        return [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && LINK_ID.test(id) && /^[msag]/.test(id)))].slice(0, LINK_LIMITS.MAX);
    }

    /** The links with one end on a map. */
    static linksOf(links, mapId) {
        return (Array.isArray(links) ? links : []).filter((link) => link.upper === mapId || link.lower === mapId);
    }

    /** The links with neither end on a map (a map removed takes its links). */
    static withoutMap(links, mapId) {
        return (Array.isArray(links) ? links : []).filter((link) => link.upper !== mapId && link.lower !== mapId);
    }

    /** A world's settlement map cards, read safely (each once). */
    static settlementCards(world) {
        const seen = new Set();
        const cards = [];
        for (const raw of Array.isArray(world?.settlements) ? world.settlements : []) {
            const card = WorldRecord.settlementCard(raw);
            if (!card || seen.has(card.id)) continue;
            seen.add(card.id);
            cards.push(card);
        }
        return cards;
    }

    /**
     * A world's state marks, as Worlds shows them (one set everywhere), every one it carries, those
     * that need doing first (FA3): `runEdited` (its Surface map's run Out of date when it was saved),
     * `older` (its Surface map made with an older generator),
     * `geologyStale` (its Geology map out of date), `undergroundStale` (one of its Underground maps
     * out of date, Sub B2a2), and, given every world, `stale` (a held
     * regional world Out of date, see RegionalRecord.staleness), then `held` (a regional world
     * reading its parent's settings), a fact. A Surface map with no run yet is not a mark: nothing
     * is behind, and the card says it as a fact (see noRun).
     * @param {object} world
     * @param {function(string): (object|null)} [byId] - Any world record by id (no `stale` without it).
     * @returns {string[]}
     */
    static marks(world, byId = null) {
        const surface = (world?.maps ?? []).find((map) => map.type === MAP_TYPES.SURFACE);
        const marks = [];
        if (byId && RegionalRecord.staleness(world, byId).length) marks.push("stale");
        // Its run Out of date and an older generator: each matters to a map it has run on
        if (surface?.edited && surface.run !== false) marks.push("runEdited");
        if (surface?.older && surface.run !== false) marks.push("older");
        if (WorldRecord.geologyStale(world)) marks.push("geologyStale");
        // Any of its Underground maps behind the Surface map (Sub B2a2), counted once for the world
        if (WorldRecord.undergroundStale(world)) marks.push("undergroundStale");
        if (world?.held) marks.push("held");
        return marks;
    }

    /**
     * A map card's states and offers as saved (FA4a): its own `states` and `offers`, or, for a card
     * saved before, what FA3's fields tell (the Surface map's `run`, `edited`, `older` and `terrain`;
     * a Geology or Underground map made from a surface digest it is behind). A held regional world's
     * Surface map has no states of its own (its runs are its parent's).
     * @param {object} world
     * @param {object} map - One of its map cards.
     * @returns {{states: string[], offers: object[]}}
     */
    static cardStates(world, map) {
        const card = WorldRecord.mapCard(map);
        if (card.states || card.offers) return { states: card.states ?? [], offers: card.offers ?? [] };
        const states = [];
        const maps = Array.isArray(world?.maps) ? world.maps : [];
        if (map?.type === MAP_TYPES.SURFACE) {
            if (world?.held) return { states, offers: [] };
            if (card.run === false) states.push("noRun");
            else {
                if (card.edited) states.push("stale");
                if (card.older) states.push("older");
            }
            return { states, offers: card.terrain ? [{ kind: "terrain" }] : [] };
        }
        if (cardStale(maps, map)) states.push("stale");
        return { states, offers: [] };
    }

    /**
     * A settlement card's states as saved (FA4a), or, for a card saved before, Out of date where
     * parts differed at the save (`stale`).
     * @param {object} card
     * @returns {string[]}
     */
    static settlementStates(card) {
        const read = WorldRecord.settlementCard(card);
        if (!read) return [];
        if (read.states) return read.states;
        return read.stale?.length ? ["stale"] : [];
    }

    /**
     * Whether a world's Surface map has no run yet (a held regional world reads its parent's, so
     * it never says so): a fact Worlds shows quietly on the world's line, not a mark.
     * @param {object} world
     * @returns {boolean}
     */
    static noRun(world) {
        const surface = (world?.maps ?? []).find((map) => map.type === MAP_TYPES.SURFACE);
        return !!surface && surface.run === false && !world?.held;
    }

    static emptyIcons() {
        return { custom: [], disabled: [] };
    }

    /**
     * A new world record.
     * @param {object} fields
     * @param {string} fields.id
     * @param {string} fields.name
     * @param {object} [fields.settings]
     * @param {Array<{id: string, type: string}>} [fields.maps]
     * @param {string|null} [fields.parentWorldId]
     * @param {boolean} [fields.held]
     * @returns {object}
     */
    static create({ id, name, settings = {}, maps = [], parentWorldId = null, held = false }) {
        return {
            id,
            name,
            formatVersion: WORLD_FORMAT,
            settings: { icons: WorldRecord.emptyIcons(), ...copy(settings) },
            settingsRevision: 1,
            settingsSavedAt: null,
            // Each map's card (what Worlds shows of it) as checked, with its id and type
            maps: maps.map((map) => ({ ...WorldRecord.mapCard(map), id: map.id, type: map.type })),
            settlements: [],
            parentWorldId,
            held: held === true,
            regional: null,
            datum: null,
        };
    }

    /** The format a record was written in: absent or not a whole number reads as before v5 (0). */
    static formatOf(record) {
        return Number.isInteger(record?.formatVersion) && record.formatVersion > 0 ? record.formatVersion : 0;
    }

    /**
     * The world a held world's settings come from: the first world above it that is not held,
     * however far up (itself when it is not held). A parent no longer saved ends the climb, as does
     * a loop, which only a damaged store could hold.
     * @param {object} world
     * @param {(id: string) => object|null} byId
     * @returns {object}
     */
    static settingsSource(world, byId) {
        let source = world;
        const seen = new Set([world?.id]);
        while (source?.held && source.parentWorldId) {
            const parent = byId(source.parentWorldId);
            if (!parent || seen.has(parent.id)) break;
            seen.add(parent.id);
            source = parent;
        }
        return source;
    }

    /**
     * The settings a world reads: its own, or, while held, its own World setup with every other
     * group from the world its settings come from.
     * @param {object} world
     * @param {(id: string) => object|null} byId
     * @returns {object}
     */
    static effectiveSettings(world, byId) {
        const source = WorldRecord.settingsSource(world, byId);
        if (source === world || !source) return copy(world?.settings ?? {});
        return WorldRecord.linked(world.settings, source.settings);
    }

    /**
     * A held regional world's own World setup as a save keeps it: the setup it was given, but for
     * the unit's fields (read from the world above it while held), which keep the world's own.
     * @param {object} given - The setup the studio saves (its unit the linked one).
     * @param {object|null} stored - The world's own setup as last saved.
     * @returns {object}
     */
    static ownSetup(given, stored) {
        const setup = copy(given ?? {});
        for (const field of LINKED_SETUP_FIELDS) {
            if (stored && Object.hasOwn(stored, field)) setup[field] = copy(stored[field]);
            else delete setup[field];
        }
        return setup;
    }

    /**
     * A held regional world's settings: its own World setup (but for the unit, the world above
     * it's; see LINKED_SETUP_FIELDS), every other group from `source`.
     * @param {object} own
     * @param {object} source
     * @returns {object}
     */
    static linked(own, source) {
        const settings = { setup: copy(own?.setup ?? {}) };
        // The unit as the world above it has it, absent where it has none
        for (const field of LINKED_SETUP_FIELDS) {
            if (source?.setup && Object.hasOwn(source.setup, field)) settings.setup[field] = copy(source.setup[field]);
            else delete settings.setup[field];
        }
        for (const group of LINKED_GROUPS) settings[group] = copy(source?.[group] ?? (group === "icons" ? WorldRecord.emptyIcons() : {}));
        return settings;
    }

    /**
     * The groups in which two sets of settings differ.
     * @param {object} a
     * @param {object} b
     * @returns {string[]}
     */
    static changedGroups(a, b) {
        return WORLD_GROUPS.filter((group) => stableJson(a?.[group] ?? null) !== stableJson(b?.[group] ?? null));
    }
}

/**
 * Two Underground maps' cards in depth order: the shallower band's top first, then the lower
 * number; a card whose band can't be read goes last. Stable for equal cards.
 */
function byDepth(a, b) {
    const top = (card) => WorldRecord.band(card?.band)?.top ?? Number.POSITIVE_INFINITY;
    const number = (card) => (Number.isInteger(card?.number) ? card.number : Number.POSITIVE_INFINITY);
    return top(a) - top(b) || number(a) - number(b) || 0;
}

/** Whether a map made from the Surface map's digest has fallen behind it, by the two cards (see mapStale). */
function cardStale(maps, map) {
    if (!map || map.type === MAP_TYPES.SURFACE) return false;
    const surface = WorldRecord.mapCard(maps.find((each) => each?.type === MAP_TYPES.SURFACE));
    const card = WorldRecord.mapCard(map);
    return !!(surface.digest && card.madeFrom && surface.digest !== card.madeFrom);
}

/** JSON with every object's keys in order, so two equal values always compare equal. */
export function stableJson(value) {
    return JSON.stringify(value, (_key, node) => (node && typeof node === "object" && !Array.isArray(node) ? Object.fromEntries(Object.keys(node).sort().map((key) => [key, node[key]])) : node));
}
