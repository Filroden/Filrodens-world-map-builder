/**
 * The studios the shell can open, and what each registers: per map type, its tools by stage and
 * mode (Create or Explore), and the occasional tools at the rail's foot. The shell draws the rail
 * and the panel's frame from a studio's registration and never imports a studio's code: the hosts
 * hand it the studios (see src/studios/index.js), and the shell reaches each only through its
 * definition and its create().
 *
 * A studio is { definition, create(shell) }: the definition is made with defineStudio (below), and
 * create returns the studio's controller, which the shell mounts in its frame (see Shell).
 *
 * Later steps of S0 add what a studio registers beyond its tools (its panels and sections, canvas
 * layers, map kind, save rules and export kinds; `claude/v5-s0-shell-handoff.md` §5).
 */

/** The two modes a tool belongs to: Create (making the map) and Explore (reading it). */
export const MODES = Object.freeze(["create", "explore"]);

/**
 * @typedef {object} ToolDefinition
 * @property {string} id - The tool's id (data-tool, the panel's template name).
 * @property {string|null} stage - The stage it sits in on the rail, or null for an occasional tool.
 * @property {"create"|"explore"} mode - The mode whose rail offers it.
 * @property {string} icon - The mask icon's name (fwmb-icon--<icon>).
 * @property {string} label - The localisation key of its name.
 * @property {string[]} mapTypes - The map types that offer it.
 * @property {{tool: string, reason: string}|null} next - The Next footer: the tool that follows and why.
 * @property {string|Object<string, string>|null} stateWord - What its editing does, by name or by mode.
 * @property {string} [later] - For a part a later step builds, the localisation key of its tooltip:
 *     it is drawn in its place, disabled (S0's placeholders).
 */

/**
 * What Inspect can read on a map type (EX1): its kinds in the list's order, and the ground, the
 * list's last row. The shell's reader (MapReader) gathers every kind at a map point and draws the
 * card and the held list from their rows; the studio's tool (the World studio's InspectView)
 * draws each fold and acts on its links.
 *
 * @typedef {object} InspectKind
 * @property {string} id - The kind's id ("pins", "routes", …).
 * @property {string} icon - The mask icon's name, beside its rows.
 * @property {(app: object, item: object) => string} [iconOf] - An item's own icon, where it differs from the kind's.
 * @property {function(object, number, number): object[]} at - Everything of the kind at a map point,
 *     nearest first, each item carrying a `key` unique on the map (the list is compared by keys).
 * @property {function(object, object): {name: string, kind: string, figure?: string, set?: string, gmOnly?: boolean}} row - An item's line on the card.
 * @property {function(object, object, object): object} fold - An item's fold in the panel.
 * @property {function(object, object): object|null} outline - What the map draws while its fold is hovered.
 *
 * @typedef {object} InspectGround
 * @property {string} icon
 * @property {function(object, number, number): object|null} at - The point's ground, or null off the map.
 * @property {function(object, object): object} row
 * @property {function(object, object, object): object} fold
 *
 * A map type's `inspect` may also give `reads(app)` (FA4d, 10.3): the lines its empty panel
 * says it reads with nothing held (`[{label, value}]`: the Visibility filters, the detail level,
 * Show's parts), none when left out.
 */

/**
 * The map controls a map type offers (the canvas's bottom-end menus): the menus it shows, and the
 * Show menu's parts. The map region is drawn once with every part of every map type's controls,
 * each marked with its id (`data-map-part`), and the parts a map type does not register are
 * hidden while it is in view, so each map type's controls are its own with no markup of its own.
 *
 * @typedef {object} MapControlsDefinition
 * @property {string[]} menus - The menus shown, in the template's order ("visibility", "show", "thematic").
 * @property {string[]} show - The Show menu's parts shown ("terrain", "biomes", "regions", "geology", "underground", "aids", "detail", "otherMaps", …).
 * @property {{layers: string[], lines: string[]}} [thematic] - With the Thematic views menu (FA3, 6.3):
 *     the colour layers and lines it offers on this map type (their ids, as the studio's thematic
 *     views name them).
 */

