import { platform } from "../../platform/index.js";
import { MAP_TYPES, SINGLE_TYPES, WorldRecord } from "./WorldRecord.js";
import { RegionalRecord } from "./RegionalRecord.js";
import { WorldAccess } from "./WorldAccess.js";

/**
 * The world records and their maps, over the platform's store (v5's family records; see
 * WorldRecord for the fields). Every studio's saving, listing, copying and deleting of worlds goes
 * through here, so the rules for revisions and for regional worlds are written once:
 *
 * - **Save** writes each map given and, if they changed, the world's settings. A map saved changed
 *   gets its `revision` raised by one and `savedAt` set; the settings saved changed raise
 *   `settingsRevision` and set `settingsSavedAt`. A held world writes only its own World setup:
 *   every other group is its parent's, read live.
 * - **Copy** (Save as, Duplicate) copies the world and its maps, not its regional worlds, which
 *   stay held by the original. A copy of a held world is held by the same parent.
 * - **Clone as new** copies a world as a world of its own: its settings are copied in as it reads
 *   them, and it is no longer held or cut from anything.
 * - **Delete** deletes the world and its maps. Its held regional worlds are moved up to its parent,
 *   still held, when it is held itself (they read the same settings); otherwise they are released
 *   as worlds of their own with a copy of the settings they read. Each keeps its own regional
 *   worlds under it. A regional world only cut from it (not held) loses the link.
 * - **Settlement maps** (the Local studio's, L-surface) are part of their world, not saved maps:
 *   the store keeps each beside its world (a page of its journal in Foundry), written and deleted
 *   one at a time, and the world's record keeps a card for each (WorldRecord.settlementCard). A
 *   copy, Save as and Clone as new take them along, each under a new id, made from the copy's
 *   Surface map; deleting a world deletes them.
 * - **Blobs** are kept with the map that names them (see blobsOf): a regional world's `cutBase`
 *   (see RegionalRecord) with its map, and the surface digest a Geology map was made from with the
 *   Geology map. Each save drops the blobs a map no longer names; a copy takes them along with its
 *   maps; Clone as new and a release drop the regional record, and its blobs with it.
 *
 * **One window per world (WL):** every write of an existing world checks WorldAccess first and
 * is refused (null or false, said in the console) when the world is open view only here or held
 * for editing elsewhere; deleting a world checks every world it rewrites too. Each write done is
 * told to the other tabs (WorldAccess.tell), so they read again what they show.
 *
 * The clock and the id maker can be replaced for tests.
 */
export class Worlds {
    /** Now, as saved times are written. */
    static now = () => new Date().toISOString();

    /** A new world's id (a Foundry id, so a world journal can be made with it). */
    static newWorldId = () => platform.utils.randomID();

    /** Every world record, by id. */
    static async all() {
        return new Map((await platform.store.listWorlds()).map((world) => [world.id, world]));
    }

    /**
     * Whether a write to these worlds is refused (see WorldAccess.refused), said in the console.
     * @param {Array<string|null|undefined>} worldIds
     * @param {string} what - The write, for the console.
     */
    static async refused(worldIds, what) {
        const refused = await WorldAccess.refused(worldIds);
        if (!refused.length) return false;
        console.warn(`FWMB | ${what} refused: open for editing in another tab or window, or view only here (${refused.join(", ")})`);
        return true;
    }

    /** A world record, or null. */
    static async get(id) {
        return id ? platform.store.loadWorld(id) : null;
    }

    /** The world a saved map belongs to, or null (a map saved before v5 and not yet migrated). */
    static async ofMap(mapId) {
        const meta = mapId ? await platform.store.loadMapMeta(mapId) : null;
        return meta?.worldId ? Worlds.get(meta.worldId) : null;
    }

    /** The id of a world's map of a type (its Surface map by default), or null. */
    static mapOf(world, type = MAP_TYPES.SURFACE) {
        return world?.maps?.find((map) => map.type === type)?.id ?? null;
    }

    /** The settings a world reads (its own, or, while held, linked; see WorldRecord). */
    static async settingsOf(world, byId = null) {
        const worlds = byId ?? (await Worlds.all());
        return WorldRecord.effectiveSettings(world, (id) => worlds.get(id) ?? null);
    }

