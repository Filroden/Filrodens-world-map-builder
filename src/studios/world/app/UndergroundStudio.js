import { bandDepth } from "./MapStack.js";
import { mapUnitOf } from "../data/MapScale.js";
import { BAND_LIMITS, MAX_UNDERGROUND } from "../../../kernel/worlds/WorldRecord.js";
import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { GeologyLayer } from "../canvas/GeologyLayer.js";
import { RasterThumbnail } from "../canvas/RasterThumbnail.js";
import { LayerHistory } from "../layers/LayerHistory.js";
import { GeologyTypes } from "../layers/GeologyTypes.js";
import { UndergroundFile } from "../layers/UndergroundFile.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";
import { BandGauge } from "./BandGauge.js";
import { MapMarks } from "./MapMarks.js";
import { WorldLinks } from "./WorldLinks.js";
import { WorldsPanel } from "./WorldsPanel.js";

const DIALOGS = "modules/filrodens-world-map-builder/templates/world/dialogs/";
/** The Underground maps whose Map setup change is being asked about now (see UndergroundStudio.change). */
const ASKING = new WeakSet();
/** The Underground map's icon (Ken's pick: Material Symbols' Format image back, strata and shafts). */
/** The Terrain card's settings' names for Undo (Sub B2b1b). */
const TERRAIN_UNDO = Object.freeze({ fracture: "FILRODENSWMB.UI.UndergroundUndoFracture", waterLevel: "FILRODENSWMB.UI.UndergroundUndoWaterLevel", lakes: "FILRODENSWMB.UI.UndergroundUndoLakes" });

export const UNDERGROUND_ICON = "underground";

/**
 * What the World studio does with a world's Underground maps (Sub B2a2), apart from the studio's
 * own fields: Add a map… (board Sb1), Remove… (Sb1b), Refresh from surface… and Remake caverns
 * (Sb4b), their segments in the layer switcher (Sb2), their cards in the world overview and its
 * inspector, and every map's thumbnail drawn from its own picture (the Geology map's too). Each
 * change marks the world unsaved and is told to the studio (MapStudio.undergroundChanged).
 *
 * **Refused** in view only and where the world is held for editing elsewhere (WL), as Cut regional
 * world… is; on a regional world (a network is built over a root world, and a regional world takes
 * its parent's at the cut); with no Surface map; and once the world holds MAX_UNDERGROUND.
 */
