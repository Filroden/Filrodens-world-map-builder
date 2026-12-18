import { GeneratorRevision } from "../generator/GeneratorRevision.js";
import { FILRODENSWMB } from "../../../config.js";
import { GEOLOGY_VERSION } from "../layers/Geology.js";

/**
 * Which revision of its rules each map type's run follows (FA3, from FA1's 8.5): the revision the
 * map was made with, and today's. A map made by older rules is marked **Older generator** (Marks.js),
 * the same way for every map type, and generating it again brings today's rules.
 *
 * - The Surface map: the generator's revision (GeneratorRevision; `generatorRevision` in its state).
 * - The Geology map: its Geology rules (`GEOLOGY_VERSION`; its file's `rules` stamp, 1 when absent).
 * - A settlement map: the Local studio's engine (`engineRevision` on its record and card), read from
 *   the Local studio's registration, as the World studio never imports it.
 * - An Underground map: its run's band rules (GENERATOR.BAND.REVISION; `bandRevision` on its run,
 *   B3b), none while it has no run.
 * - The Aerial map: its run's sky rules (GENERATOR.SKY.REVISION; `aerialRevision` on its run,
 *   Layers 4b), none while it has no run.
 *
 * Each entry: `current(app)`, today's revision; `of(source)`, the one a map was made with, from what
 * the map type keeps it in (a uiState, a Geology file, a settlement card), or null when unknown.
 * Pure but for `current`'s reading of the app; no studio imports, so any part can read it.
 */
export const RUN_REVISIONS = Object.freeze({
    surface: Object.freeze({
        current: () => GeneratorRevision.CURRENT,
        of: (uiState) => GeneratorRevision.of(uiState),
    }),
    geology: Object.freeze({
        current: () => GEOLOGY_VERSION,
        of: (file) => (file ? (Number.isInteger(file.rules) ? file.rules : 1) : null),
    }),
    underground: Object.freeze({
        current: () => FILRODENSWMB.GENERATOR.BAND.REVISION,
        of: (modelRun) => (modelRun ? (Number.isInteger(modelRun.bandRevision) ? modelRun.bandRevision : 1) : null),
    }),
    aerial: Object.freeze({
        current: () => FILRODENSWMB.GENERATOR.SKY.REVISION,
        of: (modelRun) => (modelRun ? (Number.isInteger(modelRun.aerialRevision) ? modelRun.aerialRevision : 1) : null),
    }),
    settlement: Object.freeze({
        current: (app) => app?.shell?.registry?.get?.("local")?.engineRevision ?? null,
        of: (card) => (Number.isInteger(card?.engineRevision) ? card.engineRevision : null),
    }),
});

export const RunRevisions = Object.freeze({
    /**
     * Whether a map of a type was made by older rules than today's: false when its type keeps no
     * revision, or either revision is unknown.
     * @param {string} type - The map type ("surface", "geology", "settlement").
     * @param {object|null} app - The studio (for a revision read from another studio's registration).
     * @param {object|null} source - Where the map keeps its revision (see RUN_REVISIONS).
     */
    isOlder(type, app, source) {
        const revision = RUN_REVISIONS[type];
        if (!revision) return false;
        const made = revision.of(source);
        const now = revision.current(app);
        return Number.isInteger(made) && Number.isInteger(now) && made < now;
    },
});