    /**
     * Every world as a tree for Worlds: worlds with no parent (or whose parent is no longer
     * saved) at the top, each with the regional worlds cut from it, each level sorted by name.
     * @returns {Promise<Array<{id: string, name: string, mapId: string|null, parentId: string|null, held: boolean, children: Array}>>}
     */
    static async tree() {
        const worlds = await Worlds.all();
        const byId = (id) => worlds.get(id) ?? null;
        const nodes = new Map(
            [...worlds.values()].map((world) => {
                const surface = (world.maps ?? []).find((map) => map.type === MAP_TYPES.SURFACE) ?? null;
                const setup = world.settings?.setup ?? {};
                const entry = RegionalRecord.forMap(world.regional, Worlds.mapOf(world));
                return [
                    world.id,
                    {
                        id: world.id,
                        name: world.name || "",
                        mapId: Worlds.mapOf(world),
                        parentId: world.parentWorldId ?? null,
                        held: world.held === true,
                        maps: WorldRecord.orderedMaps(world).map((map) => ({ ...map })),
                        thumbnail: surface?.thumbnail ?? null,
                        marks: WorldRecord.marks(world, byId),
                        // A fact for the world's line, not a mark (nothing is behind)
                        noRun: WorldRecord.noRun(world),
                        // Why it is Out of date (RegionalRecord.staleness), and its zoom from its parent
                        stale: RegionalRecord.staleness(world, byId),
                        zoom: entry?.zoom ?? null,
                        // What Cut again… needs: the crop it was cut with, and whether v5 cut it
                        cropKnown: !!(entry?.crop?.parent && entry?.size),
                        migrated: world.regional?.migrated === true,
                        // World setup in brief, and when anything of the world was last saved changed
                        setup: { engine: typeof setup.engine === "string" ? setup.engine : null, seed: setup.seed ?? null, frame: setup.frame ?? null },
                        settingsSavedAt: world.settingsSavedAt ?? null,
                        // How many settlement maps it keeps (Worlds' family tree)
                        settlements: WorldRecord.settlementCards(world).length,
                        // Their cards, for what each needs as saved (FA4a: Worlds' notice block)
                        settlementCards: WorldRecord.settlementCards(world).map((card) => ({ ...card })),
                        children: [],
                    },
                ];
            }),
        );
        const roots = [];
        for (const node of nodes.values()) (nodes.get(node.parentId)?.children ?? roots).push(node);
        const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
        for (const node of nodes.values()) node.children.sort(byName);
        return roots.sort(byName);
    }