/**
 * A map type's run (FA3; the World studio's MapRuns): what bringing a map of the type up to date
 * takes, read by Update all, Generate's guard and the notice block (FA4a, decision 69) wherever a
 * map's state shows. The shell checks only its shape; its meaning is the studio's.
 *
 * @typedef {object} RunDefinition
 * @property {function(object, object=): object[]} maps - The world's maps of the type, each with its state.
 * @property {function(object, object[], object=): Promise<object>} run - Brings the maps given up to date.
 * @property {function(object): object[]} reads - The maps its run reads.
 * @property {function(object, string, object): string|null} reason - Why a map is in a state, in words.
 * @property {function(object, object, string, string): object|null} act - The act that fixes a state, by where it shows.
 * @property {function(string, object): string|string[]} shows - The tools whose panel head shows a state's item ("every", or their ids).
 * @property {function(object, object): string|null} effect - What Update all does to a map, in words.
 */

/**
 * What a map type's Report holds as its legend (see MapLegend).
 *
 * @typedef {object} LegendDefinition
 * @property {function(object): {describe: function(object): object}} open - Read once for an export
 *     dialogue, with the studio: the legend of any area (in map pixels) for the report's Legend box,
 *     listing only what that area shows.
 */

/**
 * @typedef {object} StageDefinition
 * @property {string} id
 * @property {string} label - Localisation key.
 * @property {boolean} [numbered] - Whether the panel header numbers its tools ("Shape · 2 of 4").
 * @property {boolean} [optional] - Outside the order of work: no Next leads to its tools.
 */

const fail = (studio, message) => {
    throw new Error(`StudioRegistry: ${studio}: ${message}`);
};

/**
 * Checks and freezes a studio's definition, and gives it the queries the shell and the studio's
 * controller ask of it.
 *
 * @param {object} spec
 * @param {string} spec.id - The studio's id ("world", "local").
 * @param {string} spec.label - Localisation key of its name.
 * @param {string[]} spec.mapTypes - Its map types, the first being the one a new world opens on.
 * @param {StageDefinition[]} spec.stages - The rail's stages, in order.
 * @param {StageDefinition[]} [spec.worldStages] - The world's rail (v5, S0 step 4): its stages, in
 *     order. Their tools are the world's, not a map's: the rail shows them while the world, not
 *     one of its maps, is chosen in the layer switcher, in either mode.
 * @param {ToolDefinition[]} spec.tools - Its tools, in rail order within each stage.
 * @param {object[]} [spec.occasional] - The occasional entries at the rail's foot, in order: a
 *     registered tool ({tool}), a menu ({menu, icon, label}) or an action ({action, icon, label, host}).
 * @param {string[]} [spec.engineInHeader] - Tools whose panel header names the terrain engine.
 * @param {Object<string, {kinds: InspectKind[], ground: InspectGround}>} [spec.inspect] - What
 *     Inspect reads, per map type (EX1); a map type left out has nothing to inspect.
 * @param {Object<string, MapControlsDefinition>} [spec.mapControls] - The map controls each map
 *     type offers; a map type left out offers none of them.
 * @param {Object<string, LegendDefinition>} [spec.legend] - The legend each map type's report
 *     holds; a map type left out has none.
 * @param {Object<string, RunDefinition>} [spec.runs] - Each kind of the world's maps' run, keyed by
 *     its type: the studio's map types, and the maps it holds of another studio's (settlement maps).
 * @param {Object<string, MapKindDefinition>} [spec.maps] - What each of the studio's map types
 *     registers for the save, the cut, transfer, history, thumbnails and pages (FA4b).
 * @returns {Readonly<object>}
 */
