import { platform } from "../../../platform/index.js";

/**
 * What the user is told when something they asked for fails with an error (RFc): a world that can't
 * be opened, a save the store refuses, any other press. Each also goes to the page's error log, so
 * it is never lost.
 */
export class Failures {
    /** Whether an error is the browser's storage being full. */
    static isFull(error) {
        return error?.name === "QuotaExceededError" || error?.cause?.name === "QuotaExceededError";
    }

    /**
     * A save that failed: what was open is still open, unsaved. With the browser's storage full it
     * says so and offers Back up now, which holds the worlds as last saved.
     * @param {object} app
     * @param {unknown} error - What the store threw, or null when it answered that nothing was saved.
     * @param {string} name - The world's name.
     */
    static save(app, error, name) {
        if (error) Failures.#log(error);
        const { i18n, notify } = platform;
        if (!Failures.isFull(error)) {
            notify.error(i18n.localize("FILRODENSWMB.UI.SaveError"));
            return;
        }
        const run = () => app._onBackUpMaps().catch((failed) => Failures.action(app, failed));
        notify.error(i18n.format("FILRODENSWMB.UI.SaveErrorFull", { name }), { permanent: true, actions: [{ label: i18n.localize("FILRODENSWMB.UI.KeepingBackUpNow"), run }] });
    }

    /** A world that could not be opened: closed again, and nothing saved in it changed. */
    static opening(error, name) {
        Failures.#log(error);
        platform.notify.error(platform.i18n.format("FILRODENSWMB.UI.OpenError", { name: name || platform.i18n.localize("FILRODENSWMB.UI.UnnamedWorld") }));
    }

    /** A world that is open, but whose opening failed at one of the steps it can do without. */
    static unfinished(error, name) {
        Failures.#log(error);
        platform.notify.error(platform.i18n.format("FILRODENSWMB.UI.OpenPartError", { name: name || platform.i18n.localize("FILRODENSWMB.UI.UnnamedWorld") }));
    }

    /** Any other press that failed with an error (one the user stopped is not a failure). */
    static action(app, error) {
        if (error?.name === "AbortError") return;
        if (Failures.isFull(error)) {
            Failures.#log(error);
            const run = () => app._onBackUpMaps().catch((failed) => Failures.#log(failed));
            platform.notify.error(platform.i18n.localize("FILRODENSWMB.UI.ActionErrorFull"), { permanent: true, actions: [{ label: platform.i18n.localize("FILRODENSWMB.UI.KeepingBackUpNow"), run }] });
            return;
        }
        Failures.#log(error);
        platform.notify.error(platform.i18n.localize("FILRODENSWMB.UI.ActionError"));
    }

    /** As an error of the page's own, where the browser offers that (its console, and what watches it). */
    static #log(error) {
        const known = error ?? new Error("FWMB | The store refused without saying why");
        if (typeof globalThis.reportError === "function") globalThis.reportError(known);
        else console.error("FWMB |", known);
    }
}