export const UndergroundStudio = Object.freeze({
    /**
     * Why Add a map… can't be used now, or null when it can.
     * @returns {{off: string|null}}
     */
    addState(app) {
        const { i18n } = platform;
        const off = app.cutOff?.();
        if (off) return { off };
        const underground = app.underground;
        if (!underground) return { off: i18n.localize("FILRODENSWMB.UI.SurfaceMapNotMade") };
        if (!isRoot(app)) return { off: i18n.localize("FILRODENSWMB.UI.AddMapRegional") };
        if (underground.bands.length >= MAX_UNDERGROUND) return { off: i18n.format("FILRODENSWMB.UI.AddMapMost", { count: MAX_UNDERGROUND }) };
        // No free depth a band fits in, above or below the world's bands (the depth gauge offers every one)
        if (!underground.nextBand()) return { off: i18n.localize("FILRODENSWMB.UI.AddMapNoRoom") };
        return { off: null };
    },

    /**
     * The layer switcher's Underground segments, by depth: each by its name or number, its full
     * name and band in its tooltip, with its marks (Out of date).
     * @param {object} app
     * @param {string|null} currentId - The Underground map in view, if any.
     */
    segments(app, currentId) {
        const { i18n } = platform;
        return app.underground.made.map((map) => {
            const { short, full } = map.names;
            const marks = MapMarks.named(MapMarks.forMap(app, map.id));
            const markWords = marks.map((mark) => mark.label).join(", ");
            const where = bandWords(app, map.band);
            const tooltip = markWords ? i18n.format("FILRODENSWMB.UI.LayerUndergroundTipMarks", { map: full, band: where, marks: markWords }) : i18n.format("FILRODENSWMB.UI.LayerUndergroundTip", { map: full, band: where });
            const current = map.id === currentId;
            // Its segment names it short (board Sb2: "the Deeps", "Underground 2"); menus and tooltips in full
            // Its band and type for the map stack (Sub B2a2b1), which draws it to scale
            return { id: map.id, mapId: map.id, type: "underground", band: map.band, icon: UNDERGROUND_ICON, full, short, segmentName: short, current, action: current ? null : "showLayer", marks, markWords, tooltip };
        });
    },

    /**
     * Add a map… (board Sb1): the kinds (the Underground map; the Aerial map off, coming later), a
     * name and the band, drawn against the world's other bands and refused where it overlaps. Once
     * added, the map is made and shown, and the world is unsaved.
     */
    async add(app) {
        const { i18n } = platform;
        if (UndergroundStudio.addState(app).off || app.viewOnly) return;
        const number = app.underground.nextNumber();
        const band = app.underground.nextBand();
        const placeholder = i18n.format("FILRODENSWMB.UI.LayerUndergroundNumbered", { number });
        const content = await platform.templates.render(`${DIALOGS}add-map.hbs`, {
            placeholder,
            nameHint: i18n.format("FILRODENSWMB.UI.AddMapNameHint", { name: placeholder }),
            // The depth gauge (Sub B2a2b1; board Sb9 C): the world's bands, its free slots and the band offered
            gauge: BandGauge.context(app, { band, name: placeholder, input: { name: "band" } }),
            bandHint: i18n.localize(app.underground.maps.length ? "FILRODENSWMB.UI.AddMapBandHintNext" : "FILRODENSWMB.UI.AddMapBandHint"),
        });
        const read = (form) => {
            const [top, bottom] = (form.querySelector('[name="band"]')?.value ?? "").split(",").map(Number);
            return { name: form.querySelector('[name="name"]')?.value ?? "", band: { top, bottom } };
        };
        const answer = await platform.dialogs.choose({
            classes: ["fwmb", "fwmb-add-map-dialog"],
            title: i18n.format("FILRODENSWMB.UI.AddMapTitle", { world: app.world?.name || app.currentSaveName || i18n.localize("FILRODENSWMB.UI.UnnamedWorld") }),
            content,
            buttons: [
                { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), callback: () => null },
                { action: "add", label: i18n.localize("FILRODENSWMB.UI.AddMapConfirm"), icon: "fwmb-icon fwmb-icon--add", default: true, callback: (form) => read(form.closest?.("dialog") ?? form) },
            ],
            onRender: (element) => {
                BandGauge.bind(element?.closest?.("dialog") ?? element);
                bindBandCheck(app, element, null, '[data-overlay-action="add"]', placeholder);
            },
            dismissed: null,
        });
        if (!answer || app.underground.bandRefusal(answer.band)) return;
        await app.startWork?.(i18n.localize("FILRODENSWMB.UI.AddMapMaking"));
        let map;
        try {
            map = await app.underground.add(answer);
        } finally {
            app.endWork?.();
        }
        if (!map) {
            platform.notify.warn(i18n.localize("FILRODENSWMB.UI.AddMapFailed"));
            return;
        }
        // Its generated links (Sub B2b3); a map added between two bands takes the place of their shafts
        const gone = UndergroundStudio.placeLinks(app, [map.id]).filter((link) => link.upper !== map.id && link.lower !== map.id);
        if (gone.length) {
            const [upper, lower] = [gone[0].upper, gone[0].lower].map((id) => WorldLinks.mapName(app, id));
            platform.notify.info(i18n.format("FILRODENSWMB.UI.AddMapShafts", { count: gone.length, upper: `“${upper}”`, lower: `“${lower}”`, map: `“${map.names.full}”` }));
        }
        app.showUnsaved?.();
        app.undergroundChanged();
        await app.showLayer(map.id);
    },

    /**
     * Remove… (Map setup, the overview's inspector; board Sb1b): asks first, naming what goes with
     * it, offering Export world first… (the world as last saved, so the map can be brought back by
     * importing it). Removed from the open world now, and from the store at the next save; can't
     * be undone (closing without saving keeps it). A map left out (FA4b, §8 question 6) is removed
     * with the same question, by its saved id, its file never read.
     */
    async remove(app, id) {
        const { i18n } = platform;
        const held = app.underground.find(id) ? null : app.underground.leftOutMap(id);
        const map = app.underground.find(id) ?? (held ? { id: held.mapId, names: UndergroundFile.names(held, (key, values) => i18n.format(key, values)) } : null);
        if (!map || app.viewOnly) return;
        // Its links go with it (Sub B2b3), counted
        const links = WorldLinks.withoutMap(app, map.id).gone.length;
        const content = await platform.templates.render(`${DIALOGS}remove-map.hbs`, { world: app.world?.name || i18n.localize("FILRODENSWMB.UI.UnnamedWorld"), saved: !!app.world, links: links ? i18n.format(links === 1 ? "FILRODENSWMB.UI.RemoveMapLinksOne" : "FILRODENSWMB.UI.RemoveMapLinks", { count: links }) : null });
        const buttons = [
            { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), callback: () => "cancel" },
            { action: "remove", label: i18n.localize("FILRODENSWMB.UI.RemoveMapConfirm"), icon: "fwmb-icon fwmb-icon--delete", tone: "negative", callback: () => "remove" },
        ];
        // The world as saved, exported first: only once it has been saved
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
        const shown = !held && app.undergroundShown === map;
        const neighbours = UndergroundStudio.neighbours(app, map.id);
        WorldLinks.replace(app, WorldLinks.withoutMap(app, map.id).kept);
        app.underground.remove(map.id);
        // The bands either side, neighbours now, are given the generator's shafts between them
        if (neighbours.length === 2) UndergroundStudio.placeLinks(app, neighbours);
        app.showUnsaved?.();
        if (shown) await app.showMap();
        app.undergroundChanged();
    },

    /** Randomize beside the seed (Map setup): a new seed in the draft, made by Remake caverns…. */
    randomizeSeed(app, id) {
        const map = app.underground.find(id);
        if (!map || map.busy || app.viewOnly || map.carried || !map.makeable) return;
        map.redraft({ seed: UndergroundFile.randomSeed() });
        app.view?.render(["context"]);
    },

    /**
     * Remake caverns… (Map setup): the draft's band, settings and seed made, asked first (board
     * Sb4b), one undo step. Answered no, the draft is kept.
     */
    remake(app, id) {
        const map = app.underground.find(id);
        if (!map?.drafting) return;
        const { band, settings, seed } = map.drafted;
        return UndergroundStudio.change(app, id, { band, settings, seed });
    },

    /** Refresh from surface… (Map setup, the overview's inspector; board Sb4b): asks first, then refreshes. */
    async refresh(app, id) {
        const { i18n } = platform;
        const map = app.underground.find(id);
        if (!map?.stale || map.busy || app.viewOnly) return;
        const ok = await platform.dialogs.confirm({
            title: i18n.format("FILRODENSWMB.UI.UndergroundRefreshTitle", { map: map.names.full }),
            content: await platform.templates.render(`${DIALOGS}refresh-underground.hbs`, { keeps: keepsLine(map) }),
            confirmLabel: i18n.localize("FILRODENSWMB.UI.UndergroundRefresh"),
            confirmIcon: "fwmb-icon fwmb-icon--sync",
            destructive: false,
        });
        if (ok) await UndergroundStudio.refreshNow(app, id);
    },

    /**
     * Makes an Underground map again from the surface as it is now, without asking (Generate all,
     * whose dialogue named it, and Refresh from surface once confirmed). One undo step on it.
     * @returns {Promise<boolean>} Whether it was refreshed.
     */
    async refreshNow(app, id) {
        const map = app.underground.find(id);
        if (!map?.stale || map.busy || app.viewOnly) return false;
        await app.startWork?.(platform.i18n.localize("FILRODENSWMB.UI.UndergroundRefreshing"));
        try {
            const before = WorldLinks.all(app);
            const done = await map.refresh();
            if (!done) return false;
            // Its generated links placed again, and the top band's cave mouths read again (Sub B2b3)
            UndergroundStudio.placeLinks(app, [map.id], { reread: true });
            UndergroundStudio.record(map, done, "FILRODENSWMB.UI.UndergroundUndoRefresh", {}, WorldLinks.stepOf(app, before));
            app.showUnsaved?.();
            app.undergroundChanged();
            return true;
        } finally {
            app.endWork?.();
        }
    },

    /**
     * Records one of the map's own steps (Remake caverns, Refresh from surface, a rename, Cavern
     * fracture) in its history, and in its document's ledger, which orders them with its tunnels'
     * steps (Sub B2b1), so Undo steps back through both in the order they were made.
     * @param {object} map
     * @param {{before: object}} done
     * @param {string} key - The step's name, for Undo's tooltip.
     * @param {object} [values] - The name's values (a cavern's name).
     * @param {{before: object[], after: object[]}} [links] - The world's links the step placed again (WorldLinks.stepOf), put back with it.
     * @param {{minX: number, minY: number, maxX: number, maxY: number}|null} [bounds] - The map pixels it changed (a stroke, a cavern), which hovering Undo or Redo outlines (Sub B2b4).
     */
    record(map, done, key, values = {}, links = undefined, bounds = null) {
        LayerHistory.push(map, { type: "refresh", snapshot: done.before, label: { key, values }, ...(links ? { links } : {}), ...(bounds ? { bounds } : {}) });
        const document = map.document;
        document.globalHistoryLedger.push(UndergroundStudio.LEDGER);
        document.globalRedoLedger = [];
        if (document.globalHistoryLedger.length > FILRODENSWMB.LIMITS.HISTORY_MAX) document.globalHistoryLedger.shift();
    },

    /**
     * The generator's links placed again for some maps (all when none are named; Sub B2b3), and
     * every link the maps' new order refuses dropped (a shaft between bands no longer neighbours).
     * Part of the step that called it.
     * @param {object} app
     * @param {string[]|null} maps
     * @param {{reread?: boolean}} [options] - Read the surface again above every cave mouth on these maps.
     * @returns {object[]} The links that went.
     */
    placeLinks(app, maps, { reread = false } = {}) {
        if (app.world?.held) return [];
        const before = WorldLinks.all(app);
        WorldLinks.generate(app, { maps, reread });
        const now = new Set(WorldLinks.all(app).map((link) => link.id));
        return before.filter((link) => !now.has(link.id));
    },

    /** The bands right above and below a band, by id (those it has). */
    neighbours(app, id) {
        const bands = WorldLinks.maps(app).bands;
        const at = bands.indexOf(id);
        return at < 0 ? [] : [bands[at - 1], bands[at + 1]].filter(Boolean);
    },

    /** The ledger's name for an Underground map's own steps (see record). */
    LEDGER: "underground",

    /**
     * One of Map setup's Terrain card's settings changed (Sub B2b1, B2b1b): Cavern fracture (the
     * caverns drawn again), Water level (the floor drawn again, the generated tunnels flooded or
     * dried by it) or Lakes (the floor drawn again); nothing remade, one undo step.
     * @param {object} app
     * @param {string} id
     * @param {"fracture"|"waterLevel"|"lakes"} key
     * @param {number} value - 0 to 1.
     */
    async terrain(app, id, key, value) {
        const map = app.underground.find(id);
        if (!map || map.busy || app.viewOnly || map.carried) return;
        const done = await map.setTerrain(key, value);
        if (!done) return app.view?.render(["context"]);
        UndergroundStudio.record(map, done, TERRAIN_UNDO[key]);
        app.showUnsaved?.();
        app.undergroundChanged();
    },

    /**
     * Cavern fracture changed in Map setup (Sub B2b1): see terrain.
     * @param {object} app
     * @param {string} id
     * @param {number} value - 0 to 1.
     */
    fracture(app, id, value) {
        return UndergroundStudio.terrain(app, id, "fracture", value);
    },

    /**
     * A Map setup change: a new name, kept at once (see UndergroundPanel), or Remake caverns…'s
     * band, settings and seed, asked first (board Sb4b) and remade, one undo step. Answered no, or
     * refused (a band that overlaps), the map stays as it was, its draft kept.
     * @param {object} app
     * @param {string} id
     * @param {{name?: string, band?: object, settings?: object, seed?: string}} changes
     */
    async change(app, id, changes) {
        const map = app.underground.find(id);
        if (!map || map.busy || app.viewOnly || ASKING.has(map)) return;
        const back = () => app.view?.render(["context"]);
        // One change asked about at a time (a field's change can fire again as the dialogue takes focus)
        ASKING.add(map);
        try {
            await UndergroundStudio.applyChange(app, map, changes, back);
        } finally {
            ASKING.delete(map);
        }
    },

    /** A Map setup change, once it is the only one being asked about (see change). */
    async applyChange(app, map, changes, back) {
        const { i18n } = platform;
        const remakes = changes.band || changes.settings || changes.seed !== undefined;
        if (remakes) {
            if (map.carried || !map.makeable) return back();
            if (changes.band && app.underground.bandRefusal(changes.band, map.id)) {
                platform.notify.warn(bandRefusalLine(app, app.underground.bandRefusal(changes.band, map.id)));
                return back();
            }
            // A band moved past another map (Ken, 2026-12-03): the map's place by depth changes,
            // and the question says so, naming the maps it passes
            const passed = changes.band ? passedMaps(app, map, changes.band) : [];
            // Its shafts to the maps it leaves go (Sub B2b3)
            const shafts = passed.length ? WorldLinks.on(app, map.id).filter((link) => link.kind === "shaft").length : 0;
            const ok = await platform.dialogs.confirm({
                title: i18n.format("FILRODENSWMB.UI.RemakeCavernsTitle", { map: map.names.full }),
                content: await platform.templates.render(`${DIALOGS}remake-caverns.hbs`, { keeps: keepsLine(map), reorder: passed.length ? i18n.format("FILRODENSWMB.UI.RemakeCavernsReorder", { maps: passed.map((other) => `“${other.names.full}”`).join(", ") }) : null, shafts: shafts ? i18n.format("FILRODENSWMB.UI.RemakeCavernsShafts", { count: shafts }) : null }),
                confirmLabel: i18n.localize("FILRODENSWMB.UI.RemakeCaverns"),
                confirmIcon: "fwmb-icon fwmb-icon--sync",
                destructive: false,
            });
            if (!ok) return back();
        }
        if (remakes) await app.startWork?.(i18n.localize("FILRODENSWMB.UI.RemakingCaverns"));
        try {
            const before = WorldLinks.all(app);
            const done = await map.remake(changes);
            if (!done) return back();
            // Its generated links placed again (Sub B2b3): every band's when it moved past another,
            // whose shafts to its old neighbours go in the same step
            if (remakes) UndergroundStudio.placeLinks(app, changes.band ? null : [map.id]);
            UndergroundStudio.record(map, done, remakes ? "FILRODENSWMB.UI.UndergroundUndoRemake" : "FILRODENSWMB.UI.UndergroundUndoRename", {}, WorldLinks.stepOf(app, before));
            app.showUnsaved?.();
            app.undergroundChanged();
        } finally {
            if (remakes) app.endWork?.();
        }
    },

    /**
     * The open world's Underground maps as the overview's cards and its inspector show them: what
     * it is (its band and number), when it was made from the surface, its marks, when it was saved
     * with its revision, and Refresh from surface… and Remove….
     * @param {object} app
     * @param {string|null} [selected] - The card chosen (WorldRecord.names).
     */
    cards(app, selected = null) {
        const made = (app.underground?.made ?? []).map((map) => ({ ...UndergroundStudio.card(app, map), selected: !!selected && (selected === map.id || (map.mapId && selected === map.mapId)) }));
        // Those left out (FA2), by depth among the rest, each with its card; its notice block offers Make it again…
        const leftOut = (app.underground?.leftOut ?? []).map((held) => ({ ...UndergroundStudio.leftOutCard(app, held), selected: !!selected && selected === held.mapId }));
        return [...made, ...leftOut].sort((a, b) => a.band.top - b.band.top);
    },

    /**
     * A left-out Underground map (FA2) as its overview card and the inspector show it: its name and
     * band from the world's record, why it can't be opened, Make the Underground map again… and
     * Remove map… (each off in view only); no Go to the map.
     * @param {object} app
     * @param {{mapId: string, number: number, name: string, band: object, reason: string, version: number|null}} held
     */
    leftOutCard(app, held) {
        const { i18n } = platform;
        const names = UndergroundFile.names(held, (key, values) => i18n.format(key, values));
        return {
            id: held.mapId,
            icon: UNDERGROUND_ICON,
            go: null,
            mapId: held.mapId,
            name: names.full,
            band: held.band,
            thumbnail: null,
            meta: i18n.format("FILRODENSWMB.UI.OverviewUndergroundMeta", { band: bandWords(app, held.band), number: held.number }),
            saved: "",
            marks: MapMarks.named(MapMarks.of({ leftOut: true })),
            leftOut: true,
            // Remove map… as on a made map's card (FA4b, §8 question 6), off in view only
            remove: { off: app.viewOnly ? app.viewOnlyHint?.() : null },
        };
    },

    /**
     * Make the Underground map again… (FA2): a left-out map made anew from the surface, asked first,
     * saying its own edits are lost. Can't be undone; the old file stays until the world is saved.
     */
    async remakeLeftOut(app, mapId) {
        const { i18n } = platform;
        const held = app.underground?.leftOutMap(mapId);
        if (!held || app.viewOnly) return;
        const name = UndergroundFile.names(held, (key, values) => i18n.format(key, values)).full;
        const ok = await platform.dialogs.confirm({
            title: i18n.format("FILRODENSWMB.UI.UndergroundRemakeTitle", { map: name }),
            content: `<p>${platform.utils.escapeHtml(i18n.format("FILRODENSWMB.UI.UndergroundRemakeBody", { map: `“${name}”` }))}</p>`,
            confirmLabel: i18n.localize("FILRODENSWMB.UI.UndergroundRemakeConfirm"),
            confirmIcon: "fwmb-icon fwmb-icon--sync",
            destructive: true,
        });
        if (!ok) return;
        await app.startWork?.(i18n.localize("FILRODENSWMB.UI.AddMapMaking"));
        let map;
        try {
            map = await app.underground.remake(mapId);
        } finally {
            app.endWork?.();
        }
        if (!map) {
            platform.notify.warn(i18n.localize("FILRODENSWMB.UI.AddMapFailed"));
            return;
        }
        UndergroundStudio.placeLinks(app, [map.id]);
        app.showUnsaved?.();
        app.undergroundChanged();
    },

    /** One Underground map as its overview card and the inspector show it. */
    card(app, map) {
        const { i18n } = platform;
        const record = (app.world?.maps ?? []).find((each) => each.id && each.id === map.mapId) ?? null;
        const saved = Date.parse(record?.savedAt ?? "");
        const madeAt = Date.parse(map.file.madeAt ?? "");
        const summary = map.summary;
        const off = app.viewOnly ? app.viewOnlyHint?.() : null;
        return {
            id: map.id,
            icon: UNDERGROUND_ICON,
            go: "showLayer",
            mapId: map.id,
            name: map.names.full,
            thumbnail: UndergroundStudio.thumbnail(map),
            meta: i18n.format("FILRODENSWMB.UI.OverviewUndergroundMeta", { band: bandWords(app, map.band), number: map.number }),
            detail: map.carried ? i18n.localize("FILRODENSWMB.UI.OverviewUndergroundCarried") : Number.isFinite(madeAt) ? i18n.format("FILRODENSWMB.UI.OverviewUndergroundMade", { when: WorldsPanel.savedLabel(madeAt) }) : null,
            holds: summary ? i18n.format("FILRODENSWMB.UI.OverviewUndergroundHolds", { caverns: summary.caverns.toLocaleString(i18n.lang), tunnels: (summary.tunnels.main + summary.tunnels.side).toLocaleString(i18n.lang) }) : null,
            saved: [Number.isFinite(saved) ? WorldsPanel.savedLabel(saved) : i18n.localize("FILRODENSWMB.UI.OverviewNotSaved"), record?.revision ? i18n.format("FILRODENSWMB.UI.WorldMapRevision", { revision: record.revision }) : null].filter(Boolean).join(" · "),
            marks: MapMarks.named(MapMarks.forMap(app, map.id)),
            band: map.band,
            remove: { off },
        };
    },

    /**
     * An Underground map's thumbnail: its floor drawn as its picture is (its biomes, relief and dark
     * water, every part shown), with no surface beneath,
     * at most THUMBNAIL_SIDE on its long side, kept until its floor is made again (the map changes,
     * or the world's underground biomes; Sub B2b2).
     * @param {object} map - An UndergroundMap.
     * @returns {string|null} A data URL.
     */
    thumbnail(map) {
        if (!map?.exists) return null;
        const floor = map.floor();
        const kept = map.drawnThumbnail;
        if (kept?.floor === floor) return kept.url;
        const url = RasterThumbnail.of(UndergroundFloor.pixels(floor), floor.width, floor.height);
        map.drawnThumbnail = { floor, url };
        return url;
    },

    /**
     * The Geology map's thumbnail (B2a1's finding: it had none): its rock drawn as its picture is,
     * with water in its colour, kept until its rock or the world's types change.
     * @returns {string|null} A data URL.
     */
    geologyThumbnail(app) {
        const geology = app.geology;
        if (!geology?.exists) return null;
        const raster = geology.made.raster;
        const types = GeologyTypes.current;
        const kept = geology.drawnThumbnail;
        if (kept?.raster === raster && kept.types === types) return kept.url;
        const url = RasterThumbnail.of(GeologyLayer.pixels(raster, false, types), app.mapWidth, app.mapHeight);
        geology.drawnThumbnail = { raster, types, url };
        return url;
    },
});

