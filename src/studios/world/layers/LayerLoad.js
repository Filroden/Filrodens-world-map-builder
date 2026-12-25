import { platform } from "../../../platform/index.js";

/**
 * A layer map's opening (FA4c; was copied in GeologyMap and UndergroundMaps): the load running, its
 * promise, and a generation bumped by reset, so a load or job finishing for a world since closed is
 * dropped.
 */
export class LayerLoad {
    /** Bumped by reset. */
    generation = 0;
    /** What the opening is still loading, its promise, or null. */
    #loading = null;

    /** Forgets the load running (a world closed, or another opened). */
    reset() {
        this.generation++;
        this.#loading = null;
    }

    /**
     * Starts loading a world's map, the load given this generation to check against.
     * @param {(generation: number) => Promise<void>} load
     * @returns {Promise<void>}
     */
    start(load) {
        const generation = this.generation;
        this.#loading = load(generation).finally(() => {
            if (generation === this.generation) this.#loading = null;
        });
        return this.#loading;
    }

    /**
     * A saved layer map's file, checked (its file class's check): one whose read fails is answered
     * as one that can't be read, so the map is left out and kept as it is, never taken for missing.
     * @param {string} mapId
     * @param {(data: object|null) => {file?: object, refused?: string, version?: number}} check
     */
    static async read(mapId, check) {
        try {
            return check(await platform.store.loadMapData(mapId));
        } catch (error) {
            console.error("FWMB | A map's file could not be read:", error);
            return { refused: "unreadable" };
        }
    }

    /** Whether a load or job started in this generation is for a world since closed. */
    gone(generation) {
        return generation !== this.generation;
    }

    /** Resolves when the opening has loaded (at once when nothing is loading). */
    get done() {
        return this.#loading ?? Promise.resolve();
    }
}