export function defineStudio(spec) {
    const { id, label, mapTypes, stages, worldStages = [], tools, occasional = [], engineInHeader = [], inspect = {}, mapControls = {}, legend = {}, runs = {}, maps = {} } = spec;
    if (!id) fail("?", "has no id");
    if (!label) fail(id, "has no label");
    if (!mapTypes?.length) fail(id, "has no map types");
    const worldStageIds = new Set(worldStages.map((stage) => stage.id));
    const stageIds = new Set([...stages, ...worldStages].map((stage) => stage.id));
    const byId = new Map();
    for (const tool of tools) {
        if (byId.has(tool.id)) fail(id, `registers ${tool.id} twice`);
        if (tool.stage !== null && !stageIds.has(tool.stage)) fail(id, `${tool.id} is in an unknown stage (${tool.stage})`);
        if (!MODES.includes(tool.mode)) fail(id, `${tool.id} has no mode`);
        if (!tool.icon || !tool.label) fail(id, `${tool.id} has no icon or label`);
        if (!tool.mapTypes?.length || tool.mapTypes.some((type) => !mapTypes.includes(type))) fail(id, `${tool.id} names a map type the studio does not have`);
        byId.set(tool.id, Object.freeze({ next: null, nexts: null, stateWord: null, lede: null, sameAs: null, ...tool, mapTypes: Object.freeze([...tool.mapTypes]) }));
    }
    for (const tool of byId.values()) {
        if (tool.next && !byId.has(tool.next.tool)) fail(id, `${tool.id}'s Next names ${tool.next.tool}, which it does not register`);
        // A map type's own Next (FA4c, 1.3): a tool registered, on that map type, which the tool is on
        for (const [mapType, own] of Object.entries(tool.nexts ?? {})) {
            if (!tool.mapTypes.includes(mapType)) fail(id, `${tool.id}'s Next for ${mapType} is for a map type it is not on`);
            if (!byId.get(own?.tool)?.mapTypes.includes(mapType)) fail(id, `${tool.id}'s Next for ${mapType} names ${own?.tool}, which that map type does not offer`);
        }
        // Its counterpart on another map type (FA2, 1.1): a tool registered, itself naming none
        if (tool.sameAs && (!byId.has(tool.sameAs) || byId.get(tool.sameAs).sameAs)) fail(id, `${tool.id} is the same as ${tool.sameAs}, which it does not register as a tool of its own`);
    }
    for (const entry of occasional) {
        if (entry.tool && byId.get(entry.tool)?.stage !== null) fail(id, `occasional ${entry.tool} is not an occasional tool`);
    }

    const inspectByType = checkInspect(id, mapTypes, inspect);
    const controlsByType = checkMapControls(id, mapTypes, mapControls);
    const legendByType = checkLegend(id, mapTypes, legend);
    const runByType = checkRuns(id, runs);
    const kindByType = checkMaps(id, mapTypes, maps);

    // The world's tools are either mode's: the world is edited and read from the same rail
    const offered = (tool, mapType, mode) => tool.mapTypes.includes(mapType) && (mode == null || tool.mode === mode || worldStageIds.has(tool.stage));
    const freezeStage = (stage) => Object.freeze({ numbered: true, optional: false, ...stage });

    return Object.freeze({
        id,
        label,
        mapTypes: Object.freeze([...mapTypes]),
        stages: Object.freeze(stages.map(freezeStage)),
        worldStages: Object.freeze(worldStages.map((stage) => freezeStage({ numbered: false, ...stage }))),
        occasional: Object.freeze(occasional.map((entry) => Object.freeze({ ...entry }))),
        engineInHeader: Object.freeze([...engineInHeader]),

        /** Every tool the studio registers, in order. */
        tools: Object.freeze([...byId.values()]),

        /** A tool by id, or null. */
        tool(toolId) {
            return byId.get(toolId) ?? null;
        },

        /** Whether a map type offers a tool (in a mode, or in either when mode is null). */
        offers(toolId, mapType, mode = null) {
            const tool = byId.get(toolId);
            return !!tool && offered(tool, mapType, mode);
        },

        /** A stage by id (a map's or the world's), or null. */
        stage(stageId) {
            return this.stages.find((stage) => stage.id === stageId) ?? this.worldStages.find((stage) => stage.id === stageId) ?? null;
        },

        /** Whether a tool is the world's (on the world's rail) rather than a map's. */
        isWorldTool(toolId) {
            return worldStageIds.has(byId.get(toolId)?.stage);
        },

        /** The world's rail for a map type: its stages, each with its tools in order (empty ones left out). */
        worldRail(mapType) {
            return this.worldStages
                .map((stage) => ({ ...stage, tools: this.tools.filter((tool) => tool.stage === stage.id && tool.mapTypes.includes(mapType)) }))
                .filter((stage) => stage.tools.length);
        },

        /**
         * The rail's stages for a map type and mode, each with its tools in order (empty stages
         * left out). Mode null gives every mode's stages, as the rail draws them until the mode
         * switch arrives (S0 step 3).
         */
        railStages(mapType, mode = null) {
            return this.stages
                .map((stage) => ({ ...stage, tools: this.tools.filter((tool) => tool.stage === stage.id && offered(tool, mapType, mode)) }))
                .filter((stage) => stage.tools.length);
        },

        /** The tools of a tool's stage that a map type offers in a mode, in order. */
        stageTools(toolId, mapType, mode = null) {
            const tool = byId.get(toolId);
            return tool?.stage ? this.tools.filter((entry) => entry.stage === tool.stage && offered(entry, mapType, mode)) : [];
        },

        /**
         * The tool to show after switching to another map type (decision 21): the same tool where
         * the new map type offers it, else its counterpart there (a tool registered `sameAs` it, or
         * the one it is `sameAs`, or another `sameAs` that one: FA2, 1.1), else the first tool of its
         * stage there, else the first tool of the first stage.
         */
        toolForMapType(toolId, mapType, mode = null) {
            if (this.offers(toolId, mapType, mode)) return toolId;
            const tool = byId.get(toolId);
            const pair = tool ? (tool.sameAs ?? tool.id) : null;
            const counterpart = pair ? this.tools.find((entry) => (entry.sameAs ?? entry.id) === pair && offered(entry, mapType, mode)) : null;
            if (counterpart) return counterpart.id;
            const sameStage = tool?.stage ? this.tools.find((entry) => entry.stage === tool.stage && offered(entry, mapType, mode)) : null;
            if (sameStage) return sameStage.id;
            return this.railStages(mapType, mode)[0]?.tools[0]?.id ?? null;
        },

        /** What Inspect reads on a map type ({kinds, ground}), or null when it reads nothing there. */
        inspectFor(mapType) {
            return inspectByType.get(mapType) ?? null;
        },

        /** The map controls a map type offers ({menus, show}); none for a map type that registers none. */
        mapControlsFor(mapType) {
            return controlsByType.get(mapType) ?? NO_MAP_CONTROLS;
        },

        /** The legend a map type's report holds ({open}), or null when it registers none. */
        legendFor(mapType) {
            return legendByType.get(mapType) ?? null;
        },

        /** A map type's run (see RunDefinition), or null when it registers none. */
        runFor(mapType) {
            return runByType.get(mapType) ?? null;
        },

        /** A map type's kind (see MapKindDefinition), or null when it registers none. */
        mapKindFor(mapType) {
            return kindByType.get(mapType) ?? null;
        },
    });
}

