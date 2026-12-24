import { FILRODENSWMB } from "../config.js";
import { platform } from "../platform/index.js";

/**
 * The notice that version 5 is coming, in both hosts: shown as the studio opens, to a user with
 * saved maps, until they put it away. What it warns of differs by host: the web version of 5 copies
 * version 4's maps and leaves them as they were, while in Foundry version 5 works on the world's own.
 */
export class VersionFiveNotice {
    /**
     * Whether it has been put away. Kept per user in Foundry, since each world has its own maps to
     * back up and each GM their own answer; in the browser on the web.
     */
    static SETTING = "versionFiveNotice";

    static registerSettings() {
        platform.settings.register(this.SETTING, { scope: "user", config: false, type: Boolean, default: false });
    }

    /**
     * Shows the notice, if it is due. Remind me later, like closing it, brings it back the next
     * time the studio opens.
     * @param {object} studio - The studio, just opened.
     */
    static async offer(studio) {
        try {
            if (platform.settings.get(this.SETTING)) return;
            if (!(await platform.store.getSavedMaps()).length) return;
            // The studio may have been closed meanwhile
            if (!studio.root) return;
            const choice = await this.#ask();
            if (choice === "later") return;
            await platform.settings.set(this.SETTING, true);
            if (choice === "backUp") await studio._onBackUpMaps();
        } catch (error) {
            // Never in the way of the studio
            console.warn("FWMB | The version 5 notice could not be shown:", error);
        }
    }

    static #ask() {
        const { i18n } = platform;
        const text = (key) => platform.utils.escapeHtml(i18n.localize(key));
        const onWeb = platform.module.host === "web";
        const change = onWeb ? "FILRODENSWMB.UI.VersionFiveChangeWeb" : "FILRODENSWMB.UI.VersionFiveChangeFoundry";
        const strong = (words) => `<strong>${words}</strong>`;
        // In Foundry the world is backed up as well: its maps are the ones version 5 will work on
        const backUp = onWeb
            ? strong(text("FILRODENSWMB.UI.VersionFiveBackUpWeb"))
            : `${strong(text("FILRODENSWMB.UI.VersionFiveBackUpFoundry"))} ${i18n.format("FILRODENSWMB.UI.VersionFiveBackUpFoundryHow", { button: strong(text("FILRODENSWMB.UI.BackUpAllMaps")) })}`;
        const link = `<a class="fwmb-help-link" href="${FILRODENSWMB.HELP.VERSION_FIVE}" target="_blank" rel="noopener">${text("FILRODENSWMB.UI.VersionFiveRead")}<i class="fwmb-icon fwmb-icon--open-in-new" aria-hidden="true"></i><span class="fwmb-visually-hidden">${text("FILRODENSWMB.UI.HelpNewTab")}</span></a>`;
        return platform.dialogs.choose({
            title: i18n.localize("FILRODENSWMB.UI.VersionFiveTitle"),
            content: `<p>${text("FILRODENSWMB.UI.VersionFiveBrings")}</p><p>${text(change)}</p><p>${backUp}</p><p>${link}</p>`,
            classes: ["fwmb", "fwmb-version-five-dialog"],
            buttons: [
                { action: "later", label: i18n.localize("FILRODENSWMB.UI.VersionFiveLater"), tone: "caution" },
                { action: "gotIt", label: i18n.localize("FILRODENSWMB.UI.VersionFiveGotIt") },
                { action: "backUp", label: i18n.localize("FILRODENSWMB.UI.BackUpAllMaps"), icon: "fwmb-icon fwmb-icon--file-export", tone: "positive", default: true },
            ],
            dismissed: "later",
        });
    }
}
