import { MAP_TYPES, WorldRecord } from "../../../kernel/worlds/WorldRecord.js";
import { TerrainBuffers } from "./TerrainBuffers.js";

/**
 * What belongs to one of a world's maps of the Surface map's kind, gathered in one place (Sub B2a1,
 * the Sub B plan's decision A2): its buffers, its mesh session, its vector content (pins, routes,
 * region sets and regions, labels, decorations, rivers, faults and masks), its run and what a
 * regional map keeps of its parent's, what is being edited on it, and its undo history.
 *
 * The studio holds the open world's documents and points its working fields at the one in view
 * (`app.document`), with every field's old name kept as an accessor onto it (see expose), as RF2's
 * TerrainBuffers did, so no reader changes: `app.mapPins` reads `app.document.mapPins`. In B2a1 a
 * world has one, its Surface map's, so nothing a user sees changes; B2a2's Underground map is the
 * second. The Geology map stays as built, an overlay drawn over the Surface map (its own GeologyMap).
 *
 * What stays the studio's: the world (its record, its settings and `uiState`, which holds the
 * world's settings between its map's own), the frame (`mapWidth`, `mapHeight`), the canvas, the
 * tool open, what is saved and dirty, and the session's panel state (sections open, lists' searches,
 * Mass edit's choice).
 */
export class MapDocument {
    /** The map's vector content, as its file holds it (see MapSerializer.readContent and blankMap). */
    static CONTENT = Object.freeze(["mapPins", "mapRoutes", "mapLabels", "mapDecorations", "layerSets", "manualRivers", "tectonicFaults", "landMasks"]);

    /**
     * The map's run and what it reads, and, on a regional map, what it keeps of its parent's: the
     * run (ModelRun), its parent's run, the fill-in, the inherited rivers and shores laid, the
     * parent's ground beyond its edges, the strokes at the head of its history that are its
     * parent's, the size at the top of its chain, the terrain update on offer, and the count of
     * edits Travel's network is out of date by.
     */
    static RUN = Object.freeze(["modelRun", "parentRun", "infillPending", "infillInputs", "riverRoutesLaid", "shoresPlaced", "upwindMargin", "inheritedStrokes", "legacyRootSize", "terrainUpgrade", "travelInputs"]);

    /** Its display mesh's session and what the mesh code keeps between calls (see MeshIntegration). */
    static MESH = Object.freeze(["meshSession", "meshState"]);

    /** What is being edited on it: the route, region set, level and region, fault, river and mask chosen. */
    static EDITING = Object.freeze(["activeRouteId", "activeLayerSetId", "activeLevelId", "activeRegionId", "activeFaultId", "activeRiverId", "activeLandMaskId"]);

    /**
     * Its undo history: the brush strokes (BrushEngine, whose history is also the map's paint) and
     * the vector edits' snapshots, with the one ledger ordering the two (see MapStudio's constructor).
     */
    static HISTORY = Object.freeze(["brushEngine", "pinHistory", "pinRedoStack", "globalHistoryLedger", "globalRedoLedger"]);

    /**
     * Its terrain's working state beside its buffers: the tectonic features' cached changes, the
     * features and bounds waiting to be worked out, the heights it was last shaded against, whether
     * the scratch buffer could be made, and the springs placed on its terrain.
     */
    static WORKING = Object.freeze(["tectonicFeatureCache", "hasPendingFeatureMath", "pendingTerrainBounds", "cachedMaxElevation", "cachedMinElevation", "scratchUnavailable", "proceduralSprings"]);

    /** Every field kept under the name the studio has always given it, `terrain` (its TerrainBuffers) first. */
    static FIELDS = Object.freeze(["terrain", ...MapDocument.CONTENT, ...MapDocument.RUN, ...MapDocument.MESH, ...MapDocument.EDITING, ...MapDocument.HISTORY, ...MapDocument.WORKING]);

    /**
     * @param {object} [options]
     * @param {string} [options.type] - Its map type (MAP_TYPES): what it is, and so its tools,
     *     controls, Inspect kinds and legend.
     * @param {string|null} [options.savedId] - Its saved map's id, or null until it is first saved.
     */
    constructor({ type = MAP_TYPES.SURFACE, savedId = null } = {}) {
        this.type = type;
        this.savedId = savedId;
        // Its own settings (Layers 4; see MapSettings.view), or null where the studio's world
        // settings are its own (the Surface map) or it has none of its own terrain (a band). Not
        // one of FIELDS: the studio's `uiState` reads it
        this.settings = null;
        this.terrain = new TerrainBuffers();
        // Its picture as the world overview last drew it, and the change stamp it was drawn at (see WorldOverview)
        this.drawnThumbnail = null;
        this.clear();
    }

    /** Its id in the open world (WorldRecord.openId): its saved id, or its type until first saved. */
    get id() {
        return WorldRecord.openId(this.type, this.savedId);
    }

    /**
     * Empties it of everything but its buffers (made afresh by MapStateManager.allocateBuffers) and
     * its saved id: nothing drawn, no run, nothing chosen, no history. The values the studio's
     * constructor has always started with.
     */
    clear() {
        for (const field of MapDocument.CONTENT) this[field] = [];
        for (const field of [...MapDocument.RUN, ...MapDocument.MESH, ...MapDocument.EDITING]) this[field] = null;
        this.infillPending = false;
        this.riverRoutesLaid = false;
        this.shoresPlaced = false;
        this.inheritedStrokes = undefined;
        this.travelInputs = undefined;
        this.meshState = undefined;
        this.brushEngine = null;
        this.pinHistory = [];
        this.pinRedoStack = [];
        this.globalHistoryLedger = [];
        this.globalRedoLedger = [];
        this.tectonicFeatureCache = {};
        this.hasPendingFeatureMath = false;
        this.pendingTerrainBounds = null;
        this.cachedMaxElevation = null;
        this.cachedMinElevation = null;
        this.scratchUnavailable = false;
        this.proceduralSprings = undefined;
    }

    /**
     * Gives a class (the studio) every field's old name as an accessor onto its instances'
     * `document`, so reading or setting `app.mapPins` reads or sets `app.document.mapPins`, and
     * `app.terrain` (and through it TerrainBuffers' names) is the document's buffers.
     * @param {Function} owner - The class whose instances hold a MapDocument as `document`.
     */
    static expose(owner) {
        for (const field of MapDocument.FIELDS) {
            // A field the owner reads its own way (the studio's decorations, FA4d) is left to it
            if (Object.getOwnPropertyDescriptor(owner.prototype, field)) continue;
            Object.defineProperty(owner.prototype, field, {
                configurable: true,
                get() {
                    return this.document[field];
                },
                set(value) {
                    this.document[field] = value;
                },
            });
        }
    }
}