/** A map type with no map controls: no menus, nothing to show. */
const NO_MAP_CONTROLS = Object.freeze({ menus: Object.freeze([]), show: Object.freeze([]), thematic: null });

/** Checks and freezes a studio's `mapControls` registration (see MapControlsDefinition), by map type. */
function checkMapControls(studio, mapTypes, mapControls) {
    const byType = new Map();
    for (const [mapType, entry] of Object.entries(mapControls)) {
        if (!mapTypes.includes(mapType)) fail(studio, `mapControls names a map type the studio does not have (${mapType})`);
        for (const list of ["menus", "show"]) {
            const ids = entry?.[list];
            if (!Array.isArray(ids) || ids.some((part) => typeof part !== "string" || !part)) fail(studio, `mapControls for ${mapType} has no ${list} list`);
            if (new Set(ids).size !== ids.length) fail(studio, `mapControls for ${mapType} names a ${list} part twice`);
        }
        if (entry.show.length && !entry.menus.includes("show")) fail(studio, `mapControls for ${mapType} has Show parts but no Show menu`);
        // Thematic views' layers and lines (FA3, 6.3), with its menu
        let thematic = null;
        if (entry.thematic !== undefined) {
            if (!entry.menus.includes("thematic")) fail(studio, `mapControls for ${mapType} lists thematic views but has no Thematic views menu`);
            for (const list of ["layers", "lines"]) {
                const ids = entry.thematic?.[list];
                if (!Array.isArray(ids) || ids.some((part) => typeof part !== "string" || !part)) fail(studio, `mapControls for ${mapType} has no thematic ${list} list`);
            }
            thematic = Object.freeze({ layers: Object.freeze([...entry.thematic.layers]), lines: Object.freeze([...entry.thematic.lines]) });
        }
        byType.set(mapType, Object.freeze({ menus: Object.freeze([...entry.menus]), show: Object.freeze([...entry.show]), thematic }));
    }
    return byType;
}

