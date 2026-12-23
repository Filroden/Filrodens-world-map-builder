import { Measure } from "../../../kernel/data/Measure.js";
import { platform } from "../../../platform/index.js";

/**
 * The care of worlds saved in a browser, as the World studio shows it (WS; the web host does the
 * work, see platform.keeping): what the browser promises, the copy kept in a folder and the backup
 * reminder, as a block in Worlds' foot, and the reminder on a save's message. A host
 * whose own files keep the worlds (Foundry) has none of it, and nothing here is shown.
 */
const TEMPLATE = "modules/filrodens-world-map-builder/templates/world/parts/keeping.hbs";
const DAY_MS = 86400000;

const t = (key, data) => (data ? platform.i18n.format(key, data) : platform.i18n.localize(key));
const care = () => (platform.keeping?.available ? platform.keeping : null);

/** Whole days between a time and now, by the calendar. */
function daysAgo(time, now) {
    const day = (value) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / DAY_MS;
    return day(now) - day(time);
}

export class Keeping {
    /**
     * The studio opened: how the folder's backup is made, its line kept up to date, and a copy still
     * owed from the last visit written.
     * @param {object} app
     * @param {() => Promise<object|null>} pack - MapTransfer.packQuietly, handed in so nothing here imports the maps' kinds.
     * @returns {(() => void)|null} Stops it.
     */
    static attach(app, pack) {
        const folder = care()?.folder;
        if (!folder) return null;
        folder.pack = pack;
        const stop = folder.onChange(() => Keeping.refresh(app));
        folder.resume();
        return stop;
    }

    /** Save was pressed: what the browser only answers to a press is asked for now, never waited for. */
    static saving() {
        const keeping = care();
        if (!keeping) return;
        const quiet = (error) => console.warn("FWMB | The browser could not be asked:", error);
        keeping.persistence.ask().catch(quiet);
        keeping.folder.ask().catch(quiet);
    }

    /**
     * A world was saved: said, with the backup reminder when the reminder says to (see web/reminder.js).
     * @param {object} app
     * @param {string} name
     * @param {{counts?: boolean}} [options] - Whether a backup would hold it (a world with no maps yet is in none).
     */
    static async saved(app, name, { counts = true } = {}) {
        const text = t("FILRODENSWMB.UI.SaveSuccess", { name });
        const keeping = care();
        let due = null;
        if (keeping && counts) {
            try {
                await keeping.reminder.saved();
                if ((await keeping.reminder.describe()).say) due = await Keeping.#due();
            } catch (error) {
                console.warn("FWMB | The backup reminder could not be read:", error);
            }
        }
        if (!due) {
            platform.notify.info(text);
        } else {
            keeping.reminder.said();
            platform.notify.info(`${text} ${due}`, {
                actions: [
                    { label: t("FILRODENSWMB.UI.KeepingBackUpNow"), run: () => app._onBackUpMaps() },
                    { label: t("FILRODENSWMB.UI.KeepingNotNow"), run: () => Keeping.notNow(app) },
                ],
            });
        }
        if (keeping) await Keeping.refresh(app);
    }

    /** A backup of every world was downloaded. */
    static async backedUp(app) {
        await care()?.reminder.backedUp();
        if (app) await Keeping.refresh(app);
    }

    /** Stop copying asks first, saying what is lost and what stays. */
    static async stopFolder(confirm) {
        const { folder } = care();
        const { name, state } = await folder.describe();
        const text = [t("FILRODENSWMB.UI.KeepingStopConfirm"), ...(state === "writing" ? [t("FILRODENSWMB.UI.KeepingStopFinishes")] : [])].join(" ");
        if (await confirm(t("FILRODENSWMB.UI.KeepingStopTitle", { folder: name }), text, t("FILRODENSWMB.UI.KeepingStopAct"))) await folder.stop();
    }

    static async notNow(app) {
        await care()?.reminder.notNow();
        await Keeping.refresh(app);
    }

    /** What the Delete dialogue adds while a folder's copies are working, else null. */
    static async deleteNote() {
        const folder = await care()?.folder.describe();
        return folder && Keeping.#works(folder) ? t("FILRODENSWMB.UI.KeepingDeleteNote", { folder: folder.name }) : null;
    }

