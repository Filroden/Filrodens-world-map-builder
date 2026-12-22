import { platform } from "../../../platform/index.js";
import { getCustomPinIconEntries } from "../../../kernel/data/pinIcons.js";
import { Backup } from "./Backup.js";
import { MapNames } from "./MapNames.js";
import { MapPackage } from "./MapPackage.js";
import { WorldAccess } from "../../../kernel/worlds/WorldAccess.js";
import { WorldMigration } from "./WorldMigration.js";

/**
 * Version 4's saved maps on the web, as the World studio handles them (WS; the web host finds and
 * reads them, see src/platform/web/versionFour.js): those saved in v4 after v5 copied its maps,
 * brought in from Worlds, and all of them saved to a file when the copy itself could not be made.
 */
export class EarlierMaps {
    /** How many maps v4 has saved since they were copied (none on a host that never had v4's). */
    static async count() {
        return (await platform.keeping?.later?.ids())?.length ?? 0;
    }

    /**
     * Brings them in, each as a new world under a name of its own, so none of v5's is written over.
     * A regional map goes under its parent's new copy, or under its parent's world here when the
     * parent has not changed.
     * @returns {Promise<{done: number, failed: number}>}
     */
    static async bringIn() {
        const result = await WorldAccess.exclusive("v4-later", () => EarlierMaps.#bringIn());
        await WorldMigration.run();
        return result;
    }

    static async #bringIn() {
        const { later } = platform.keeping;
        const taken = [...MapNames.namesIn(await platform.store.getSavedMaps()), ...(await platform.store.listWorlds()).map((world) => world.name)];
        const saved = new Set((await platform.store.listMaps()).map((map) => map.id));
        const newIds = new Map();
        return later.each(async (record) => {
            const name = MapNames.unique(record.name || platform.i18n.localize("FILRODENSWMB.UI.UnnamedMap"), taken, (base, number) => platform.i18n.format("FILRODENSWMB.UI.NumberedMapName", { name: base, number }));
            const parentId = record.mapData?.parentId ?? null;
            const mapData = { ...record.mapData, parentId: newIds.get(parentId) ?? (saved.has(parentId) ? parentId : null) };
            const made = await platform.store.saveMapData(name, mapData, null, { owners: record.owners ?? null, modelRun: record.modelRun ?? null });
            if (!made) throw new Error("The map could not be saved.");
            newIds.set(record.id, made.id);
            taken.push(name);
        });
    }

    /**
     * v4's maps as one backup file, which Restore from backup reads in v5 (Backup.packJson).
     * @param {{all: () => Promise<object[]>}} maps - v4's records.
     * @returns {Promise<{name: string, bytes: Uint8Array}>}
     */
    static async backup(maps) {
        const files = [];
        for (const { id, name, mapData, owners, modelRun } of await maps.all()) {
            if (!mapData) continue;
            const { file } = await MapPackage.prepare({ mapData, owners: owners ?? {}, modelRun: modelRun ?? null, name, icons: getCustomPinIconEntries(), mode: "keep" });
            files.push({ id, name, parentId: mapData.parentId ?? null, file });
        }
        const bytes = Backup.packJson({ maps: files, app: platform.module.host, version: platform.module.version });
        return { name: Backup.fileName().replace(/\.zip$/, ".json"), bytes };
    }
}