/** Checks and freezes a studio's `runs` registration (see RunDefinition), by map type. */
function checkRuns(studio, runs) {
    const byType = new Map();
    for (const [mapType, entry] of Object.entries(runs)) {
        // What its notice block items say and do (FA4a, decision 69; see MapNotices): its reason, act, where it shows and what Update all does
        for (const member of ["maps", "run", "reads", "reason", "act", "shows", "effect"]) if (typeof entry?.[member] !== "function") fail(studio, `the run for ${mapType} has no ${member}()`);
        byType.set(mapType, entry);
    }
    return byType;
}

/**
 * @typedef {object} MapKindDefinition
 * What a map type registers (FA4b, decision 70; the World studio's MapKinds says each member):
 * every type its `type`, `title()`, `maps()`, `thumbnail()`, `card` and `page` (each a function,
 * or null until a later track fills it); a layer map (`layer: true`) its `file` (`check`, `read`,
 * `write`), `ready()`, `save()`, `removed()`, `history` (`owner()`, `cancel()`, `after()`, and its
 * `ledger` key or null), `cut` (`taken()`, `print()`, `entries()`), `transfer` (its `key`, a
 * backup folder's name, and `gather()`, `part()`, `toBackup()`, `fromBackup()`, `attach()`),
 * `made()` and `holds()` (its Made and Holds rows, read by its page, its Map setup and its card),
 * `unsaved()` (changes only a save keeps, FA4c), `setup` and `refresh` (`find()`, `can()`,
 * `keeps()`, `run()`, `after()` and its `line`, `working` and `undo` keys; see LayerRefresh), or null.
 * Since FA4d, every type its `readout` (`rows` of `{key, label}`, keys unique among every kind's,
 * `at()` and, optional, `also()`; see MapReadout), and a layer map its `view` (Show's `parts`, its
 * `defaults` with Show the surface's `surface` and `opacity`, `of()` and, optional, `title()`;
 * see MapStudio#setLayerView). Every type its `cartography` (`settings()` and, optional,
 * `decorations()` and `changed()`; see MapCartography) and its `export` (`what`, the client
 * setting remembering its What, unique among every kind's, and `sheetHint`, its Report's hint key).
 */

/** A layer map kind's transfer key: lowercase letters (a backup folder's and the manifest's name). */
const TRANSFER_KEY = /^[a-z]{1,32}$/;