    /** What Worlds' foot reads (parts/keeping.hbs), or null where the host keeps the worlds itself. */
    static async context() {
        const keeping = care();
        if (!keeping) return null;
        const [granted, folder, due] = await Promise.all([keeping.persistence.granted(), keeping.folder.describe(), Keeping.#due()]);
        const kept = keeping.clearsUnvisited ? "FILRODENSWMB.UI.KeepingWeek" : granted ? "FILRODENSWMB.UI.KeepingGranted" : "FILRODENSWMB.UI.KeepingMayClear";
        return {
            // A copy the user asked for has stopped: the block takes the warning look
            needs: ["paused", "gone", "failed"].includes(folder.state),
            browser: { text: t(kept), backUp: !due && (keeping.clearsUnvisited || !granted) && !Keeping.#works(folder) },
            reminder: due,
            folder: keeping.folder.available ? Keeping.#folderLine(folder) : null,
        };
    }

    /** Draws the lines again where Worlds is showing, and nothing else of it. */
    static async refresh(app) {
        const place = () => app.root?.querySelector("[data-keeping]");
        if (!place()) return;
        const html = await platform.templates.render(TEMPLATE, await Keeping.context());
        const box = place();
        if (!box) return;
        // Focus stays on the same button, where it is still there
        const focused = box.contains(document.activeElement) ? document.activeElement.dataset.action : null;
        box.innerHTML = html;
        if (focused) box.querySelector(`[data-action="${focused}"]`)?.focus();
    }

    static #works = (folder) => folder.state === "working" || folder.state === "writing";

    /** The reminder's line when one is due and no folder copy does its job, else null. */
    static async #due() {
        const keeping = care();
        const [{ due, backedUpAt, saves }, folder] = await Promise.all([keeping.reminder.describe(), keeping.folder.describe()]);
        if (!due || Keeping.#works(folder)) return null;
        if (!backedUpAt) return t("FILRODENSWMB.UI.KeepingNeverBackedUp");
        const ago = daysAgo(new Date(backedUpAt), new Date());
        const when = ago <= 0 ? t("FILRODENSWMB.UI.KeepingBackedUpToday") : Measure.counted("FILRODENSWMB.UI.KeepingBackedUpDays", ago);
        return `${when} ${Measure.counted("FILRODENSWMB.UI.KeepingSaves", saves)}`;
    }

    /** The folder's line and its buttons. */
    static #folderLine({ state, name, copiedAt, reason, detail }) {
        const button = (action, label) => ({ action, label: t(label) });
        const stop = button("stopFolderCopy", "FILRODENSWMB.UI.KeepingFolderStop");
        const choose = button("chooseFolderCopy", "FILRODENSWMB.UI.KeepingFolderChoose");
        if (state === "none") return { text: t("FILRODENSWMB.UI.KeepingFolderAbout"), buttons: [button("chooseFolderCopy", "FILRODENSWMB.UI.KeepingFolderOffer")] };
        if (state === "writing") return { text: t("FILRODENSWMB.UI.KeepingFolderWriting", { folder: name }), buttons: [stop] };
        if (state === "paused") return { text: t("FILRODENSWMB.UI.KeepingFolderPaused", { folder: name }), buttons: [button("allowFolderCopy", "FILRODENSWMB.UI.KeepingFolderAllow"), stop] };
        if (state === "gone") return { text: t("FILRODENSWMB.UI.KeepingFolderGone", { folder: name }), buttons: [choose, stop] };
        if (state === "failed") {
            const reasons = { tooLong: "FILRODENSWMB.UI.KeepingFolderTooLong", tooLarge: "FILRODENSWMB.UI.KeepingFolderTooLarge", full: "FILRODENSWMB.UI.KeepingFolderFull" };
            return { text: t(reasons[reason] ?? "FILRODENSWMB.UI.KeepingFolderFailed", { folder: name, name: detail ?? "" }), buttons: [button("retryFolderCopy", "FILRODENSWMB.UI.KeepingFolderRetry"), stop] };
        }
        return { text: copiedAt ? Keeping.#copiedLine(name, new Date(copiedAt)) : t("FILRODENSWMB.UI.KeepingFolderReady", { folder: name }), buttons: [stop] };
    }

    static #copiedLine(folder, at) {
        const { lang } = platform.i18n;
        const time = at.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
        const ago = daysAgo(at, new Date());
        if (ago <= 0) return t("FILRODENSWMB.UI.KeepingFolderCopiedToday", { folder, time });
        if (ago === 1) return t("FILRODENSWMB.UI.KeepingFolderCopiedYesterday", { folder, time });
        return t("FILRODENSWMB.UI.KeepingFolderCopiedOn", { folder, time, date: at.toLocaleDateString(lang, { day: "numeric", month: "long" }) });
    }
}