/** Whether the open world is a root world, over which a network can be built (see Realm.coversRoot). */
function isRoot(app) {
    const world = app.uiState?.world ?? null;
    if (!world) return true;
    const zoom = Number(world.zoom) > 0 ? Number(world.zoom) : 1;
    const rootW = Number(world.rootW) > 0 ? Number(world.rootW) : app.mapWidth / zoom;
    const rootH = Number(world.rootH) > 0 ? Number(world.rootH) : app.mapHeight / zoom;
    return !(Number(world.originX) || 0) && !(Number(world.originY) || 0) && Math.abs(app.mapWidth / zoom - rootW) < 1 && Math.abs(app.mapHeight / zoom - rootH) < 1;
}

/**
 * The world's other Underground maps a band moved to passes (Map setup's band moved past another
 * map, Sub B2a2b1): those between its old place and its new one, top first.
 * @returns {object[]}
 */
/** What of the reader's a remake keeps (Sub B2b1), in words, or null when they have none. */
function keepsLine(map) {
    const own = map?.summary?.own;
    if (!own || !(own.caverns || own.tunnels)) return null;
    const number = (value) => value.toLocaleString(platform.i18n.lang);
    return platform.i18n.format("FILRODENSWMB.UI.UndergroundKeeps", { caverns: number(own.caverns), tunnels: number(own.tunnels) });
}

