import { MAP_ORDER, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { SURFACE_KIND } from "./SurfaceKind.js";
import { GEOLOGY_KIND } from "../layers/GeologyKind.js";
import { UNDERGROUND_KIND } from "../layers/UndergroundKind.js";
import { AERIAL_KIND } from "../layers/AerialKind.js";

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
 * - `icon`: its Material Symbols icon (its card, the map stack);
 * - `card(app, entry, record)`: its overview card's own lines (`{go, meta, detail?, marks, band?,
 *   remove?, thumbnail?}`), the rest every card's (WorldOverview.card, FA4c);
 * - `page(app, map)`: its journal page's content (`{name, title, lede, sections}`, see MapPages),
 *   null before it is made; a layer map also has `lede()`, its page's line saying what it is, for
 *   a page with no figures yet.
 *
 * A kind may have:
 * - `lives`: `{label, hint}`, its tick in a culture's Lives (Layers 4b, Ken's §10 answer 5): a
 *   culture lives on the maps whose ticks it has (GeneratorSettings.livesOf);
 * - `settlements`: its pins' settlement maps (L-under b; SettlementMaps): `source(app, entry,
 *   {surface})`, the settlement source of one of its maps (`entry` as the studio's worldMaps gives
 *   it; `surface` the Surface map's source, for the land before a gate), `pin(app, entry, pinId)`,
 *   a pin as the Local studio reads it, and `inset(app, entry)`, how a report's inset draws its
 *   picture (StudioCanvas.drawExport's options; L-under c), or null where it can't now (a layer
 *   map not on the canvas). A kind without it has no settlement maps.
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
 *   earlier fingerprints stand), `entries(app, plan, payload)` (the regional world's maps) and,
 *   where the generator places links by its features, `linkNear(app, id, crop)` (whether one the
 *   reader deleted lies near the crop; true for an id it can't place);
 * - `transfer`: `key` (its maps' type in a world file and its folder and manifest list in a
 *   backup), `gather(world)` (`[{file, card?, carried?, blobs}]`: a left-out map's stored file and
 *   card carried untouched), `part(entry, index)` (its id's suffix in a world file),
 *   `toBackup(entries)` and `fromBackup(content)` (its backup file's shape), `attach(worldId,
 *   entries, {blobBytes, page})` (what arrives, each file checked; a carried one kept as it came;
 *   `page(title)` its journal page until its first save);
 * - `made(app, map)`, `holds(app, map)`: its Made and Holds rows (MapPages.row), read by its
 *   journal page, its Map setup's status and, the rows marked `card`, its card's Holds line;
 * - `unsaved(app)`: whether it has changes only a save keeps (the studio's isDirty reads it);
 * - `setup(app)`: Map setup's context, its status from `made` and `holds` (MapPages.setup);
 * - `remove(app, id)`: Remove map… (its card's and the inspector's foot), asked first, or null
 *   where its maps are not removed by the reader;
 * - `refresh`: what Refresh from surface… does for it (LayerRefresh): `find(app, id)`, `can(map)`,
 *   `keeps(app, map)` (the dialogue's lines of what is kept), `run(app, map)` (`{before, links?}`,
 *   its Undo step's snapshot), `after(app, map)`, and its `line`, `working` and `undo` keys.
 */
export const MAP_KINDS = Object.freeze({ surface: SURFACE_KIND, geology: GEOLOGY_KIND, underground: UNDERGROUND_KIND, aerial: AERIAL_KIND });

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

    /**
     * The ticks of a culture's Lives (Layers 4b): each kind registering `lives`, in order, keyed by
     * its map type (the value a culture's `lives` holds).
     * @returns {{value: string, label: string, hint: string}[]}
     */
    static lives() {
        return MapKinds.all().filter((kind) => kind.lives).map((kind) => ({ value: kind.type, ...kind.lives }));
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