/** Checks a studio's `maps` registration (see MapKindDefinition), by map type. */
function checkMaps(studio, mapTypes, maps) {
    const byType = new Map();
    const ledgers = new Set();
    const keys = new Set();
    const readoutKeys = new Set();
    const whatKeys = new Set();
    const fn = (entry, path, member) => {
        if (typeof entry?.[member] !== "function") fail(studio, `the map kind ${path} has no ${member}()`);
    };
    const fnOrNull = (entry, path, member) => {
        if (entry?.[member] !== null && typeof entry?.[member] !== "function") fail(studio, `the map kind ${path} names ${member} as neither a function nor null`);
    };
    for (const [mapType, entry] of Object.entries(maps)) {
        if (!mapTypes.includes(mapType)) fail(studio, `maps names a map type the studio does not have (${mapType})`);
        if (entry?.type !== mapType) fail(studio, `the map kind for ${mapType} says it is ${entry?.type}`);
        for (const member of ["title", "maps", "thumbnail"]) fn(entry, mapType, member);
        for (const member of ["card", "page"]) fnOrNull(entry, mapType, member);
        if (entry.layer) {
            for (const member of ["check", "read", "write"]) fn(entry.file, `${mapType}'s file`, member);
            for (const member of ["ready", "save", "removed"]) fn(entry, mapType, member);
            for (const member of ["owner", "cancel", "after"]) fn(entry.history, `${mapType}'s history`, member);
            const ledger = entry.history.ledger;
            if (ledger !== null && (typeof ledger !== "string" || !ledger)) fail(studio, `the map kind ${mapType}'s history names no ledger key`);
            if (ledger && ledgers.has(ledger)) fail(studio, `two map kinds keep their steps under the ledger key ${ledger}`);
            if (ledger) ledgers.add(ledger);
            for (const member of ["taken", "print", "entries"]) fn(entry.cut, `${mapType}'s cut`, member);
            for (const member of ["gather", "part", "toBackup", "fromBackup", "attach"]) fn(entry.transfer, `${mapType}'s transfer`, member);
            const key = entry.transfer.key;
            if (typeof key !== "string" || !TRANSFER_KEY.test(key) || keys.has(key)) fail(studio, `the map kind ${mapType}'s transfer key (${key}) is not a folder name of its own`);
            keys.add(key);
            for (const member of ["made", "holds", "unsaved"]) fn(entry, mapType, member);
            fnOrNull(entry, mapType, "setup");
            if (entry.refresh !== null) {
                for (const member of ["find", "can", "keeps", "run", "after"]) fn(entry.refresh, `${mapType}'s refresh`, member);
                for (const member of ["line", "working", "undo"]) if (typeof entry.refresh?.[member] !== "string" || !entry.refresh[member]) fail(studio, `the map kind ${mapType}'s refresh names no ${member} key`);
            }
            // What Show draws of it (FA4d, 6.1): its parts, each in its defaults, and Show the surface at an opacity
            const view = entry.view;
            fn(view, `${mapType}'s view`, "of");
            if (view.title !== undefined) fn(view, `${mapType}'s view`, "title");
            const defaults = view.defaults;
            if (typeof defaults?.surface !== "boolean" || !(defaults.opacity > 0 && defaults.opacity <= 1)) fail(studio, `the map kind ${mapType}'s view has no surface or opacity of 0 to 1 in its defaults`);
            if (!Array.isArray(view.parts) || view.parts.some((part) => typeof defaults[part] !== "boolean")) fail(studio, `the map kind ${mapType}'s view names a part its defaults lack`);
        }
        // The information bar's rows (FA4d, 10.1): each kind's own, their keys unique among every kind's
        const rows = entry.readout?.rows;
        if (!Array.isArray(rows) || !rows.length) fail(studio, `the map kind ${mapType} has no readout rows`);
        fn(entry.readout, `${mapType}'s readout`, "at");
        if (entry.readout.also !== undefined) fn(entry.readout, `${mapType}'s readout`, "also");
        for (const row of rows) {
            if (typeof row?.key !== "string" || !row.key || typeof row.label !== "string" || readoutKeys.has(row.key)) fail(studio, `the map kind ${mapType}'s readout row ${row?.key} has no key of its own or no label`);
            readoutKeys.add(row.key);
        }
        // Its own Cartography (FA4d, §8 question 9): where its scale bar, border and decorations are kept
        fn(entry.cartography, `${mapType}'s cartography`, "settings");
        for (const member of ["decorations", "changed"]) if (entry.cartography[member] !== undefined) fn(entry.cartography, `${mapType}'s cartography`, member);
        // Its image export (FA4d, 11.7 and 11.9): the setting remembering its What, its own, and its Report's hint
        const what = entry.export?.what;
        if (typeof what !== "string" || !what || whatKeys.has(what)) fail(studio, `the map kind ${mapType}'s export names no What setting of its own`);
        whatKeys.add(what);
        if (typeof entry.export.sheetHint !== "string" || !entry.export.sheetHint) fail(studio, `the map kind ${mapType}'s export names no sheet hint`);
        byType.set(mapType, entry);
    }
    return byType;
}

