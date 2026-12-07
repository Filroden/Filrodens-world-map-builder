import { RegionalExtractor } from "./RegionalExtractor.js";
import { GeologyCut } from "../layers/GeologyCut.js";
import { TerrainVersion } from "../tools/TerrainVersion.js";
import { INFLUENCE_KINDS } from "../mesh/Influences.js";
import { routeMarkedLine } from "../mesh/Resample.js";
import { Links } from "../layers/Links.js";
import { WorldLinks } from "./WorldLinks.js";
import { PaintStrokes } from "../tools/PaintStrokes.js";

/**
 * The crop fingerprint: a hash of what a cut takes from its parent for one crop, so a held regional
 * world can tell when its parent was saved with changes that reach it.
 *
 * What the cut takes is read by the cut's own code (RegionalExtractor.createPayload), so the
 * fingerprint cannot disagree with what a cut would deliver: the land inputs and terrain settings,
 * the strokes, faults, rivers and masks, the pins, labels and decorations the crop keeps, the
 * parent run's cells for the crop, the upwind margin and the rivers flowing in. The regions and
 * routes are left out of that payload, since carrying them means building the regional map's own
 * mesh (the slow part of a cut); they are read from the parent instead: the owner of every parent
 * cell under the crop (with a margin of two cells, so a cell whose site is just outside but whose
 * area reaches in is counted), the regions those cells name, the influences painted on them, and
 * every route whose line passes there. The Geology map's edits inside the crop (painted rock,
 * deposits placed, generated ones changed or removed) are added where there are some (GeologyCut),
 * and so are the reader's own records on the Underground maps there (Sub B2b2).
 *
 * Left out, because they are not the parent's content in the crop: the world settings (the style
 * lists, the cultures but their homelands, the Generate settings but the events' places), which a
 * changed settingsRevision covers (rule 2); the detail level, which is how the map is viewed; the
 * parent's id; and whether the cut was asked to fill in. The terrain revision the cut is made at
 * is recorded as the revision whose rules decide what it takes (see
 * TerrainVersion.cutContentRevision), so revision 4, which changes only how a regional map draws
 * its own rivers, marks no held regional world Out of date.
 */
export class CropFingerprint {
    /** Payload fields that are not the parent's content in the crop (see the class comment). */
    static #LEFT_OUT = new Set(["parentId", "infillPending", "detailLevel", "customBiomes", "undergroundBiomes", "undergroundBiomeColors", "customRocks", "customDeposits", "nextCustomRockId", "nextCustomDepositId", "geologyColors", "customRouteStyles", "customPinStyles", "customLabelStyles", "customRegionStyles", "cultures", "generatorSettings"]);

    /**
     * The fingerprint of a crop on the open map.
     * @param {object} app - The studio, with the parent map open and drawn.
     * @param {{crop: {x: number, y: number, width: number, height: number}, width: number, align?: boolean}} cut -
     *     The crop in the parent's pixels (as the cut fitted it), the regional map's width, and
     *     whether the cut fitted it to the grid (true unless said).
     * @returns {string} 8 hex digits.
     */
    static of(app, { crop, width, align = true }) {
        const { payload, plan } = RegionalExtractor.createPayload(app, crop, { targetWidth: width, mesh: false, align });
        const hash = new Hasher();
        hash.value(this.#content(payload));
        this.#regions(hash, app, plan.cropBox);
        // The Geology map's edits inside the crop (see GeologyCut), hashed only where there are
        // some, so a crop with none keeps the fingerprint it had before the Geology map was edited
        const geology = GeologyCut.of(app.geology, plan);
        if (geology) hash.value({ geology });
        // The reader's own on the Underground maps inside the crop (Sub B2b2), hashed only where a
        // map has some, so a world whose caverns are all the generator's keeps its fingerprint
        const underground = CropFingerprint.#underground(app, plan.cropBox);
        if (underground) hash.value({ underground });
        // The reader's own links inside the crop (Sub B2b3: placed by hand, edited or locked, and the
        // generated ones deleted), hashed only where there are some, so earlier fingerprints stand
        const links = CropFingerprint.#links(app, plan.cropBox);
        if (links) hash.value({ links });
        return hash.hex();
    }

    /**
     * The reader's own links inside the crop (placed by hand, edited or locked), in id order, and
     * the generated links deleted; null where there are none.
     * @returns {{own: object[], removed: string[]}|null}
     */
    static #links(app, crop) {
        const all = WorldLinks.all(app);
        const removed = [...(app.removedLinks ?? [])].sort();
        const frame = WorldLinks.frame(app);
        const own = all
            .filter((link) => Links.isKept(link))
            .filter((link) => {
                const at = WorldLinks.toMap(app, link, frame);
                return at.x >= crop.x && at.x <= crop.x + crop.width && at.y >= crop.y && at.y <= crop.y + crop.height;
            })
            .map(({ reading: _reading, ...link }) => link)
            .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        return own.length || removed.length ? { own, removed } : null;
    }

