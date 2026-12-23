/**
 * A page making way for a newer version (WS). A later version that opens v5's database one version
 * up is kept waiting until this page's connection closes, so it is closed as soon as nothing here
 * would be lost: at once when nothing is unsaved, otherwise once the user has saved or chosen not
 * to (Ken, 2026-12-22).
 */

/** How often a page holding on looks whether its work is saved or finished, in milliseconds. */
const LOOK_MS = 1000;

/**
 * @param {object} options
 * @param {() => object|null} options.shell - The studio's shell, null before it is mounted.
 * @param {() => void} options.close - Closes the database.
 * @param {() => boolean} [options.writing] - Whether a copy is being written to the folder.
 * @param {{ask: (kind: string) => Promise<string>}} options.page
 * @param {() => object} options.platform
 * @param {() => void} options.reload - Reloads the page without asking about unsaved changes.
 * @returns {() => Promise<void>} Called when a newer version asks.
 */
export function createLetGo({ shell, close, writing = () => false, page, platform, reload, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
    let going = false;

    async function choose() {
        const { dialogs, i18n } = platform();
        return dialogs.choose({
            classes: ["fwmb", "fwmb-newer-dialog"],
            title: i18n.localize("FILRODENSWMB.Web.NewerTitle"),
            content: `<p>${i18n.localize("FILRODENSWMB.Web.NewerUnsaved")}</p>`,
            buttons: [
                { action: "cancel", label: i18n.localize("FILRODENSWMB.UI.Cancel") },
                { action: "reload", label: i18n.localize("FILRODENSWMB.Web.ReloadWithoutSaving"), tone: "negative" },
                { action: "save", label: i18n.localize("FILRODENSWMB.Web.SaveAndReload"), icon: "fwmb-icon fwmb-icon--save", default: true },
            ],
            dismissed: "cancel",
        });
    }

    return async function letGo() {
        if (going) return;
        going = true;
        let asked = false;
        const busy = () => shell()?.isBusy || writing();
        while (shell()?.isDirty || busy()) {
            // Work under way is let finish before anything is asked of it
            if (!busy() && !asked) {
                asked = true;
                const choice = await choose();
                if (choice === "reload" || (choice === "save" && (await shell()?.save()))) {
                    close();
                    reload();
                    return;
                }
                // Put off: the newer tab waits, and this one lets go when its changes are saved
                platform().notify.info(platform().i18n.localize("FILRODENSWMB.Web.NewerWaiting"), { permanent: true });
                continue;
            }
            await wait(LOOK_MS);
        }
        shell()?.destroy();
        close();
        await page.ask("newer");
    };
}