    /**
     * Saves a world and the maps given.
     *
     * @param {object} options
     * @param {object|null} options.world - The world as saved last, or null for a new one.
     * @param {string} options.name - The world's name (its maps are named after it).
     * @param {object} options.settings - The world's settings as they are now (for a held world,
     *     only its setup is written).
     * @param {Array<{id: string|null, type: string, title?: string, data: object, owners?: object, modelRun?: object|null, page?: object, changed: boolean, card?: object, blobs?: Array<{hash: string, bytes: Uint8Array}>}>} options.maps
     *     Each map, with `linkId` the id the world's links name it by in the open world (an
     *     unsaved map's open id; its `id` when left out), and `card` what Worlds shows of it (WorldRecord.mapCard: its thumbnail, whether
     *     it has a run, whether an older generator made it, its digests); left out keeps the
     *     world's. `blobs` are written with the map (only those it doesn't keep already); `page`
     *     is its readable page in Foundry's journal (`{name, html}`, see MapPages); a map handed
     *     none keeps the page it has (FA2, 12.2). `title` names its entry "{world}: {title}" (FA4b,
     *     see entryName); left out, the entry has the world's name alone. A map
     *     marked `carry` (FA4b: one left out, its file never read) is copied as the store holds it
     *     on Save as, its data, blobs and page under a new id, and otherwise left as it is.
     * @param {number|null} [options.datum] - The world's datum, kept the first time one is given:
     *     once set, it never moves (see WorldRecord).
     * @param {boolean} [options.asNew=false] - Save as a new world (Save as): a held world's copy is
     *     held by the same parent.
     * @param {object|null} [options.regional] - The held world's record as the open map changed it
     *     (its inherited strokes, see StrokeHistory); left out keeps the saved one.
     * @param {boolean} [options.settingsChanged] - Whether the settings changed since the world was
     *     opened, when the caller knows better than a comparison with the saved record can (a map's
     *     load fills in defaults the record never held, which are not a change of the user's).
     * @param {{saved?: Array<{record: object, card: object, page?: object}>, deleted?: string[], stale?: object|null, states?: object|null}} [options.settlements]
     *     The settlement maps kept or changed since the last save (each its record, its card and,
     *     for Foundry, its readable page `{name, html}`), and the ids of those deleted. The others
     *     are left as they are (Save as copies them).
     * @param {object[]} [options.links] - The world's links as they are now (Sub B2b3; see
     *     WorldRecord.link), each end by the id its map had before the save (an unsaved map's open
     *     id), turned to the map's saved id here; left out keeps the world's. Either way a link
     *     whose map is gone, or that breaks a rule, is dropped.
     * @param {string[]} [options.removedLinks] - The generated links the reader deleted, so the
     *     generator never places them again; left out keeps the world's.
     * @param {string[]} [options.removed] - The ids of maps removed from the world since it was
     *     saved (an Underground map's Remove…, Sub B2a2): dropped from its record and deleted from
     *     the store. A world's Surface map is never removed so; Save as leaves them behind.
     * @returns {Promise<{world: object, maps: Array<{id: string, type: string, from: string|null}>, settlements: Array<{from: string, id: string}>}|null>}
     *     The maps in the order given, each with its saved id and the id it was given (`from`).
     */
    static async save({ world, name, settings, maps, asNew = false, settingsChanged = undefined, regional = undefined, settlements = {}, datum = null, removed = [], links = undefined, removedLinks = undefined }) {
        const stamp = Worlds.now();
        const fresh = !world || asNew;
        if (!fresh && (await Worlds.refused([world.id], "Saving the world"))) return null;
        const record = fresh
            ? WorldRecord.create({ id: Worlds.newWorldId(), name, parentWorldId: world?.parentWorldId ?? null, held: world?.held === true })
            : structuredClone(world);
        if (fresh && world) record.regional = structuredClone(world.regional ?? null);
        // The maps removed since the last save: never the Surface map, and only maps the world holds
        const surfaceIds = new Set((record.maps ?? []).filter((map) => map.type === MAP_TYPES.SURFACE).map((map) => map.id));
        const dropped = new Set((Array.isArray(removed) ? removed : []).filter((id) => typeof id === "string" && !surfaceIds.has(id)));
        // Save as copies the maps given; a removed map goes with neither the copy nor its record
        if (dropped.size) record.maps = (record.maps ?? []).filter((map) => !dropped.has(map.id));
        if (regional !== undefined) record.regional = structuredClone(regional);
        record.name = name;
        record.datum = WorldRecord.datumOf(record) ?? (Number.isFinite(datum) ? datum : null);

        const stored = fresh ? null : world.settings;
        // A held world's unit is read from the world above it, so its own is kept as it was (see WorldRecord.ownSetup)
        const next = record.held ? { setup: fresh ? structuredClone(settings?.setup ?? {}) : WorldRecord.ownSetup(settings?.setup, stored?.setup ?? null) } : structuredClone(settings ?? {});
        const changed = settingsChanged ?? WorldRecord.changedGroups(stored, next).length > 0;
        if (fresh || changed) {
            if (!fresh) record.settingsRevision = (record.settingsRevision ?? 1) + 1;
            record.settingsSavedAt = stamp;
        }
        record.settings = next;

        const savedMaps = [];
        for (const map of maps) {
            if (map.carry) {
                const copied = fresh ? await Worlds.#carry(world, record, map, name, stamp) : null;
                if (copied) savedMaps.push(copied);
                continue;
            }
            const existingId = fresh ? null : map.id;
            const previous = existingId ? await platform.store.loadMapMeta(existingId) : null;
            const changed = !previous || map.changed === true;
            const meta = {
                worldId: record.id,
                mapType: map.type,
                revision: previous ? (previous.revision ?? 1) + (changed ? 1 : 0) : 1,
                savedAt: changed ? stamp : (previous.savedAt ?? null),
            };
            if (map.studio) meta.studio = map.studio;
            const saved = await platform.store.saveMapData(Worlds.entryName(name, map.title), map.data, existingId, { owners: map.owners ?? null, modelRun: map.modelRun, meta, page: map.page ?? null });
            if (!saved || !(await Worlds.#writeBlobs(saved.id, map.blobs))) return null;
            savedMaps.push({ id: saved.id, type: map.type, from: map.id ?? null, linkId: map.linkId ?? map.id ?? null, card: map.card ?? null, revision: meta.revision, savedAt: meta.savedAt });
        }
        if (fresh && record.regional) {
            // Save as: the copy's maps take their part of the record, and its blobs, under their new ids
            const renamed = new Map(savedMaps.filter((map) => map.from).map((map) => [map.from, map.id]));
            for (const [from, to] of renamed) await Worlds.#copyBlobs(record.regional, from, to);
            record.regional = RegionalRecord.remap(record.regional, renamed);
        }
        // Each map's card (WorldRecord.mapCard): as the save gives it, else as the world held it
        // (by id, Sub B2a1: a world may hold several maps of a type)
        record.maps = mergeMaps(record.maps, savedMaps.map(({ id, type, from, card, revision, savedAt }) => ({ ...WorldRecord.mapCard({ ...(card ?? heldEntry(record.maps, { id: from, type })), revision, savedAt }), id, type, from })));
        // The world's links (Sub B2b3), each end under its map's saved id, read against the maps
        // the world now holds: a removed map takes its links, and Save as carries them to the copy
        // (by the id the links name each map by in the open world: its `linkId`, else its id)
        const renamedMaps = new Map(savedMaps.filter((map) => map.linkId).map((map) => [map.linkId, map.id]));
        const linkSource = links !== undefined ? links : (record.links ?? []);
        record.links = WorldRecord.validLinks(
            record,
            (Array.isArray(linkSource) ? linkSource : []).map((link) => ({ ...link, upper: renamedMaps.get(link?.upper) ?? link?.upper, lower: renamedMaps.get(link?.lower) ?? link?.lower })),
        );
        // Absent until the world has one, so a world without links saves as it did (the round trip)
        if (!record.links.length) delete record.links;
        if (removedLinks !== undefined || record.removedLinks) record.removedLinks = WorldRecord.removedLinks(removedLinks ?? record.removedLinks);
        if (!record.removedLinks?.length) delete record.removedLinks;
        // With the cards in place, so a Geology map keeps the digest its card names
        for (const map of savedMaps) await Worlds.#keepBlobs(record, map.id);

        // The settlement maps: those changed written, those deleted dropped; Save as copies the rest
        const surfaceId = savedMaps.find((map) => map.type === MAP_TYPES.SURFACE)?.id ?? Worlds.mapOf(record);
        const fromSurface = new Map(savedMaps.filter((map) => map.from).map((map) => [map.from, map.id]));
        const plan = await Worlds.#settlementPlan({ world, fresh, settlements, surfaceId, fromSurface, stamp });
        record.settlements = plan.cards;

        if (!(await platform.store.saveWorld(record))) return null;
        // Once the record no longer names them, so a failed save never leaves it naming a map deleted
        if (!fresh) for (const id of dropped) if (!savedMaps.some((map) => map.id === id)) await platform.store.deleteSavedMap(id);
        for (const { record: entry, page } of plan.writes) if (!(await platform.store.saveSettlementMap(record.id, entry, page))) return null;
        if (!fresh) for (const id of plan.deletes) await platform.store.deleteSettlementMap(record.id, id);
        WorldAccess.tell(fresh ? "created" : "saved", record.id);
        // Each map saved in the order given, with the id it had before (null for its first save)
        return { world: record, maps: savedMaps.map(({ id, type, from }) => ({ id, type, from })), settlements: plan.ids };
    }

    /**
     * What a save does to a world's settlement maps: the cards the record keeps, the records to
     * write (with their pages) and the ids to delete, and each map's id before and after (Save as
     * gives every one a new id). A record made from the world's Surface map follows it to its id.
     */
    static async #settlementPlan({ world, fresh, settlements, surfaceId, fromSurface, stamp }) {
        const saved = (settlements.saved ?? []).filter((entry) => entry?.record?.id);
        const deleted = new Set(settlements.deleted ?? []);
        // What is Out of date at this save, by id (null leaves each card's as it was): kept on the
        // cards for a held regional world's form, which cannot work it out
        const stale = settlements.stale && typeof settlements.stale === "object" ? settlements.stale : null;
        // Each one's states as the notice block said them at this save (FA4a, §10, 3), by id
        const states = settlements.states && typeof settlements.states === "object" ? settlements.states : null;
        const withStates = (card) => (states && Array.isArray(states[card.id]) ? { ...card, states: [...states[card.id]] } : card);
        const withStale = (card) => withStates(stale && Array.isArray(stale[card.id]) ? { ...card, stale: [...stale[card.id]] } : card);
        const changed = new Map(saved.map((entry) => [entry.record.id, entry]));
        const sourceOf = (id) => (id && fromSurface.has(id) ? fromSurface.get(id) : (id ?? surfaceId));
        const cards = [];
        const writes = [];
        const ids = [];
        const asCopy = fresh && !!world;
        const put = (entry, { revision, savedAt }) => {
            const id = asCopy ? Worlds.newSettlementId() : entry.record.id;
            const record = { ...structuredClone(entry.record), id, sourceMapId: sourceOf(entry.record.sourceMapId), revision, savedAt };
            const card = WorldRecord.settlementCard(withStale({ ...entry.card, id: entry.record.id, pinId: record.pinId, sourceMapId: record.sourceMapId, name: record.name, revision, savedAt }));
            if (card) card.id = id;
            if (!card) return;
            cards.push(card);
            writes.push({ record, page: entry.page ?? {} });
            ids.push({ from: entry.record.id, id });
        };
        // Those the world keeps already, in their order: changed ones written, the rest kept (or copied by Save as)
        const kept = world ? WorldRecord.settlementCards(world) : [];
        for (const card of kept) {
            if (deleted.has(card.id)) continue;
            const entry = changed.get(card.id);
            if (entry) {
                put(entry, { revision: asCopy ? 1 : (card.revision ?? 1) + 1, savedAt: stamp });
                changed.delete(card.id);
            } else if (asCopy) {
                const stored = await platform.store.loadSettlementMap(world.id, card.id);
                if (stored) put({ record: stored, card, page: (await Worlds.pageOf?.(stored)) ?? {} }, { revision: 1, savedAt: stamp });
            } else cards.push(WorldRecord.settlementCard(withStale(card)) ?? card);
        }
        // Then those new since the last save
        for (const entry of changed.values()) if (!deleted.has(entry.record.id)) put(entry, { revision: 1, savedAt: stamp });
        return { cards, writes, deletes: [...deleted].filter((id) => kept.some((card) => card.id === id)), ids };
    }

    /** A new settlement map's id. */
    static newSettlementId = () => platform.utils.randomID();

    /**
     * A settlement map's readable page as the Local studio writes it (Foundry keeps it in the
     * world's journal), for a copy made without the studio open; set by the Local studio as the
     * hosts start (its prepare). Absent, a copy's page has its record alone.
     * @type {((record: object) => Promise<{name: string, html: string}>)|null}
     */
    static pageOf = null;

    /**
     * A map's title from its card (its type's, or an Underground map's own name), which names its
     * journal entry (see entryName) when a world is renamed or copied without the studio open; set
     * by the World studio as the hosts start (FA4b). Absent, an entry has its world's name alone.
     * @type {((card: object) => (string|null))|null}
     */
    static titleOf = null;

    /**
     * A map's journal entry's name (FA4b, §10 question 4): "{world}: {map}", or the world's name
     * alone for a map without a title.
     * @param {string} world - The world's name.
     * @param {string|null} [title] - The map's title.
     * @returns {string}
     */
    static entryName(world, title) {
        return title ? platform.i18n.format("FILRODENSWMB.UI.MapEntryName", { world, map: title }) : world;
    }

    /** The entry name of one of a world's maps, by its card (see titleOf). */
    static #entryOf(name, card) {
        return Worlds.entryName(name, Worlds.titleOf?.(card) ?? null);
    }