export function passedMaps(app, map, band) {
    const eps = 1e-9;
    const down = band.top > map.band.top;
    return app.underground.ordered.filter((other) => {
        if (other.id === map.id) return false;
        // Moving down, a map between the old band's bottom and the new one's top; moving up, the reverse
        return down ? other.band.top >= map.band.bottom - eps && other.band.bottom <= band.top + eps : other.band.bottom <= map.band.top + eps && other.band.top >= band.bottom - eps;
    });
}

/** "0.5 to 2 km down", in the map's unit. */
export function bandWords(app, band) {
    const { i18n } = platform;
    const unit = mapUnitOf(app.uiState);
    return i18n.format("FILRODENSWMB.UI.UndergroundBandDown", { top: bandDepth(unit, band.top), bottom: bandDepth(unit, band.bottom), unit: unit.name });
}

/** Why a band was refused, in words (see UndergroundMaps.bandRefusal). */
export function bandRefusalLine(app, refusal) {
    const { i18n } = platform;
    if (!refusal) return null;
    if (refusal.reason === "overlap") return i18n.format("FILRODENSWMB.UI.BandOverlaps", { map: refusal.map.names.full, band: bandWords(app, refusal.map.band) });
    const unit = mapUnitOf(app.uiState);
    return i18n.format("FILRODENSWMB.UI.BandLimits", { top: bandDepth(unit, BAND_LIMITS.TOP_KM), bottom: bandDepth(unit, BAND_LIMITS.BOTTOM_KM), thick: bandDepth(unit, BAND_LIMITS.MIN_KM), unit: unit.name });
}

