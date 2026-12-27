// The Saving and backups page: the foot of Worlds with its Backups section, and the Restore dialogue.
import { MAP } from "./_common.mjs";

export default [
    {
        slug: "saving-and-backups-block",
        start: MAP.finished,
        caption: "The foot of Worlds on the web: Back up all and Restore…, and the Backups section.",
        action: [{ do: "tool", tool: "manage" }],
        screenshot: { region: "panel" },
    },
    {
        slug: "restore-backup",
        start: MAP.finished,
        caption: "Restoring a backup: worlds you already have are marked.",
        action: [
            { do: "tool", tool: "manage" },
            { do: "download", target: '[data-region="context"] [data-action="backUpMaps"]', file: "fwmb-wiki-backup.zip" },
            { do: "chooseFile", target: '[data-region="context"] [data-action="restoreBackup"]', file: "tmp:fwmb-wiki-backup.zip" },
            { do: "waitForDialog" },
        ],
        settle: false,
        screenshot: { region: "dialog", pad: 8 },
        after: [{ do: "dialog", button: "cancel" }],
    },
];