    /**
     * What a cut carries of the reader's own from each Underground map (see UndergroundMaps.filesForCut),
     * inside the crop: the caverns drawn or edited by hand (their outline meeting the crop), the
     * tunnels drawn, edited or locked (a waypoint inside it), the generated caverns deleted, and
     * the painted biomes' strokes reaching it (Sub B2b4; a part only where there are some, so
     * earlier fingerprints stand); with the map's band and settings. Null where no map has any. The generated caverns and
     * tunnels are the surface's and the settings', which the rest of the fingerprint covers.
     * @returns {object[]|null}
     */
    static #underground(app, crop) {
        const own = (record) => !record.generated || record.generated.edited === true || record.generated.locked === true;
        const inside = (x, y) => x >= crop.x && x <= crop.x + crop.width && y >= crop.y && y <= crop.y + crop.height;
        const parts = [];
        for (const map of app.underground?.ordered ?? []) {
            if (!map.exists) continue;
            const caverns = map.caverns.filter(own);
            const routes = map.routes.filter(own);
            const strokes = (map.file.strokes ?? []).filter((stroke) => {
                const box = PaintStrokes.bounds(stroke);
                return !!box && box.maxX >= crop.x && box.minX <= crop.x + crop.width && box.maxY >= crop.y && box.minY <= crop.y + crop.height;
            });
            if (!caverns.length && !routes.length && !map.removed.length && !strokes.length) continue;
            const meets = (record) => {
                const points = map.toMap(record.points);
                let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
                for (let k = 0; k < points.length; k += 2) {
                    x0 = Math.min(x0, points[k]);
                    x1 = Math.max(x1, points[k]);
                    y0 = Math.min(y0, points[k + 1]);
                    y1 = Math.max(y1, points[k + 1]);
                }
                return x1 >= crop.x && x0 <= crop.x + crop.width && y1 >= crop.y && y0 <= crop.y + crop.height;
            };
            const mesh = map.meshSession?.mesh ?? null;
            const passes = (route) => !mesh || route.waypoints.some((cell) => inside(mesh.siteX(cell), mesh.siteY(cell)));
            parts.push({
                number: map.file.number,
                band: map.file.band,
                settings: map.file.settings,
                caverns: caverns.filter(meets),
                removed: [...map.removed].sort(),
                routes: routes.filter(passes).map((route) => ({ id: route.id, waypoints: route.waypoints, class: route.class ?? null, quickStyle: route.quickStyle ?? null, name: route.name ?? null })),
                ...(strokes.length ? { strokes } : {}),
            });
        }
        return parts.length ? parts : null;
    }

    /** The payload's content, the world settings but their per-map parts left out. */
    static #content(payload) {
        const content = {};
        for (const [key, value] of Object.entries(payload)) if (!this.#LEFT_OUT.has(key)) content[key] = value;
        if ("terrainVersion" in content) content.terrainVersion = TerrainVersion.cutContentRevision(content.terrainVersion);
        content.homelands = (payload.cultures ?? []).map((culture) => [culture.id, culture.homelands]);
        content.eventPlaces = (payload.generatorSettings?.ages ?? []).map((age) => (age.events ?? []).map((event) => [event.kind, event.place ?? null]));
        return content;
    }

    /** The regions, influences and routes on the parent's cells under the crop. */
    static #regions(hash, app, crop) {
        const session = app.meshSession;
        if (!session?.mesh) return hash.value(null);
        const mesh = session.mesh;
        const margin = 2 * Math.sqrt((mesh.width * mesh.height) / Math.max(1, mesh.cellCount));
        const left = crop.x - margin;
        const top = crop.y - margin;
        const right = crop.x + crop.width + margin;
        const bottom = crop.y + crop.height + margin;
        const inside = (x, y) => x >= left && x <= right && y >= top && y <= bottom;
        const cells = [];
        for (let cell = 0; cell < mesh.cellCount; cell++) if (inside(mesh.siteX(cell), mesh.siteY(cell))) cells.push(cell);

        for (const set of app.layerSets ?? []) {
            hash.value({ ...set, levels: null });
            for (const level of set.levels ?? []) {
                const owners = session.layer(level.id)?.owners;
                hash.value({ ...level, regions: null });
                if (!owners) continue;
                const present = new Set();
                for (const cell of cells) {
                    hash.number(owners[cell]);
                    present.add(owners[cell]);
                }
                for (const region of level.regions ?? []) if (present.has(region.key)) hash.value(region);
            }
        }

        const influences = session.influences;
        if (influences?.any()) for (const kind of INFLUENCE_KINDS) for (const cell of cells) hash.number(influences.levelAt(kind, cell));

        for (const route of app.mapRoutes ?? []) {
            if (!route.legs && !route.waypoints) continue;
            if (routeMarkedLine(route, mesh).some((point) => inside(point.x, point.y))) hash.value(route);
        }
    }
}