/**
 * Checks the band as it is changed (Add a map…, board Sb1b): the refusal said under the gauge and
 * the action off while the band can't be given. The gauge never draws a band that overlaps or
 * lies outside the limits (Sub B2a2b1), so this is a guard only. The band's row on the gauge takes
 * the name as it is typed, or the one it goes by without one.
 */
function bindBandCheck(app, element, exceptId, actionSelector, placeholder) {
    const root = element?.closest?.("dialog") ?? element;
    const band = root?.querySelector?.('[name="band"]');
    const name = root?.querySelector?.('[name="name"]');
    const line = root?.querySelector?.("[data-band-refusal]");
    const action = root?.querySelector?.(actionSelector);
    if (!band) return;
    const sync = () => {
        const [top, bottom] = band.value.split(",").map(Number);
        const refusal = app.underground.bandRefusal({ top, bottom }, exceptId);
        if (line) {
            line.textContent = bandRefusalLine(app, refusal) ?? "";
            line.hidden = !refusal;
        }
        if (action) action.disabled = !!refusal;
        const shown = root.querySelector("[data-gauge-band] .fwmb-map-stack-name");
        if (shown && name) shown.textContent = name.value.trim() || placeholder;
    };
    root.addEventListener("input", sync);
    root.addEventListener("change", sync);
    sync();
}
