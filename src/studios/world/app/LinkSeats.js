import { MAP_TYPES } from "../../../kernel/worlds/WorldRecord.js";
import { Frame } from "../layers/Frame.js";

/** How near (map pixels) a link must be to where a run read it for the run's word on it to stand: its point kept to a sixteenth of a pixel, at any zoom. */
const SAME_POINT_PX = 0.5;

/**
 * Links as seats (Layers 2.5b): a link whose **A settlement at each end** is ticked (`seat` on its
 * record) is a place each of its two maps' runs must build a town on, as they build on a settlement
 * pin (RunSources.seats). The settlement is the run's own pin, standing where the link stands, and
 * the link its badge (WaysOut).
 *
 * Which links a run reads, what its fingerprint keeps of them and what its report said, in one
 * place for every map's run (RunSources, BandGeneration, RunInputs), the generator's links
 * (WorldLinks.generate), the inspector and Results. **The map is told by its document**, never by
 * the map in view: a run may be made, or its marks read, while another map is shown (MapStudio.onMap).
 */
export const LinkSeats = Object.freeze({
    /** The id a link names the map of a document by (the Surface map's, an Underground map's, the Aerial map's), or null. */
    mapIdOf(app, document = app.document) {
        if (!document) return null;
        if (document === app.surfaceDocument) return document.id ?? MAP_TYPES.SURFACE;
        const band = app.underground?.ordered?.find((map) => map.document === document);
        if (band) return band.id;
        const aerial = app.aerial?.made;
        return aerial?.document === document ? aerial.id : null;
    },

    /** The document of a map a link has an end on, by its id in the open world, or null (one left out, or not made). */
    documentOf(app, mapId) {
        if (!mapId) return null;
        const documents = [app.surfaceDocument, ...(app.underground?.ordered ?? []).map((map) => map.document), app.aerial?.made?.document];
        return documents.find((document) => document && LinkSeats.mapIdOf(app, document) === mapId) ?? null;
    },

    /** The links with a settlement at each end that have an end on the studio's document's map, in the order of their ids. */
    marked(app) {
        const links = (app.worldLinks ?? []).filter((link) => link.seat === true);
        if (!links.length) return [];
        const here = LinkSeats.mapIdOf(app);
        return here ? links.filter((link) => link.upper === here || link.lower === here).sort((a, b) => (a.id < b.id ? -1 : 1)) : [];
    },

    /**
     * A settlement pins' fingerprint text with what the map's run reads of its marked links (each
     * its id and point) after it; with none marked, the text as it is, so no run made before is
     * out of date.
     * @param {object} app
     * @param {string} text - The pins', as the run's fingerprint reads them.
     * @returns {string}
     */
    withInputs(app, text) {
        const marked = LinkSeats.marked(app);
        return marked.length ? `${text}|links:${JSON.stringify(marked.map(({ id, x, y }) => [id, x, y]))}` : text;
    },

    /** A link's point in map pixels (every map of a world is at the one frame). */
    pointOf(app, link) {
        const frame = Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: app.uiState?.world ?? null });
        return Frame.fromRoot(frame, link.x, link.y);
    },

    /**
     * What a map's last run did at a marked link: the settlement pin it built there, or why it
     * could not (Pipeline.markSeatPlaces' reasons). Null when it has no run, its run did not read
     * the link where it now stands, or the settlement has been deleted since.
     * @param {object} app
     * @param {object} link
     * @param {object|null} document - The map's.
     * @returns {{pin: object}|{reason: string}|null}
     */
    built(app, link, document) {
        const modelRun = document?.modelRun;
        const entry = (modelRun?.seats?.links ?? []).find((each) => each.link === link.id);
        if (!entry) return null;
        const at = LinkSeats.pointOf(app, link);
        if (Math.hypot(entry.x - at.x, entry.y - at.y) > SAME_POINT_PX) return null;
        if (!Number.isInteger(entry.place)) return entry.reason ? { reason: entry.reason } : null;
        // The run's own pin, or a settlement pin already standing in its place (of several, the nearest)
        const stands = (pin) => {
            const record = pin.generated ?? pin.modelled;
            return record?.run === modelRun.run && record.sourceId === entry.place && (pin.generated ? pin.generated.kind === "town" : pin.modelled.underground !== true);
        };
        const distance = (pin) => Math.hypot(pin.x - at.x, pin.y - at.y);
        const pin = (document.mapPins ?? []).filter(stands).sort((a, b) => distance(a) - distance(b))[0];
        return pin ? { pin } : null;
    },

    /** The marked links the studio's document's run could not build at, each with its reason. */
    refused(app) {
        return LinkSeats.marked(app).flatMap((link) => {
            const built = LinkSeats.built(app, link, app.document);
            return built?.reason ? [{ link, reason: built.reason }] : [];
        });
    },
});