/** Checks and freezes a studio's `legend` registration (see LegendDefinition), by map type. */
function checkLegend(studio, mapTypes, legend) {
    const byType = new Map();
    for (const [mapType, entry] of Object.entries(legend)) {
        if (!mapTypes.includes(mapType)) fail(studio, `legend names a map type the studio does not have (${mapType})`);
        if (typeof entry.open !== "function") fail(studio, `legend for ${mapType} has no open()`);
        byType.set(mapType, Object.freeze({ ...entry }));
    }
    return byType;
}

/** Checks and freezes a studio's `inspect` registration (see InspectKind), by map type. */
function checkInspect(studio, mapTypes, inspect) {
    const byType = new Map();
    for (const [mapType, entry] of Object.entries(inspect)) {
        if (!mapTypes.includes(mapType)) fail(studio, `inspect names a map type the studio does not have (${mapType})`);
        if (!entry?.kinds?.length) fail(studio, `inspect for ${mapType} has no kinds`);
        const ids = new Set();
        for (const kind of entry.kinds) {
            if (!kind?.id) fail(studio, `an inspect kind for ${mapType} has no id`);
            if (ids.has(kind.id)) fail(studio, `inspect for ${mapType} registers ${kind.id} twice`);
            ids.add(kind.id);
            if (!kind.icon) fail(studio, `inspect kind ${kind.id} has no icon`);
            for (const part of ["at", "row", "fold", "outline"]) {
                if (typeof kind[part] !== "function") fail(studio, `inspect kind ${kind.id} has no ${part}()`);
            }
        }
        const ground = entry.ground;
        if (!ground?.icon) fail(studio, `inspect for ${mapType} has no ground`);
        for (const part of ["at", "row", "fold"]) {
            if (typeof ground[part] !== "function") fail(studio, `inspect's ground for ${mapType} has no ${part}()`);
        }
        if (entry.reads !== undefined && typeof entry.reads !== "function") fail(studio, `inspect for ${mapType} names reads as no function`);
        byType.set(mapType, Object.freeze({ kinds: Object.freeze(entry.kinds.map((kind) => Object.freeze({ ...kind }))), ground: Object.freeze({ id: "ground", ...ground }), reads: entry.reads ?? null }));
    }
    return byType;
}

/** The studios the shell can open, by id. */
export class StudioRegistry {
    #studios = new Map();

    /** @param {Array<{definition: object, create: Function}>} [studios] */
    constructor(studios = []) {
        for (const studio of studios) this.register(studio);
    }

    /** Adds a studio ({definition, create}). */
    register(studio) {
        const id = studio?.definition?.id;
        if (!id || typeof studio.create !== "function") throw new Error("StudioRegistry: a studio needs a definition and a create()");
        if (this.#studios.has(id)) throw new Error(`StudioRegistry: ${id} is registered twice`);
        this.#studios.set(id, studio);
        return this;
    }

    /** A studio by id, or null. */
    get(id) {
        return this.#studios.get(id) ?? null;
    }

    /** Every studio's id, in registration order. */
    ids() {
        return [...this.#studios.keys()];
    }
}
