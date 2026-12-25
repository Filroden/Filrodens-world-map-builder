import { FILRODENSWMB } from "../../../config.js";
import { Blobs } from "../../../kernel/data/Blobs.js";
import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { Worlds } from "../../../kernel/worlds/Worlds.js";
import { platform } from "../../../platform/index.js";
import { effectiveKmPerPx } from "../mesh/Schema.js";
import { GenerationWorkers } from "../tools/GenerationWorkers.js";
import { Digest, FLAG, SLOPE_STEP_DEG } from "./Digest.js";
import { Frame } from "./Frame.js";
import { GEOLOGY_VERSION, Geology } from "./Geology.js";
import { RunRevisions } from "../app/RunRevisions.js";
import { GeologyFile } from "./GeologyFile.js";
import { GeologyTypes } from "./GeologyTypes.js";
import { LayerJobs } from "./LayerJobs.js";
import { RockStrokes, codeOf as rockCode } from "./RockStrokes.js";
import { LayerLoad } from "./LayerLoad.js";
import { LayerCartography } from "../app/MapCartography.js";

/** How long the terrain must stay settled before the surface's digest is taken again (ms). */
const SETTLE_MS = 400;
/**
 * What the Geology map shows at first (its kind's `view`, FA4d 6.1): its rock, its deposits, and the
 * surface beneath them at an opacity (stronger than an Underground map's, on purpose: board Sb4).
 */
export const GEOLOGY_VIEW = Object.freeze({ rock: true, deposits: true, surface: true, opacity: 0.6 });

/**
 * The open world's Geology map, as the studio holds it: its saved file, the digest it was made from,
 * and the rock and deposits made from that digest; and the digest the Surface map gives now, which
 * tells whether the Geology map is out of date.
 *
 * **Made from the surface, then left alone.** The Geology map reads the Surface map only through a
 * digest (see Digest), frozen when the map is made. Editing the Surface map's terrain, its sea level
 * or its climate never changes the Geology map: it only makes the digest the Surface map would give
 * now differ from the one the Geology map was made from, which is what out of date means. Refresh
 * from surface makes it again from the digest as it is now, keeping what the user did to it.
 *
 * **The surface's digest** is taken again in the generation worker once the terrain has settled
 * after any refresh (an edit, an undo, a climate change), and when a world opens. Its hash is
 * compared, so Undo back to the same terrain clears the mark, and biome paint, pins or a run, which
 * don't change the digest, never set it.
 *
 * **Every world has one** once its Surface map is made: a new world's, and an older world's, is made
 * in the background from the first digest taken, with nothing marked unsaved; it is kept with the
 * next save, which waits for it.
 *
 * The world's **datum** (the height the digest measures from) is the world record's; a world that
 * has none yet takes the Surface map's sea level when its first digest is taken, and keeps it.
 *
 * **What the user did to it** is the file's: painted rock as strokes (RockStrokes), deposits placed,
 * changed and removed. The map keeps the rock made from the surface (`made.generated`) beside the
 * rock shown (`made.raster`, the paint over it), so a stroke changes only the pixels it covers, and
 * the generated deposits are read again from the rock shown after each stroke (painted rock holds
 * the deposits its class would). Each edit is one step of the Geology map's own history (see
 * LayerHistory), kept apart from the Surface map's.
 *
 * **The world's rock and deposit types** (GeologyTypes.current) decide what of the paint shows (a
 * custom rock type deleted since shows the generated rock again) and which hand-placed deposits are
 * kept (one of a custom type deleted since is left out, and dropped from the file at the next
 * save). When they change, `retype` makes the rock shown and the deposits again.
 */
export class GeologyMap {
    /** @param {object} app - The studio (MapStudio). */
    constructor(app) {
        this.#app = app;
        /**
         * What the Geology map shows (the Show menu's Geology section, for the session): its rock,
         * its deposits, and the surface beneath them at an opacity (a guide only, never exported).
         */
        this.view = { ...GEOLOGY_VIEW };
        this.reset();
    }

