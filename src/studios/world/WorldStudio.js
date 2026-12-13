/**
 * The World studio as the shell registers it: its definition (definition.js), the controller that
 * draws and runs it (MapStudio, for now the whole World studio in one controller), and what it
 * prepares before any studio opens: the saved maps made into worlds (WorldMigration); and its own
 * settings (the Generate guard's kept answer). Prepared or created, it hands the Foundry store how
 * a world's page names its engine, and Worlds how a map's journal entry is named (FA4b).
 */
import { MapStudio } from "./app/MapStudio.js";
import { WORLD_DEFINITION } from "./definition.js";
import { WorldMigration } from "./data/WorldMigration.js";
import { GenerateGuard } from "./app/GenerateGuard.js";
import { MapKinds } from "./app/MapKinds.js";
import { TerrainVersion } from "./tools/TerrainVersion.js";
import { Worlds } from "../../kernel/worlds/Worlds.js";
import { platform } from "../../platform/index.js";

/** How a world's Foundry page names its engine (see the Foundry store's setDescriber). */
const JOURNAL_DESCRIBER = Object.freeze({
    engineNameKey: (engine) => TerrainVersion.ENGINE_NAMES[engine] ?? null,
});

/**
 * Hands the store the describer (the web's store writes no journal, so has no setter), and Worlds
 * each map's title from its card, which names its journal entry "{world}: {map}" when a world is
 * renamed or copied (see Worlds.titleOf).
 */
const describeJournals = () => {
    platform.store?.setDescriber?.(JOURNAL_DESCRIBER);
    Worlds.titleOf = (card) => MapKinds.titleOf(card);
};

export const WorldStudio = Object.freeze({
    definition: WORLD_DEFINITION,
    create: (shell) => {
        describeJournals();
        return new MapStudio(shell);
    },
    prepare: () => {
        describeJournals();
        return WorldMigration.run();
    },
    registerSettings: () => {
        GenerateGuard.registerSettings();
        // The What (Map only or Report) last chosen on each map type, as its kind names it (FA4d)
        for (const kind of MapKinds.all()) platform.settings.register(kind.export.what, { scope: "client", config: false, type: String, default: "map" });
    },
});
