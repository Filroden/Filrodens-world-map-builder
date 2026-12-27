// The Saving and backups page: the foot of Worlds with its Backups section, the Restore dialogue, and
// from Foundry (supplied) a world's journal.
import { cutRegional, MAP, openWorlds } from "./_common.mjs";

export default [
    {
        slug: "saving-and-backups-block",
        start: MAP.finished,
        caption: "The foot of Worlds on the web: Back up all and Restore…, and the Backups section.",
        action: openWorlds,
        screenshot: { region: "panel" },
    },
    {
        slug: "restore-backup",
        start: MAP.finished,
        fresh: true,
        caption: "Restoring a backup: worlds you already have are marked.",
        action: [
            ...cutRegional([1040, 300], [1440, 740], "The Red Hills"),
            ...openWorlds,
            { do: "download", target: '[data-region="context"] [data-action="backUpMaps"]', file: "fwmb-wiki-backup.zip" },
            { do: "chooseFile", target: '[data-region="context"] [data-action="restoreBackup"]', file: "tmp:fwmb-wiki-backup.zip" },
            { do: "waitForDialog" },
        ],
        settle: false,
        screenshot: { region: "dialog", pad: 8 },
        after: [{ do: "dialog", button: "cancel" }],
    },
    { slug: "worlds-journal", provided: true, caption: "A world's journal in Foundry, in its compendium." },
];