    #app;
    /** A pending settle's timer, and whether the terrain has changed since the last digest. */
    #settleTimer = null;
    #surfaceChanged = false;
    /** The digest job running, its promise; and the newest asked for since (see #takeDigest). */
    #digesting = null;
    #digestAgain = false;
    /** Its opening's load and generation (see LayerLoad). */
    #loads = new LayerLoad();

    /** Forgets everything: no world, or another world, is open. */
    reset() {
        clearTimeout(this.#settleTimer);
        this.#settleTimer = null;
        this.#surfaceChanged = false;
        this.#digestAgain = false;
        this.#loads.reset();
        /** The saved map's id, or null before its first save. */
        this.mapId = null;
        /** Its file (see GeologyFile), or null while it is not made. */
        this.file = null;
        /** The digest's record it was made from, and that record's hash. */
        this.record = null;
        this.madeFrom = null;
        /** The rock raster, the deposits shown, the plate boundaries and the summary. */
        this.made = null;
        /** The digest the Surface map gives now ({record, hash}), once taken. */
        this.surface = null;
        /** The world's datum while the world record has none (a world not saved since). */
        this.datum = null;
        /** Whether the map has changes a save must write (made, refreshed). */
        this.changed = false;
        /** Whether it is being made or refreshed now. */
        this.busy = false;
        /** The Geology map's own undo steps and those undone (see LayerHistory). */
        this.history = [];
        this.redo = [];
        /** The painted rock (see RockStrokes.paint), made when the map is made or first painted. */
        this.paint = null;
        this.#session = null;
        /** The digest unpacked, for reading the deposits again after a stroke (made when first needed). */
        this.#digest = null;
        this.#carried = null;
        /**
         * Why the saved map is left out, or null (FA2): its file saved by a newer version of the
         * module (`{reason: "newer", version}`) or one that can't be read (`{reason: "unreadable"}`).
         * While it is, nothing makes a map over it or saves over it: its file stays in the store as
         * it is until the user chooses Make the Geology map again… (see remake).
         */
        this.leftOut = null;
        /** Whether its saved digest couldn't be read, so it was made again from the surface with its edits kept (told once). */
        this.rebuilt = false;
        /**
         * Its own Cartography (FA4d): its scale bar and border (see LayerCartography), and its
         * decorations, which it keeps itself, not being a document (see GeologyKind, `cartography`).
         */
        this.cartography = new LayerCartography(this.#app);
        this.decorations = [];
    }

    /** A regional world's file as its cut wrote it, until the map is first made with it (see #load). */
    #carried = null;

    #digest = null;

    /** Whether the world has a Geology map (made, or loaded). */
    get exists() {
        return !!this.file && !!this.made;
    }

    /** Whether it is out of date: the digest the Surface map gives now differs from the one it was made from. */
    get stale() {
        return this.exists && !!this.surface && this.surface.hash !== this.madeFrom;
    }

    /**
     * Whether it was made by older Geology rules than this version's (its file's `rules` stamp;
     * FA2): its rock is made by the rules now each time it opens, so it is marked Older generator,
     * and Refresh from surface brings its stamp up to date.
     */
    get older() {
        return this.exists && RunRevisions.isOlder("geology", null, this.file);
    }

    /** Whether Refresh from surface has something to do: out of date, or made by older rules. */
    get refreshable() {
        return this.stale || (this.older && !!this.surface);
    }

    /** The world's datum: the record's, or the one fixed for a world not saved since. */
    get worldDatum() {
        return WorldRecord.datumOf(this.#app.world) ?? this.datum;
    }

    /**
     * Opens a saved world's Geology map: its file, the digest blob it names (checked against its
     * hash), and the rock made again from that digest. A world with none, or with one that can't
     * be read, gets one made from the first digest taken (see settle).
     * @param {object|null} world
     * @returns {Promise<void>}
     */
    open(world) {
        this.reset();
        return this.#loads.start((generation) => this.#load(world, generation));
    }

    async #load(world, generation) {
        const mapId = Worlds.mapOf(world, MAP_TYPES.GEOLOGY);
        if (!mapId) return;
        const checked = await LayerLoad.read(mapId, (data) => GeologyFile.check(data));
        if (this.#loads.gone(generation)) return;
        // A file this version can't read (FA2, 13.1 and 13.7): left out, kept in the store as it is,
        // never made again or saved over until the user chooses to (see remake), as an Underground
        // map's is (UndergroundMaps)
        if (!checked.file) {
            console.warn(`FWMB | The Geology map's file ${checked.refused === "newer" ? `was saved by a newer version (${checked.version})` : "can't be read"}, so it is left out and kept as it is.`);
            this.mapId = mapId;
            this.leftOut = checked.refused === "newer" ? { reason: "newer", version: checked.version } : { reason: "unreadable" };
            platform.notify?.warn?.(platform.i18n.localize("FILRODENSWMB.UI.GeologyLeftOutNotify"));
            return;
        }
        const file = checked.file;
        // Its Cartography, kept whether its rock is made from its digest or made again (FA4d)
        this.cartography = new LayerCartography(this.#app, file.cartography ?? null);
        this.decorations = file.decorations ?? [];
        // A regional world's Geology map as the cut wrote it: its parent's edits inside the crop,
        // not made yet; it is made from this world's first digest, with them over it (see GeologyCut)
        if (!file.madeFrom) {
            this.mapId = mapId;
            this.#carried = file;
            return;
        }
        const record = await GeologyMap.#digestOf(mapId, file.madeFrom);
        if (this.#loads.gone(generation)) return;
        const made = record ? await this.#make(record, file.seed, file) : null;
        if (this.#loads.gone(generation)) return;
        // Its digest gone or damaged (13.1), or its rock not made from it (RFc, W2): made again from
        // the surface now, the user's painted rock and deposit edits kept over it, as a regional
        // world's first opening keeps its parent's; nothing is lost, so it is done without asking, and told
        if (!made) {
            console.warn("FWMB | The Geology map can't be opened from its saved digest, so it is made again from the Surface map, its edits kept.");
            this.mapId = mapId;
            this.#carried = file;
            this.rebuilt = true;
            return;
        }
        Object.assign(this, { mapId, file, record, madeFrom: file.madeFrom, made, changed: false });
    }

    /** The digest a saved map was made from, or null when it is gone, damaged or can't be read. */
    static async #digestOf(mapId, hash) {
        try {
            const bytes = await platform.store.loadMapBlob(mapId, hash);
            return bytes ? await Blobs.unpack(bytes, hash) : null;
        } catch (error) {
            console.error("FWMB | The Geology map's digest could not be read:", error);
            return null;
        }
    }

    /** The terrain is being refreshed: its digest is taken again once it settles. */
    surfaceChanged() {
        this.#surfaceChanged = true;
    }

    /**
     * The studio has finished its work: if the terrain changed since the last digest, the digest is
     * taken again once it has stayed settled for a moment.
     */
    settle() {
        if (!this.#surfaceChanged || !this.#app.surfaceMade) return;
        clearTimeout(this.#settleTimer);
        this.#settleTimer = setTimeout(() => {
            this.#settleTimer = null;
            if (this.#app.processingTasks > 0) return;
            this.#surfaceChanged = false;
            this.#takeDigest();
        }, SETTLE_MS);
    }

    /**
     * Waits for anything under way (the opening's load, a digest, the making of the map), so a save
     * writes the map as it is.
     * @returns {Promise<void>}
     */
    async ready() {
        if (this.#settleTimer) {
            clearTimeout(this.#settleTimer);
            this.#settleTimer = null;
            this.#surfaceChanged = false;
            this.#takeDigest();
        }
        await this.#loads.done;
        while (this.#digesting) await this.#digesting;
    }

    /**
     * Refresh from surface: makes the map again from the digest the Surface map gives now, keeping
     * what the user did to it (painted rock, placed deposits, removed deposits stay removed).
     * @returns {Promise<{before: object}|null>} What it was before (for Undo), or null when nothing changed.
     */
    async refresh() {
        await this.ready();
        if (!this.surface || !this.refreshable) return null;
        const before = this.snapshot();
        this.busy = true;
        try {
            const made = await this.#make(this.surface.record, this.#onSurface(() => this.#app.uiState.mapSeed), this.file);
            if (!made) return null;
            this.file = { ...this.file, rules: GEOLOGY_VERSION, madeFrom: this.surface.hash, madeAt: new Date().toISOString(), seed: this.#onSurface(() => this.#app.uiState.mapSeed) };
            this.#digest = null;
            Object.assign(this, { record: this.surface.record, madeFrom: this.surface.hash, made, changed: true });
            return { before };
        } finally {
            this.busy = false;
        }
    }

    /** The map's state, for Undo (see restore). */
    snapshot() {
        return { file: this.file, record: this.record, madeFrom: this.madeFrom, made: this.made };
    }


    /** Puts the map back as a snapshot had it (Undo and Redo of Refresh from surface). */
    restore(snapshot) {
        Object.assign(this, snapshot, { changed: true });
        this.#digest = null;
        this.paint = this.#paintOf(snapshot.file);
    }

    // ------------------------------------------------------------------ painting rock

    /**
     * Starts a stroke: painting a rock class, or erasing back to the rock made from the surface (null).
     * The rock shown gets its own array the first time it differs from the generated rock.
     * @param {string|null} rock
     * @param {number} size - The brush radius in map pixels.
     */
    beginStroke(rock, size) {
        if (!this.exists) return;
        this.paint ??= new Uint8Array(this.made.generated.length);
        if (this.made.raster === this.made.generated) this.made = { ...this.made, raster: new Uint8Array(this.made.generated) };
        this.#session = RockStrokes.start(rock, size);
    }

    /** The stroke under way (see PaintSession), or null. */
    #session = null;

    /** Whether a stroke is under way. */
    get stroking() {
        return !!this.#session;
    }

    /**
     * Paints the stroke under way on to (x, y), as the brush moves: stamps from its last stamp, as
     * the Surface map's brush places them.
     * @returns {object|null} The pixels changed (to draw again), or null.
     */
    extendStroke(x, y) {
        const session = this.#session;
        if (!session) return null;
        const { width, height } = this.#size();
        const bounds = session.extend(x, y, rockCode(session.stroke.rock), this.paint, width, height);
        if (bounds) RockStrokes.compose(this.made.generated, this.paint, this.made.raster, width, bounds, GeologyTypes.current.behaves);
        return bounds;
    }

    /**
     * Ends the stroke under way: kept in the file, the paint made again from every stroke (so it
     * is exactly what a replay gives), and the deposits read again from the rock shown.
     * @returns {{before: object[], after: object[], stroke: object}|null} The strokes before and after (for Undo), or null when it painted nothing.
     */
    endStroke() {
        const session = this.#session;
        this.#session = null;
        if (!session?.painted) return null;
        const stroke = session.stroke;
        const before = this.file.strokes ?? [];
        const after = [...before, { rock: stroke.rock, size: stroke.size, points: stroke.points }];
        this.setStrokes(after);
        return { before, after, stroke };
    }

    /**
     * Gives the map these strokes (a stroke ended, or one undone or redone): the paint and the rock
     * shown made again from them, and the deposits read again.
     * @param {object[]} strokes
     */
    setStrokes(strokes) {
        if (!this.exists) return;
        this.file = { ...this.file, strokes };
        this.paint = this.#paintOf(this.file);
        this.#compose();
        this.changed = true;
    }

    /**
     * The world's rock or deposit types have changed (a type added, changed or deleted, or put back
     * by Revert changes): the rock shown made again from the paint (a deleted custom type's ground
     * showing the generated rock), and the deposits read and merged again. Nothing of the file
     * changes, so the map is not marked changed: the types are the world's settings, saved with it.
     */
    retype() {
        if (!this.exists) return;
        this.#painted = null;
        this.#compose();
    }

    /** The rock shown made again from the generated rock and the paint, then the deposits read again. */
    #compose() {
        const generated = this.made.generated;
        const raster = this.paint ? RockStrokes.compose(generated, this.paint, new Uint8Array(generated.length), this.#size().width, null, GeologyTypes.current.behaves) : generated;
        this.made = { ...this.made, raster };
        this.#readDeposits();
    }

    // ------------------------------------------------------------------ deposits

    /** The deposits' edits ({hand, removed, edits}) as the file has them. */
    get depositEdits() {
        return this.file?.deposits ?? { hand: [], removed: [], edits: {} };
    }

    /**
     * Gives the map these deposit edits (a deposit placed, changed, removed or brought back, or
     * one of those undone or redone): the deposits shown merged again.
     * @param {{hand: object[], removed: string[], edits: Object<string, object>}} deposits
     */
    setDepositEdits(deposits) {
        if (!this.exists) return;
        const before = new Map(this.made.deposits.map((deposit) => [deposit.id, deposit.visibility ?? "all"]));
        this.file = { ...this.file, deposits };
        this.#merge();
        this.changed = true;
        // The deposits whose visibility this changed, so a mine of its own can follow (see MapStudio.geologyEdited)
        this.visibilityChanged = this.made.deposits.filter((deposit) => before.has(deposit.id) && before.get(deposit.id) !== (deposit.visibility ?? "all")).map((deposit) => deposit.id);
    }

    /** The deposits whose visibility the last deposit edit changed (read once; see setDepositEdits). */
    takeVisibilityChanged() {
        const ids = this.visibilityChanged ?? [];
        this.visibilityChanged = [];
        return ids;
    }

    /** A deposit shown, by id (placed or generated), or null. */
    deposit(id) {
        return this.made?.deposits.find((deposit) => deposit.id === id) ?? null;
    }

    /** A generated deposit as made from the surface, with no edits, by id (including one removed), or null. */
    generatedDeposit(id) {
        return this.made?.generatedDeposits?.find((deposit) => deposit.id === id) ?? null;
    }

    /** The rock shown at a map pixel, as its class's code (see ROCK; 0 is water), or null off the map. */
    rockAt(x, y) {
        const { width, height } = this.#size();
        const px = Math.floor(x);
        const py = Math.floor(y);
        if (!this.exists || px < 0 || py < 0 || px >= width || py >= height) return null;
        return this.made.raster[py * width + px];
    }

    /**
     * The rock still painted, by rock (see RockStrokes.painted), kept until the paint or the rock
     * made from the surface changes: the paint is made anew whenever the strokes change, so its
     * identity says when to work it out again. Worked out afresh while a stroke is under way, as the
     * stroke changes the paint in place.
     */
    get paintedRock() {
        if (!this.exists) return [];
        const held = this.#painted;
        const { behaves } = GeologyTypes.current;
        if (!this.stroking && held?.paint === this.paint && held.generated === this.made.generated && held.behaves === behaves) return held.areas;
        const areas = RockStrokes.painted(this.paint, this.made.generated, this.#size().width, behaves);
        this.#painted = this.stroking ? null : { paint: this.paint, generated: this.made.generated, behaves, areas };
        return areas;
    }

    /** The painted rock last worked out, with the paint and generated rock it was worked out from. */
    #painted = null;

    /** Whether a map pixel's rock is painted (the paint wins there). */
    paintedAt(x, y) {
        const { width } = this.#size();
        const pixel = Math.floor(y) * width + Math.floor(x);
        return !!GeologyTypes.current.behaves[this.paint?.[pixel] ?? 0] && this.made?.generated[pixel] !== 0;
    }

    /** The generated rock at a map pixel (what it was made as), as its class's code, or null off the map. */
    generatedAt(x, y) {
        const { width, height } = this.#size();
        const px = Math.floor(x);
        const py = Math.floor(y);
        if (!this.exists || px < 0 || py < 0 || px >= width || py >= height) return null;
        return this.made.generated[py * width + px];
    }

    /**
     * The surface above a map pixel, as the digest the map was made from has it (so it reads what
     * the rock was made under): the ground's mean height in metres above the world's datum, its
     * slope in degrees, and whether it is land. Null off the map or before it is made.
     * @returns {{metres: number, slopeDeg: number, land: boolean}|null}
     */
    surfaceAt(x, y) {
        const { width, height } = this.#size();
        if (!this.exists || x < 0 || y < 0 || x >= width || y >= height) return null;
        this.#digest ??= Digest.unpack(this.record);
        const digest = this.#digest;
        if (!digest) return null;
        const column = Math.min(digest.columns - 1, Math.floor(x / digest.block));
        const row = Math.min(digest.rows - 1, Math.floor(y / digest.block));
        const sample = row * digest.columns + column;
        return { metres: digest.meanM[sample], slopeDeg: digest.slope[sample] * SLOPE_STEP_DEG, land: !!(digest.flags[sample] & FLAG.LAND) };
    }

    /** The deposit edits without the hand-placed deposits of a type the world no longer has (the same object when there are none). */
    #knownDeposits(deposits) {
        const types = GeologyTypes.current;
        const hand = deposits?.hand ?? [];
        const known = hand.filter((deposit) => types.hasDeposit(deposit.kind));
        return known.length === hand.length ? deposits : { ...deposits, hand: known };
    }

    /** The map's size in pixels. */
    #size() {
        return { width: this.#app.mapWidth, height: this.#app.mapHeight };
    }

    /** The paint a file's strokes make, or null when it has none. */
    #paintOf(file) {
        const strokes = file?.strokes ?? [];
        if (!strokes.length) return null;
        const { width, height } = this.#size();
        return RockStrokes.paint(strokes, width, height);
    }

    /** The generated deposits read again from the rock shown (painted rock holds its class's), then merged. */
    #readDeposits() {
        this.#digest ??= Digest.unpack(this.record);
        if (!this.#digest) return;
        const generatedDeposits = Geology.deposits({ raster: this.made.raster, digest: this.#digest, frame: this.#frame(), seed: Geology.seedOf(this.file.seed ?? ""), behaves: GeologyTypes.current.behaves });
        this.made = { ...this.made, generatedDeposits };
        this.#merge();
    }

    /** The deposits shown, and the summary, from the generated deposits and the file's edits. */
    #merge() {
        const types = GeologyTypes.current;
        const deposits = Geology.mergeDeposits(this.made.generatedDeposits ?? [], this.depositEdits, (kind) => types.hasDeposit(kind));
        this.made = { ...this.made, deposits, summary: Geology.summary(this.made.raster, deposits) };
    }

    /** The world's frame (see Frame.of). */
    #frame() {
        return Frame.of({ mapWidth: this.#app.mapWidth, mapHeight: this.#app.mapHeight, world: this.#app.uiState.world ?? null, params: { latTop: this.#app.uiState.latTop, latBottom: this.#app.uiState.latBottom } });
    }

    /**
     * What a save hands Worlds for this map (see Worlds.save), or null while there is none.
     * @param {{asNew: boolean}} options - Save as gives the map a new id, so its blob goes with it.
     * @returns {Promise<object|null>}
     */
    async saveEntry({ asNew }) {
        await this.ready();
        if (!this.exists) return null;
        const { hash, bytes } = await Blobs.pack(this.record);
        // The blob's hash is the record's (Blobs hashes the same JSON), so the card names what is kept
        if (hash !== this.madeFrom) console.warn("FWMB | The Geology map's digest changed hash on saving; it is kept under its new hash.");
        // A deposit of a type the world no longer has goes with this save: until it, Revert changes
        // on Rocks and deposits brings the type back with its deposits
        const kept = this.#knownDeposits(this.file.deposits);
        const pruned = kept !== this.file.deposits;
        if (pruned) this.file = { ...this.file, deposits: kept };
        const changed = this.changed || asNew || !this.mapId || pruned;
        // Its Cartography as it is now (FA4d), never as the file it was read from held it
        const { cartography: _settings, decorations: _decorations, ...rest } = this.file;
        const file = GeologyFile.write({ ...rest, madeFrom: hash, ...this.cartography.fileFields(this.decorations) });
        return {
            id: asNew ? null : this.mapId,
            type: MAP_TYPES.GEOLOGY,
            data: file,
            changed,
            card: { madeFrom: hash },
            blobs: [{ hash, bytes }],
        };
    }

    /** The Surface map's card's digest field: the hash of the digest it gives now, when taken. */
    surfaceCard() {
        return this.surface ? { digest: this.surface.hash } : {};
    }

    /** After a save: the map's id, and nothing left to write. */
    saved(mapId) {
        if (mapId) this.mapId = mapId;
        this.changed = false;
        if (this.worldDatum !== null) this.datum = null;
    }

    /** The rock shares and deposits by kind, or null. */
    get summary() {
        return this.made?.summary ?? null;
    }

    /** Takes the digest the Surface map gives now (one job at a time; the newest request wins). */
    async #takeDigest() {
        if (this.#digesting) {
            this.#digestAgain = true;
            return;
        }
        const generation = this.#loads.generation;
        this.#digesting = this.#digestOnce(generation).finally(() => {
            this.#digesting = null;
            if (this.#digestAgain && !this.#loads.gone(generation)) {
                this.#digestAgain = false;
                this.#takeDigest();
            }
        });
        await this.#digesting;
    }

    async #digestOnce(generation) {
        const app = this.#app;
        await this.#loads.done;
        if (this.#loads.gone(generation) || !app.surfaceMade || !this.#onSurface(() => app.currentElevationData)) return;
        if (this.worldDatum === null) this.datum = this.#onSurface(() => app.uiState.seaLevel);
        const input = this.#digestInput();
        const result = await GenerationWorkers.runOne("digest", input, { alone: () => LayerJobs.digest(this.#digestInput()) }).catch((error) => {
            console.warn("FWMB | The surface digest could not be taken:", error);
            return null;
        });
        if (!result || this.#loads.gone(generation)) return;
        const wasStale = this.stale;
        this.surface = result;
        // A world with no Geology map yet gets one, made from this digest, kept with the next save;
        // never one whose saved map is left out (FA2: nothing is made over it)
        if (!this.exists && !this.leftOut) await this.#makeFirst(generation);
        if (this.stale !== wasStale || !wasStale) app.geologyChanged?.();
    }

    /** The digest job's input: copies of the rasters it reads, the datum, and what the rock reads besides. */
    #digestInput() {
        // The Surface map's, whichever map is in view (another terrain map's, Layers 4, is not it)
        return this.#onSurface(() => this.#surfaceInput());
    }

    /** Runs a reading of the Surface map with its document in view (MapStudio.onSurface), as the digest reads it. */
    #onSurface(read) {
        return this.#app.onSurface ? this.#app.onSurface(read) : read();
    }

    #surfaceInput() {
        const app = this.#app;
        const mapData = { mapHeight: app.mapHeight, params: { latTop: app.uiState.latTop, latBottom: app.uiState.latBottom }, world: app.uiState.world ?? null };
        return {
            surface: {
                width: app.mapWidth,
                height: app.mapHeight,
                kmPerPx: effectiveKmPerPx(mapData),
                seaLevel: app.uiState.seaLevel,
                metresPerUnit: FILRODENSWMB.MESH.METRES_PER_UNIT,
                elevation: app.currentElevationData,
                waterMask: app.bufferWaterMask,
                riverMap: app.bufferRiverMap,
                moisture: app.currentMoistureData,
                temperature: app.currentTemperatureData,
            },
            datum: this.worldDatum,
            faults: Geology.faultsOf(app.tectonicFaults),
            plates: app.plateModel ?? null,
        };
    }

    /**
     * Makes the world's first Geology map from the digest just taken: with no edits, or, for a
     * regional world just cut, with its parent's edits inside the crop over it.
     */
    async #makeFirst(generation) {
        if (this.leftOut) return;
        // A map made again with its edits keeps the seed it was made with, so its generated deposits keep their ids
        const carried = this.#carried;
        const seed = (this.rebuilt && carried?.seed) || this.#onSurface(() => this.#app.uiState.mapSeed);
        this.busy = true;
        try {
            const made = await this.#make(this.surface.record, seed, carried);
            if (!made || this.#loads.gone(generation)) return;
            const fresh = GeologyFile.create({ madeFrom: this.surface.hash, seed, madeAt: new Date().toISOString() });
            const file = carried ? { ...fresh, strokes: carried.strokes, deposits: carried.deposits } : fresh;
            this.#carried = null;
            Object.assign(this, { file, record: this.surface.record, madeFrom: this.surface.hash, made, changed: true });
            // Made again with its edits kept, as its saved surface couldn't be read: told once
            if (this.rebuilt) {
                this.rebuilt = false;
                platform.notify?.info?.(platform.i18n.localize("FILRODENSWMB.UI.GeologyRebuilt"));
            }
        } finally {
            this.busy = false;
        }
    }

    /**
     * Make the Geology map again… once the user has said yes (FA2): a map left out (its file saved
     * by a newer version, or one that can't be read) is made anew from the surface as it is now,
     * with none of its own edits, under its saved id, so the next save writes it over the old file.
     * @returns {Promise<boolean>} Whether it was made.
     */
    async remake() {
        if (!this.leftOut) return false;
        await this.ready();
        const generation = this.#loads.generation;
        const leftOut = this.leftOut;
        if (!this.surface) return false;
        this.leftOut = null;
        this.#carried = null;
        this.rebuilt = false;
        await this.#makeFirst(generation);
        if (this.#loads.gone(generation)) return false;
        if (!this.exists) {
            this.leftOut = leftOut;
            return false;
        }
        return true;
    }

    /**
     * The rock and deposits made from a digest, in the generation worker (or here, where there is
     * none), with the user's painted rock over the rock made and their deposit edits applied. The
     * paint is made from the file's strokes (and kept for the next stroke).
     * @returns {Promise<object|null>}
     */
    async #make(record, mapSeed, file = null) {
        const paint = this.#paintOf(file);
        const types = GeologyTypes.current;
        const input = { record, frame: this.#frame(), seed: Geology.seedOf(mapSeed ?? ""), paint, behaves: types.behaves };
        try {
            const made = await GenerationWorkers.runOne("geology", input, { alone: () => LayerJobs.geology(input) });
            this.paint = paint;
            const deposits = Geology.mergeDeposits(made.deposits, file?.deposits ?? {}, (kind) => types.hasDeposit(kind));
            return { ...made, generatedDeposits: made.deposits, deposits, summary: Geology.summary(made.raster, deposits) };
        } catch (error) {
            console.warn("FWMB | The Geology map could not be made:", error);
            return null;
        }
    }
}