/**
 * A 32-bit FNV-1a over a value's canonical form: an object's keys in sorted order (a saved and
 * reloaded map may hold them in another), numbers by their 64 bits, undefined left out as JSON
 * leaves it.
 */
class Hasher {
    #hash = 0x811c9dc5;
    #view = new DataView(new ArrayBuffer(8));

    hex() {
        return (this.#hash >>> 0).toString(16).padStart(8, "0");
    }

    byte(value) {
        this.#hash = Math.imul(this.#hash ^ value, 16777619);
    }

    number(value) {
        this.#view.setFloat64(0, value);
        for (let i = 0; i < 8; i++) this.byte(this.#view.getUint8(i));
    }

    text(value) {
        for (let i = 0; i < value.length; i++) {
            const code = value.charCodeAt(i);
            this.byte(code & 0xff);
            this.byte(code >>> 8);
        }
        this.byte(0);
    }

    value(value) {
        if (value === null || value === undefined) return this.byte(1);
        if (typeof value === "number") {
            this.byte(2);
            return this.number(value);
        }
        if (typeof value === "string") {
            this.byte(3);
            return this.text(value);
        }
        if (typeof value === "boolean") return this.byte(value ? 4 : 5);
        if (ArrayBuffer.isView(value)) {
            this.byte(6);
            for (let i = 0; i < value.length; i++) this.number(value[i]);
            return this.byte(7);
        }
        if (Array.isArray(value)) {
            this.byte(8);
            for (const item of value) this.value(item);
            return this.byte(9);
        }
        if (value instanceof Map) return this.value([...value.entries()]);
        this.byte(10);
        for (const key of Object.keys(value).sort()) {
            if (value[key] === undefined || typeof value[key] === "function") continue;
            this.text(key);
            this.value(value[key]);
        }
        this.byte(11);
    }
}
