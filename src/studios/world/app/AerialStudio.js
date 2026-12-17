import { MAP_TYPES, SKY_LIMITS } from "../../../kernel/worlds/WorldRecord.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { RangeCurve } from "../../../kernel/util/RangeCurve.js";
import { RangeMeasure } from "../../../kernel/util/RangeMeasure.js";
import { Seed } from "../../../kernel/util/Seed.js";
import { platform } from "../../../platform/index.js";
import { mapUnitOf } from "../data/MapScale.js";
import { AerialFile } from "../layers/AerialFile.js";
import { ISLAND_LIMITS, Islands } from "../layers/Islands.js";
import { Frame } from "../layers/Frame.js";
import { LayerHistory } from "../layers/LayerHistory.js";
import { MapMarks } from "./MapMarks.js";
import { UndergroundStudio } from "./UndergroundStudio.js";
import { WorldLinks } from "./WorldLinks.js";

const DIALOGS = "modules/filrodens-world-map-builder/templates/world/dialogs/";
/** The Aerial map's icon (Material Symbols). */
export const AERIAL_ICON = "cloud";
/** The range rows' names: the prefix, then the setting (so the studio's own settings never read them). */
const FIELD_PREFIX = "aerial.";
/** Map setup's island settings, each with its label and hint; the distances step in the world's unit. */
const ISLAND_FIELDS = Object.freeze([
    Object.freeze({ key: "spacingKm", label: "FILRODENSWMB.UI.AerialSpacing", hint: "FILRODENSWMB.UI.AerialSpacingHint", measured: true }),
    Object.freeze({ key: "sizeKm", label: "FILRODENSWMB.UI.AerialSize", hint: "FILRODENSWMB.UI.AerialSizeHint", measured: true }),
    Object.freeze({ key: "lift", label: "FILRODENSWMB.UI.AerialLift", hint: "FILRODENSWMB.UI.AerialLiftHint" }),
]);
/** The band's two rows: its base and its top above sea level, stepping in the world's unit. */
const BAND_FIELDS = Object.freeze([
    Object.freeze({ key: "base", label: "FILRODENSWMB.UI.AerialBandBase", hint: "FILRODENSWMB.UI.AerialBandBaseHint", min: SKY_LIMITS.BASE_KM, max: SKY_LIMITS.MAX_BASE_KM }),
    Object.freeze({ key: "top", label: "FILRODENSWMB.UI.AerialBandTop", hint: "FILRODENSWMB.UI.AerialBandTopHint", min: SKY_LIMITS.BASE_KM + SKY_LIMITS.MIN_KM, max: SKY_LIMITS.TOP_KM }),
]);
/** A band's heights step by this much (km) before they are put in the world's unit (see RangeMeasure). */
const BAND_STEP_KM = 0.1;
/** Maps a change is being asked about, so a second change waits (see remake). */
const ASKING = new WeakSet();

/**
 * What the World studio does with a world's Aerial map (Layers 4), apart from the studio's own
 * fields, as UndergroundStudio does with its Underground maps: Add a map… (both kinds since Layers
 * 4), Remove map…, its Map setup (the Scene tool on the Aerial map: its name, seed, band, island
 * settings and Warmth, Remake islands…), its segment in the layer switcher and its own undo steps.
 *
 * **Refused** in view only and where the world is held for editing elsewhere (WL); on a regional
 * world (its sky is its parent's, carried at the cut in 4b); with no Surface map; and once the
 * world holds one.
 */