    /**
     * Names each of a world's maps' journal entries for the world and the map (see entryName),
     * without saving the maps: after a rename, and for a world just made from an import.
     * @param {object} world - The world record.
     */
    static async nameEntries(world) {
        for (const map of world?.maps ?? []) await platform.store.renameSavedMap(map.id, Worlds.#entryOf(world.name, map));
    }

    /** Copies a world's settlement maps into another world, each under a new id, made from `surfaceId`. */
    /** A world's links for its copy (Sub B2b3): each end under its map's new id, read against the copy's maps. */
    static #remapLinks(copy, links, renamed) {
        const moved = (Array.isArray(links) ? links : []).map((link) => ({ ...link, upper: renamed.get(link?.upper) ?? link?.upper, lower: renamed.get(link?.lower) ?? link?.lower }));
        return WorldRecord.validLinks(copy, moved);
    }

    static async #copySettlements(from, to, surfaceId) {
        const cards = [];
        const stamp = Worlds.now();
        for (const card of WorldRecord.settlementCards(from)) {
            const stored = await platform.store.loadSettlementMap(from.id, card.id);
            if (!stored) continue;
            const id = Worlds.newSettlementId();
            const record = { ...stored, id, sourceMapId: surfaceId ?? stored.sourceMapId ?? null, revision: 1, savedAt: stamp };
            if (!(await platform.store.saveSettlementMap(to.id, record, (await Worlds.pageOf?.(record)) ?? {}))) continue;
            const copy = WorldRecord.settlementCard({ ...card, id, sourceMapId: record.sourceMapId, revision: 1, savedAt: stamp });
            if (copy) cards.push(copy);
        }
        return cards;
    }

    /**
     * Copies a saved world and its maps under a new name (Save as, Duplicate). Its regional worlds
     * are not copied; a held world's copy is held by the same parent.
     * @param {string} worldId
     * @param {string} name
     * @returns {Promise<object|null>} The copy's record.
     */
    static async copy(worldId, name) {
        const world = await Worlds.get(worldId);
        if (!world) return null;
        const copy = { ...structuredClone(world), id: Worlds.newWorldId(), name, settingsRevision: 1, settingsSavedAt: Worlds.now() };
        delete copy.migration;
        const renamed = new Map();
        copy.maps = await Worlds.#copyMaps(world, copy, name, renamed);
        // The copied maps carry their blobs (the store copies a map whole); the record follows them
        copy.regional = RegionalRecord.remap(copy.regional ?? null, renamed);
        copy.links = Worlds.#remapLinks(copy, world.links, renamed);
        if (!copy.links.length) delete copy.links;
        copy.settlements = [];
        await platform.store.saveWorld(copy);
        // Its settlement maps, once its journal exists to hold them
        copy.settlements = await Worlds.#copySettlements(world, copy, Worlds.mapOf(copy));
        if (copy.settlements.length) await platform.store.saveWorld(copy);
        WorldAccess.tell("created", copy.id);
        return copy;
    }

    /**
     * Copies a world as a world of its own (Clone as new, which v4.3 called Leave parent): its
     * settings copied in as it reads them, no longer held or cut from anything.
     * @param {string} worldId
     * @param {string} name
     * @returns {Promise<object|null>}
     */
    static async cloneAsNew(worldId, name) {
        const world = await Worlds.get(worldId);
        if (!world) return null;
        const settings = await Worlds.settingsOf(world);
        const copy = { ...structuredClone(world), id: Worlds.newWorldId(), name, settings, settingsRevision: 1, settingsSavedAt: Worlds.now(), parentWorldId: null, held: false, regional: null };
        delete copy.migration;
        const renamed = new Map();
        copy.maps = await Worlds.#copyMaps(world, copy, name, renamed);
        copy.links = Worlds.#remapLinks(copy, world.links, renamed);
        if (!copy.links.length) delete copy.links;
        // No record, so no blobs
        for (const map of copy.maps) await Worlds.#keepBlobs(copy, map.id);
        copy.settlements = [];
        await platform.store.saveWorld(copy);
        const surfaceId = Worlds.mapOf(copy);
        copy.settlements = await Worlds.#copySettlements(world, copy, surfaceId);
        // A held world reached its parents' settlement maps by pin id: the clone takes those of the
        // pins on its map, as its own (L-surface step 2b)
        copy.settlements.push(...(await Worlds.#copyHeldSettlements(world, copy, surfaceId, new Set(copy.settlements.map((card) => card.pinId)))));
        if (copy.settlements.length) await platform.store.saveWorld(copy);
        WorldAccess.tell("created", copy.id);
        return copy;
    }

    /**
     * The settlement maps of the worlds above a held world (as far up as it is held) whose pins are
     * on the copy's Surface map, copied into it, the nearest world's first for a pin.
     */
    static async #copyHeldSettlements(world, copy, surfaceId, taken) {
        if (!world.held || !world.parentWorldId || !surfaceId) return [];
        const data = await platform.store.loadMapData(surfaceId);
        const pins = new Set((Array.isArray(data?.mapPins) ? data.mapPins : []).map((pin) => pin?.id).filter(Boolean));
        const cards = [];
        const seen = new Set([world.id]);
        let at = world;
        while (at?.held && at.parentWorldId && !seen.has(at.parentWorldId)) {
            const parent = await Worlds.get(at.parentWorldId);
            if (!parent) break;
            seen.add(parent.id);
            const wanted = WorldRecord.settlementCards(parent).filter((card) => pins.has(card.pinId) && !taken.has(card.pinId));
            for (const card of wanted) taken.add(card.pinId);
            if (wanted.length) cards.push(...(await Worlds.#copySettlements({ ...parent, settlements: wanted }, copy, surfaceId)));
            at = parent;
        }
        return cards;
    }

    /** Renames a world and its maps. */
    static async rename(worldId, name) {
        const world = await Worlds.get(worldId);
        if (!world) return null;
        if (await Worlds.refused([worldId], "Renaming the world")) return null;
        await Worlds.nameEntries({ ...world, name });
        const saved = await platform.store.saveWorld({ ...world, name });
        WorldAccess.tell("renamed", worldId);
        return saved;
    }

    /**
     * Gives a map's card a thumbnail without saving the map (S0 step 8d): for a world made from a
     * 4.3 map, whose cards have none until a save draws one. The map's revision and save time
     * stay; only the world record is written. A map whose card has one keeps it.
     * @param {string} worldId
     * @param {string} mapId
     * @param {string} thumbnail - A data URL (see WorldRecord.mapCard).
     * @returns {Promise<object|null>} The world record as written, or null when nothing was.
     */
    static async setThumbnail(worldId, mapId, thumbnail) {
        return Worlds.setThumbnails(worldId, new Map([[mapId, thumbnail]]));
    }

    /**
     * Gives several of a world's maps' cards a thumbnail at once (FA4b, §8 question 7: every map's
     * picture drawn as its world opens), as setThumbnail gives one: only cards without one, the
     * maps unsaved and unmarked, the world record written once.
     * @param {string} worldId
     * @param {Map<string, string>} thumbnails - Data URLs by map id.
     * @returns {Promise<object|null>} The record as written, or null when nothing was.
     */
    static async setThumbnails(worldId, thumbnails) {
        const world = await Worlds.get(worldId);
        if (!world?.maps?.length) return null;
        const given = new Map();
        for (const [mapId, thumbnail] of thumbnails) {
            const held = world.maps.find((map) => map.id === mapId);
            const card = WorldRecord.mapCard({ thumbnail });
            if (held && !held.thumbnail && card.thumbnail) given.set(mapId, card.thumbnail);
        }
        if (!given.size) return null;
        if (await Worlds.refused([worldId], "Drawing the world's thumbnail")) return null;
        const maps = world.maps.map((map) => (given.has(map.id) ? { ...map, thumbnail: given.get(map.id) } : map));
        const record = { ...world, maps };
        if (!(await platform.store.saveWorld(record))) return null;
        WorldAccess.tell("saved", worldId);
        return record;
    }

    /**
     * What deleting a world does to its regional worlds, for the confirmation to name.
     * @param {string} worldId
     * @returns {Promise<{movedUp: object[], released: object[], unlinked: object[]}>} The worlds
     *     moved up to its parent, still held; those released as worlds of their own; and those
     *     only cut from it.
     */
    static async deletePlan(worldId) {
        const worlds = await Worlds.all();
        const world = worlds.get(worldId);
        const children = [...worlds.values()].filter((other) => other.parentWorldId === worldId);
        const heldChildren = children.filter((child) => child.held);
        const movesUp = world?.held === true && !!world.parentWorldId && worlds.has(world.parentWorldId);
        return {
            movedUp: movesUp ? heldChildren : [],
            released: movesUp ? [] : heldChildren,
            unlinked: children.filter((child) => !child.held),
        };
    }

    /**
     * Deletes a world and its maps, its regional worlds dealt with as deletePlan says.
     * @param {string} worldId
     * @returns {Promise<boolean>}
     */
    static async delete(worldId) {
        const worlds = await Worlds.all();
        const world = worlds.get(worldId);
        if (!world) return false;
        const plan = await Worlds.deletePlan(worldId);
        const rewritten = [...plan.movedUp, ...plan.released, ...plan.unlinked].map((child) => child.id);
        if (await Worlds.refused([worldId, ...rewritten], "Deleting the world")) return false;
        const byId = (id) => worlds.get(id) ?? null;
        for (const child of plan.movedUp) await platform.store.saveWorld({ ...child, parentWorldId: world.parentWorldId, regional: RegionalRecord.movedUp(child.regional, world.regional, world.id) });
        for (const child of plan.released) {
            const settings = WorldRecord.effectiveSettings(child, byId);
            const released = { ...child, settings, parentWorldId: null, held: false, regional: null, settingsSavedAt: Worlds.now() };
            for (const map of child.maps ?? []) await Worlds.#keepBlobs(released, map.id);
            await platform.store.saveWorld(released);
        }
        for (const child of plan.unlinked) await platform.store.saveWorld({ ...child, parentWorldId: null });
        for (const map of world.maps ?? []) await platform.store.deleteSavedMap(map.id);
        await platform.store.deleteSettlementMaps(worldId);
        const deleted = await platform.store.deleteWorld(worldId);
        for (const id of rewritten) WorldAccess.tell("saved", id);
        WorldAccess.tell("deleted", worldId);
        return deleted;
    }

    /**
     * The blobs a world's map names, so they are kept with it: its part of the regional record's
     * (`cutBase`) and, for a Geology map, the digest it was made from (its card's `madeFrom`).
     * Saving, copying, backing up and exporting a world all read this, so a blob is never dropped
     * or left behind by one and not the others.
     * @param {object} world
     * @param {string} mapId
     * @returns {string[]}
     */
    static blobsOf(world, mapId) {
        const hashes = new Set(RegionalRecord.blobsOf(world?.regional ?? null, mapId));
        const card = (world?.maps ?? []).find((map) => map?.id === mapId);
        if (card?.type === MAP_TYPES.GEOLOGY) {
            const { madeFrom } = WorldRecord.mapCard(card);
            if (madeFrom) hashes.add(madeFrom);
        }
        return [...hashes];
    }

    /** Drops the blobs kept with a map that its world no longer names. */
    static async #keepBlobs(world, mapId) {
        if (typeof platform.store.keepMapBlobs !== "function") return;
        await platform.store.keepMapBlobs(mapId, Worlds.blobsOf(world, mapId));
    }

    /**
     * Writes the blobs a save hands over with a map, each only if the map doesn't keep it already
     * (a digest is over a megabyte, and the same hash is the same content).
     * @param {string} mapId
     * @param {Array<{hash: string, bytes: Uint8Array}>} blobs
     * @returns {Promise<boolean>} False when one could not be written.
     */
    static async #writeBlobs(mapId, blobs) {
        if (!blobs?.length) return true;
        const kept = new Set((await platform.store.listMapBlobs?.(mapId)) ?? []);
        for (const { hash, bytes } of blobs) {
            if (kept.has(hash)) continue;
            if (!(await platform.store.saveMapBlob(mapId, hash, bytes))) return false;
        }
        return true;
    }

    /** Copies the blobs a record names for one map to another map (Save as). */
    static async #copyBlobs(regional, from, to) {
        for (const hash of RegionalRecord.blobsOf(regional, from)) {
            const bytes = await platform.store.loadMapBlob(from, hash);
            if (bytes) await platform.store.saveMapBlob(to, hash, bytes);
        }
    }

    /**
     * A map left out (FA2) copied into a world's copy as the store holds it (FA4b, §8 question 5):
     * its data, blobs and page under a new id, never read, its card as its world held it.
     */
    static async #carry(world, record, map, name, stamp) {
        const card = (world?.maps ?? []).find((each) => each.id === map.id);
        if (!card) return null;
        const duplicate = await platform.store.duplicateSavedMap(map.id, Worlds.#entryOf(name, card));
        if (!duplicate) return null;
        const previous = await platform.store.loadMapMeta(map.id);
        await platform.store.saveMapMeta(duplicate.id, { ...(previous ?? {}), worldId: record.id, mapType: card.type, revision: 1, savedAt: stamp });
        return { id: duplicate.id, type: card.type, from: map.id, linkId: map.id, card: WorldRecord.mapCard(card), revision: 1, savedAt: stamp };
    }

    /** Duplicates a world's maps for a copy of it, each made the copy's at revision 1. */
    static async #copyMaps(world, copy, name, renamed = new Map()) {
        const stamp = Worlds.now();
        const maps = [];
        for (const map of world.maps ?? []) {
            const duplicate = await platform.store.duplicateSavedMap(map.id, Worlds.#entryOf(name, map));
            if (!duplicate) continue;
            const previous = await platform.store.loadMapMeta(map.id);
            await platform.store.saveMapMeta(duplicate.id, { ...(previous ?? {}), worldId: copy.id, mapType: map.type, revision: 1, savedAt: stamp });
            maps.push({ ...WorldRecord.mapCard(map), id: duplicate.id, type: map.type });
            renamed.set(map.id, duplicate.id);
        }
        return maps;
    }
}

/**
 * The entry a world held for a map being saved: by the id the save was given, or, on its first
 * save (no id), the world's map of its type when the world holds one of that type at most.
 */
function heldEntry(maps, { id, type }) {
    const list = maps ?? [];
    const byId = id ? list.find((map) => map.id === id) : undefined;
    return byId ?? (SINGLE_TYPES.has(type) ? list.find((map) => map.type === type) : undefined);
}

/**
 * A world's map list with the maps just saved in it, in the listed order (Sub B2a1: by id). A
 * saved map takes the place of the entry it was saved over (heldEntry: its id before, or on a first
 * save the one map of its type); any other is added.
 */
function mergeMaps(current, saved) {
    const maps = [...(current ?? [])];
    for (const { from, ...map } of saved) {
        const entry = heldEntry(maps, { id: from, type: map.type }) ?? maps.find((each) => each.id === map.id);
        const at = entry ? maps.indexOf(entry) : -1;
        if (at === -1) maps.push(map);
        else maps[at] = map;
    }
    return WorldRecord.orderedMaps({ maps });
}
