import { MAP_ORDER, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { SURFACE_KIND } from "./SurfaceKind.js";
import { GEOLOGY_KIND } from "../layers/GeologyKind.js";
import { UNDERGROUND_KIND } from "../layers/UndergroundKind.js";

/**
 * What each kind of the world's maps registers (FA4b, decision 70; `definition.js`'s `maps`,
 * checked by StudioRegistry as the runs are): what the save, the cut, the crop fingerprint, a world
 * file, a backup, Undo and Redo, the thumbnails and the journal pages read of it, so none of them
 * tells map types apart by name (rules.md, decision 64). Each kind is in its own file beside its
 * map's code (SurfaceKind, GeologyKind, UndergroundKind).
 *
 * Every kind has:
 * - `type`, and `title(app, map)`: the map's name as the layer switcher's full name gives it
 *   ("Surface map", "Geology map", an Underground map's full name), which its Undo, its journal
 *   entry's name and its page read;
 * - `maps(app)`: its maps in the open world, in order, each `{id, savedId, map}` once made or
 *   `{id, savedId, leftOut}` when its file can't be read (FA2);
 * - `thumbnail(app, map)`: its picture as a data URL (see MapThumbnail), or null;
 * - `card(app, map)`, `page(app, map)`: its overview card (today's; FA4c makes them one) and its
 *   journal page's content (`{name, title, lede, sections}`, see MapPages), null before it is made;
 *   a layer map also has `lede()`, its page's line saying what it is, for a page with no figures yet.
 *
 * A layer map (`layer: true`) has besides:
 * - `file`: its file's reader and writer (`check`, `read`, `write`; its header on LayerFile);
 * - `ready(app)`, `save(app, {asNew})`, `removed(app)`: waiting for it to load, what a save hands
 *   Worlds for each map (`[{id, entry, saved(savedId)}]`) and the saved ids of those removed;
 * - `history`: `owner(app)` (the map in view whose own steps Undo and Redo take, or null),
 *   `ledger` (the document's ledger key its steps are ordered by, or null where it keeps its own
 *   order), `cancel(app)`, `after(app, step, isUndo)` (see LayerHistory);
 * - `cut`: `taken(map, plan)` (what a cut takes of it), `print(app, plan)` (what the crop
 *   fingerprint hashes, read from `taken`: null where the user has nothing of their own there, so
 *   earlier fingerprints stand) and `entries(app, plan, payload)` (the regional world's maps);
 * - `transfer`: `key` (its maps' type in a world file and its folder and manifest list in a
 *   backup), `gather(world)` (`[{file, card?, carried?, blobs}]`: a left-out map's stored file and
 *   card carried untouched), `part(entry, index)` (its id's suffix in a world file),
 *   `toBackup(entries)` and `fromBackup(content)` (its backup file's shape), `attach(worldId,
 *   entries, {blobBytes, page})` (what arrives, each file checked; a carried one kept as it came;
 *   `page(title)` its journal page until its first save);
 * - `setup(app)`, `refresh`: Map setup's context and Refresh from surface's `ask` and `now`, as
 *   today (FA4c unifies them).
 */
export const MAP_KINDS = Object.freeze({ surface: SURFACE_KIND, geology: GEOLOGY_KIND, underground: UNDERGROUND_KIND });

export class MapKinds {
    /** The kinds read: the studio's registration once set (see use), else the World studio's own. */
    static #kinds = MAP_KINDS;

    /**
     * Reads another set of kinds (a test's pretend map type, Part D's hold), until `use(null)`.
     * @param {object|null} kinds - By type.
     */
    static use(kinds) {
        MapKinds.#kinds = kinds ?? MAP_KINDS;
        // The world records keep the types registered, in order (a type not registered is one a newer version made)
        WorldRecord.useTypes(kinds ? MapKinds.#order() : null);
    }

    /** The order kinds are read in: MAP_ORDER, then any other registered type. */
    static #order() {
        const types = Object.keys(MapKinds.#kinds);
        return [...MAP_ORDER.filter((type) => types.includes(type)), ...types.filter((type) => !MAP_ORDER.includes(type))];
    }

    /** A map type's kind, or null. */
    static of(type) {
        return MapKinds.#kinds[type] ?? null;
    }

    /** Every kind, in order. */
    static all() {
        return MapKinds.#order().map((type) => MapKinds.#kinds[type]);
    }

    /** The layer maps' kinds (those with a file of their own), in order. */
    static layers() {
        return MapKinds.all().filter((kind) => kind.layer);
    }

    /**
     * A map's title from its card in a world record (Worlds.titleOf: its journal entry's name when
     * its world is renamed or copied), or null for a type not registered.
     * @param {object} card
     * @returns {string|null}
     */
    static titleOf(card) {
        return MapKinds.of(card?.type)?.title(null, card) ?? null;
    }

    /** The kind whose history keeps its steps under a ledger key, or null. */
    static byLedger(key) {
        return (key && MapKinds.layers().find((kind) => kind.history.ledger === key)) || null;
    }
}