export const AerialStudio = Object.freeze({
    /**
     * Map setup's tool id: the Surface map's own (see the studio's definition), offered on the Aerial
     * map with its setup in place of the Terrain card, so its land masks (its islands) are drawn,
     * moved and resized by MaskTool as on the Surface map.
     */
    TOOL: "scene",

    /** The ledger's name for its own steps (Remake islands…, Refresh from surface…; see LayerHistory.record). */
    LEDGER: "aerial",

    /**
     * Why the Aerial map can't be added now, or null when it can.
     * @returns {{off: string|null}}
     */
    addState(app) {
        const { i18n } = platform;
        const off = app.cutOff?.();
        if (off) return { off };
        const refusal = app.aerial ? app.aerial.addRefusal() : "surface";
        if (refusal === "exists") return { off: i18n.localize("FILRODENSWMB.UI.AddMapAerialExists") };
        if (refusal === "regional") return { off: i18n.localize("FILRODENSWMB.UI.AddMapRegional") };
        if (refusal === "surface") return { off: i18n.localize("FILRODENSWMB.UI.SurfaceMapNotMade") };
        return { off: null };
    },

    /**
     * Add a map… whichever kind it adds (Layers 4): off only where neither kind can be added, its
     * tooltip the Underground map's reason (the commoner kind).
     * @returns {{off: string|null}}
     */
    addMapState(app) {
        const underground = UndergroundStudio.addState(app);
        if (!underground.off) return underground;
        return AerialStudio.addState(app).off ? underground : { off: null };
    },

    /**
     * Add a map…: the dialogue with both kinds (UndergroundStudio.add draws it), the Aerial map's
     * part given here; the Aerial map chosen, it is made and shown.
     */
    add(app) {
        if (app.viewOnly || AerialStudio.addMapState(app).off) return;
        return UndergroundStudio.add(app, { aerial: AerialStudio.dialogPart(app) });
    },

    /** The Aerial map's part of Add a map…: off with why, its placeholder and its band's rows. */
    dialogPart(app) {
        const { i18n } = platform;
        const { off } = AerialStudio.addState(app);
        const placeholder = i18n.localize("FILRODENSWMB.UI.LayerAerialFull");
        return {
            off,
            icon: AERIAL_ICON,
            placeholder,
            nameHint: i18n.format("FILRODENSWMB.UI.AddMapNameHint", { name: placeholder }),
            band: off ? null : AerialStudio.bandRows(app, app.aerial.nextBand()),
            read: (root) => AerialStudio.readBand(root),
            made: (answer) => AerialStudio.made(app, answer),
        };
    },

    /** The band's two range rows (Base and Top above sea level), in the world's unit. */
    bandRows(app, band, { disabled = false } = {}) {
        const unit = mapUnitOf(app.uiState);
        return BAND_FIELDS.map((field) => {
            const control = RangeMeasure.control({ min: field.min, max: field.max, step: BAND_STEP_KM, value: band[field.key], scale: 1 / unit.km });
            return { key: field.key, name: `${FIELD_PREFIX}band.${field.key}`, label: field.label, hint: field.hint, value: control.value, min: control.min, max: control.max, step: control.step, measure: control.measure, display: control.display, unit: unit.name, disabled };
        });
    },

    /** A band read from its two rows in a dialogue or panel, km above the datum, or null. */
    readBand(root) {
        const read = (key) => {
            const input = root?.querySelector?.(`[name="${FIELD_PREFIX}band.${key}"]`);
            return input ? RangeCurve.read(input) : NaN;
        };
        const base = Number(read("base"));
        const top = Number(read("top"));
        return Number.isFinite(base) && Number.isFinite(top) ? { base, top } : null;
    },

    /**
     * Makes the Aerial map Add a map… asked for: made from the surface and shown, the world unsaved.
     * @param {object} app
     * @param {{name: string, band: {base: number, top: number}|null}} answer
     */
    async made(app, answer) {
        const { i18n } = platform;
        if (AerialStudio.addState(app).off || app.viewOnly) return;
        await app.startWork?.(i18n.localize("FILRODENSWMB.UI.AddMapMakingAerial"));
        let map;
        try {
            map = await app.aerial.add({ name: answer.name, band: answer.band });
        } finally {
            app.endWork?.();
        }
        if (!map) {
            platform.notify.warn(i18n.localize("FILRODENSWMB.UI.AddMapFailed"));
            return;
        }
        // Its sky anchors (Layers 4), one under each island; Add a map… is not undone, so no step
        WorldLinks.generate(app, { maps: [map.id] });
        app.showUnsaved?.();
        app.aerialChanged();
        await app.showLayer(map.id);
    },

    /**
     * Remove map… (Map setup, the overview's inspector): asked first, as an Underground map's is
     * (remove-map.hbs, with Export world first…), its links counted. Gone from the open world now,
     * from the store at the next save; can't be undone.
     */
    async remove(app, id) {
        const { i18n } = platform;
        const held = app.aerial.find(id) ? null : app.aerial.leftOut?.mapId === id ? app.aerial.leftOut : null;
        const map = app.aerial.find(id) ?? (held ? { id: held.mapId, names: AerialFile.names(held, (key, values) => i18n.format(key, values)) } : null);
        if (!map || app.viewOnly) return;
        const links = WorldLinks.withoutMap(app, map.id).gone.length;
        const content = await platform.templates.render(`${DIALOGS}remove-map.hbs`, { world: app.world?.name || i18n.localize("FILRODENSWMB.UI.UnnamedWorld"), saved: !!app.world, links: links ? i18n.format(links === 1 ? "FILRODENSWMB.UI.RemoveMapLinksOne" : "FILRODENSWMB.UI.RemoveMapLinks", { count: links }) : null });
        const buttons = [
            { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), callback: () => "cancel" },
            { action: "remove", label: i18n.localize("FILRODENSWMB.UI.RemoveMapConfirm"), icon: "fwmb-icon fwmb-icon--delete", tone: "negative", callback: () => "remove" },
        ];
        if (app.world && app.currentSaveId) buttons.unshift({ action: "export", label: i18n.localize("FILRODENSWMB.UI.RemoveMapExportFirst"), icon: "fwmb-icon fwmb-icon--file-export", start: true, callback: () => "export" });
        for (;;) {
            const answer = await platform.dialogs.choose({ classes: ["fwmb", "fwmb-remove-map-dialog"], title: i18n.format("FILRODENSWMB.UI.RemoveMapTitle", { map: map.names.full }), content, buttons, dismissed: "cancel" });
            if (answer === "export") {
                await app.exportWorldFile?.();
                continue;
            }
            if (answer !== "remove") return;
            break;
        }
        const shown = !held && app.aerialShown === map;
        WorldLinks.replace(app, WorldLinks.withoutMap(app, map.id).kept);
        app.aerial.remove(map.id);
        app.showUnsaved?.();
        if (shown) await app.showMap();
        app.aerialChanged();
    },

    /** Make the Aerial map again… (FA2): a left-out map made anew from the surface, asked first. */
    async remakeLeftOut(app, mapId) {
        const { i18n } = platform;
        const held = app.aerial.leftOut;
        if (!held || held.mapId !== mapId || app.viewOnly) return;
        const ok = await platform.dialogs.confirm({ title: i18n.localize("FILRODENSWMB.UI.AerialRemakeLeftOutTitle"), content: `<p>${i18n.localize("FILRODENSWMB.UI.AerialRemakeLeftOutLine")}</p>`, confirmLabel: i18n.localize("FILRODENSWMB.UI.AerialRemakeLeftOut"), confirmIcon: "fwmb-icon fwmb-icon--sync", destructive: true });
        if (!ok) return;
        const map = await app.aerial.remake(mapId);
        if (!map) {
            platform.notify.warn(i18n.localize("FILRODENSWMB.UI.AddMapFailed"));
            return;
        }
        WorldLinks.generate(app, { maps: [map.id] });
        app.showUnsaved?.();
        app.aerialChanged();
    },

    /**
     * The layer switcher's Aerial map segment, once made: its name, its band in its tooltip, its marks.
     * @param {object} app
     * @param {boolean} current - Whether it is in view.
     * @returns {object|null}
     */
    segment(app, current) {
        const map = app.aerial?.made;
        if (!map) return null;
        const { i18n } = platform;
        const { short, full } = map.names;
        const marks = MapMarks.named(MapMarks.forMap(app, map.id));
        const markWords = marks.map((mark) => mark.label).join(", ");
        const where = AerialStudio.bandWords(app, map.band);
        const tooltip = markWords ? i18n.format("FILRODENSWMB.UI.LayerUndergroundTipMarks", { map: full, band: where, marks: markWords }) : i18n.format("FILRODENSWMB.UI.LayerUndergroundTip", { map: full, band: where });
        return { id: map.id, mapId: map.id, type: MAP_TYPES.AERIAL, sky: map.band, icon: AERIAL_ICON, full, short, segmentName: short, current, action: current ? null : "showLayer", marks, markWords, tooltip };
    },

    /** "4 to 7 km above sea level", the band in the world's unit. */
    bandWords(app, band) {
        const unit = mapUnitOf(app.uiState);
        return platform.i18n.format("FILRODENSWMB.UI.AerialBandWords", { base: Measure.distanceValue(unit, band.base), top: Measure.distanceValue(unit, band.top), unit: unit.name });
    },

    // ------------------------------------------------------------------ Map setup

    /**
     * Map setup's context (tools-aerialSetup.hbs): its status (MapPages.setup, with the kind's
     * registration), its name and seed, its band (set at once: it changes how heights read), its
     * island settings (drafted until Remake islands…) and Warmth (at once), and Remove map….
     */
    context(app) {
        const { i18n } = platform;
        const map = app.aerialShown;
        if (!map?.exists) return { making: true, line: i18n.localize("FILRODENSWMB.UI.AerialMaking") };
        const unit = mapUnitOf(app.uiState);
        const readOnly = app.viewOnly || !map.makeable;
        const drafted = map.drafted;
        // A double-click returns a slider to the world's own default (Islands.defaultsFor), in the slider's unit
        const defaults = Islands.defaultsFor(Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: app.worldState?.world ?? null }));
        const row = (field) => {
            const limits = ISLAND_LIMITS[field.key];
            const control = field.measured ? RangeMeasure.control({ ...limits, value: drafted.settings[field.key], scale: 1 / unit.km }) : { value: drafted.settings[field.key], ...limits };
            const resetTo = field.measured ? RangeMeasure.control({ ...limits, value: defaults[field.key], scale: 1 / unit.km }).value : defaults[field.key];
            return { key: field.key, name: `${FIELD_PREFIX}${field.key}`, value: control.value, min: control.min, max: control.max, step: control.step, measure: control.measure ?? null, display: control.display ?? null, unit: field.measured ? unit.name : null, label: field.label, hint: field.hint, resetTo: String(resetTo) };
        };
        return {
            id: map.id,
            readOnly,
            off: app.viewOnly ? app.viewOnlyHint?.() : null,
            needs: !!map.stale,
            name: map.file.name,
            placeholder: map.names.short,
            seed: drafted.seed,
            band: AerialStudio.bandRows(app, map.band, { disabled: readOnly }),
            bandLine: AerialStudio.bandWords(app, map.band),
            settings: ISLAND_FIELDS.map(row),
            warmth: { ...row({ key: "warmth", label: "FILRODENSWMB.UI.AerialWarmth", hint: "FILRODENSWMB.UI.AerialWarmthHint" }), value: map.file.settings.warmth },
            remake: {
                off: readOnly || map.busy || !map.drafting,
                tooltip: i18n.localize(map.drafting ? "FILRODENSWMB.UI.RemakeIslandsLine" : "FILRODENSWMB.UI.RemakeIslandsUnchanged"),
            },
            report: AerialStudio.reportLine(map) ? { line: AerialStudio.reportLine(map) } : null,
            removeLine: i18n.format("FILRODENSWMB.UI.UndergroundRemoveLine", { map: map.names.full }),
        };
    },

    /** The last Remake islands… in words: the islands made, the reader's kept and the deleted left out. */
    reportLine(map) {
        const report = map.report;
        if (!report) return null;
        return platform.i18n.format("FILRODENSWMB.UI.AerialRemadeReport", { made: Measure.counted("FILRODENSWMB.UI.AerialIslandsCount", report.made), kept: Measure.counted("FILRODENSWMB.UI.AerialIslandsCount", report.kept), held: Measure.counted("FILRODENSWMB.UI.AerialIslandsCount", report.held) });
    },

    /**
     * A Map setup field changed: a new name kept at once; the band and Warmth at once, one undo
     * step each; the seed and island settings drafted until Remake islands….
     * @returns {boolean} Whether the field was the panel's.
     */
    handleInput(app, event) {
        const target = event.target;
        const key = target?.dataset?.aerialField ?? (target?.name?.startsWith(FIELD_PREFIX) ? target.name.slice(FIELD_PREFIX.length) : null);
        if (!key) return false;
        if (event.type !== "change") return true;
        const map = app.aerialShown;
        if (!map || app.viewOnly) return true;
        const value = target.type === "range" ? RangeCurve.read(target) : target.value;
        if (key === "name") {
            recordStep(app, map, "FILRODENSWMB.UI.AerialUndoRename", () => {
                map.file = { ...map.file, name: String(value ?? "").trim().slice(0, 60) };
                map.changed = true;
                return true;
            });
        } else if (key === "band.base" || key === "band.top") {
            const band = AerialStudio.readBand(target.closest?.("form, section, .fwmb-aerial-setup") ?? app.root);
            recordStep(app, map, "FILRODENSWMB.UI.AerialUndoBand", () => band && map.setBand(band));
        } else if (key === "warmth") {
            const number = Number(value);
            if (Number.isFinite(number)) recordStep(app, map, "FILRODENSWMB.UI.AerialUndoWarmth", () => (map.setWarmth(number), true), { terrain: true });
        } else if (key === "seed") {
            if (String(value ?? "").trim()) map.redraft({ seed: String(value).trim() });
        } else if (ISLAND_LIMITS[key]) {
            const number = Number(value);
            if (Number.isFinite(number)) map.redraft({ settings: { ...(map.draft.settings ?? {}), [key]: Math.min(ISLAND_LIMITS[key].max, Math.max(ISLAND_LIMITS[key].min, number)) } });
        }
        app.view?.render(["context"]);
        return true;
    },

    /** Randomize beside the seed: a new seed in the draft, made by Remake islands…. */
    randomizeSeed(app) {
        const map = app.aerialShown;
        if (!map || map.busy || app.viewOnly || !map.makeable) return;
        map.redraft({ seed: Seed.random() });
        app.view?.render(["context"]);
    },

    /**
     * Remake islands… (Map setup): the draft's settings and seed made, asked first, saying what is
     * kept (the reader's own islands); one undo step. Answered no, the draft is kept.
     */
    async remake(app) {
        const { i18n } = platform;
        const map = app.aerialShown;
        if (!map?.drafting || map.busy || app.viewOnly || ASKING.has(map)) return;
        ASKING.add(map);
        try {
            const summary = map.summary;
            const own = (summary?.drawn ?? 0) + (summary?.edited ?? 0);
            const ok = await platform.dialogs.confirm({
                title: i18n.format("FILRODENSWMB.UI.RemakeIslandsTitle", { map: map.names.full }),
                content: `<p>${i18n.localize("FILRODENSWMB.UI.RemakeIslandsAsk")}</p><p>${own ? Measure.counted("FILRODENSWMB.UI.RemakeIslandsKeeps", own) : i18n.localize("FILRODENSWMB.UI.RemakeIslandsKeepsNone")}</p>`,
                confirmLabel: i18n.localize("FILRODENSWMB.UI.RemakeIslands"),
                confirmIcon: "fwmb-icon fwmb-icon--sync",
                destructive: false,
            });
            if (!ok) return app.view?.render(["context"]);
            const { settings, seed } = map.drafted;
            const before = WorldLinks.all(app);
            const done = map.remake({ settings, seed });
            if (!done) return app.view?.render(["context"]);
            // Its anchors follow their islands (plan §8, question 7): made again at their hearts, gone with them, the reader's kept; one step with the islands
            WorldLinks.generate(app, { maps: [map.id] });
            LayerHistory.record(map, { type: "refresh", snapshot: done.before, label: { key: "FILRODENSWMB.UI.AerialUndoRemake" }, links: WorldLinks.stepOf(app, before) }, AerialStudio.LEDGER);
            app.showUnsaved?.();
            app.aerialChanged({ terrain: true });
        } finally {
            ASKING.delete(map);
        }
    },
});

/** One of its own changes made as one undo step (its map before it), ordered by its document's ledger. */
function recordStep(app, map, key, change, { terrain = false } = {}) {
    const before = map.snapshot();
    if (!change()) return;
    LayerHistory.record(map, { type: "refresh", snapshot: before, label: { key } }, AerialStudio.LEDGER);
    app.showUnsaved?.();
    app.aerialChanged({ terrain });
}
