/**
 * A page making way for a newer version. Version 5 keeps its worlds in a database of its own and
 * copies version 4's maps into it only while no tab holds version 4's (`fwmb-maps`), so it asks for
 * that database one version up and waits until this page's connection closes. The connection is
 * closed as soon as nothing here would be lost: at once when nothing is unsaved, otherwise once the
 * user has saved or chosen not to.
 */

/** How often a page holding on looks whether its work is saved or finished, in milliseconds. */
const LOOK_MS = 1000;

/**
 * Reloads the page for a newer version, asking first about unsaved changes.
 *
 * @param {object} options
 * @param {{isDirty: boolean, saveCurrentMap: () => Promise<boolean>}|null} options.studio
 * @param {string} options.title - The question's title, already localised.
 * @param {string} options.text - And what it says.
 * @param {object} options.platform
 * @param {() => void} options.reload - Reloads the page without the browser asking again.
 * @returns {Promise<boolean>} Whether the page is reloading.
 */
export async function askToReload({ studio, title, text, platform, reload }) {
    if (studio?.isDirty) {
        const { dialogs, i18n } = platform;
        const choice = await dialogs.choose({
            title,
            content: `<p>${text}</p>`,
            classes: ["fwmb", "fwmb-newer-dialog"],
            buttons: [
                { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel"), icon: "fwmb-icon fwmb-icon--cancel", tone: "caution" },
                { action: "reload", label: i18n.localize("FILRODENSWMB.Web.ReloadWithoutSaving"), icon: "fwmb-icon fwmb-icon--delete", tone: "negative" },
                { action: "save", label: i18n.localize("FILRODENSWMB.Web.SaveAndReload"), icon: "fwmb-icon fwmb-icon--save", tone: "positive", default: true },
            ],
            dismissed: "cancel",
        });
        if (choice === "save" ? !(await studio.saveCurrentMap()) : choice !== "reload") return false;
    }
    reload();
    return true;
}

/**
 * @param {object} options
 * @param {object} options.studio - The studio (see MapStudio).
 * @param {() => void} options.close - Closes the database.
 * @param {() => void} options.showPage - Covers the page with the message that a newer version is open.
 * @param {object} options.platform
 * @param {() => void} options.reload - Reloads the page without the browser asking about unsaved changes.
 * @returns {() => Promise<void>} Called when a newer version asks for the database.
 */
export function createLetGo({ studio, close, showPage, platform, reload, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
    let going = false;
    const isBusy = () => (studio.processingTasks ?? 0) > 0;

    return async function letGo() {
        if (going) return;
        going = true;
        const { i18n } = platform;
        let asked = false;
        while (studio.isDirty || isBusy()) {
            // Work under way (a save, a run) is let finish before anything is asked
            if (!isBusy() && !asked) {
                asked = true;
                const title = i18n.localize("FILRODENSWMB.Web.VersionFiveOpenTitle");
                const text = i18n.localize("FILRODENSWMB.Web.VersionFiveOpenUnsaved");
                if (await askToReload({ studio, title, text, platform, reload })) return;
                // Put off: version 5 waits, and this page lets go when its changes are saved
                if (studio.isDirty) platform.notify.info(i18n.localize("FILRODENSWMB.Web.VersionFiveWaiting"), { permanent: true });
                continue;
            }
            await wait(LOOK_MS);
        }
        // Closed first, and with nothing awaited before it when nothing is unsaved: version 5 then
        // finds the database free, and never has to say that it is waiting
        close();
        studio.destroy();
        showPage();
    };
}
