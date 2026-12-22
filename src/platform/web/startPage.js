/**
 * The page shown in the studio's place while it cannot open (WS): v4's maps being copied, another
 * tab in the way, a copy that failed, or a newer version open elsewhere. One message at a time, a
 * title and a line, with buttons where there is something to choose.
 */

/** Each message's strings, and its buttons (the first the primary). */
const PAGES = Object.freeze({
    waiting: { title: "FILRODENSWMB.Web.WaitingTitle", text: "FILRODENSWMB.Web.WaitingText" },
    older: { title: "FILRODENSWMB.Web.WaitingTitle", text: "FILRODENSWMB.Web.OlderTabText" },
    copying: { title: "FILRODENSWMB.Web.CopyingTitle", text: "FILRODENSWMB.Web.CopyingText" },
    noRoom: { title: "FILRODENSWMB.Web.CopyFailedTitle", text: "FILRODENSWMB.Web.NoRoomText", buttons: ["tryAgain", "backUp"] },
    copyFailed: { title: "FILRODENSWMB.Web.CopyFailedTitle", text: "FILRODENSWMB.Web.CopyFailedText", buttons: ["tryAgain", "backUp"] },
    newer: { title: "FILRODENSWMB.Web.NewerTitle", text: "FILRODENSWMB.Web.NewerText", buttons: ["reload"] },
    laterData: { title: "FILRODENSWMB.Web.LaterDataTitle", text: "FILRODENSWMB.Web.LaterDataText", buttons: ["reload"] },
});

const BUTTONS = Object.freeze({
    tryAgain: { label: "FILRODENSWMB.Web.TryAgain", icon: "sync" },
    backUp: { label: "FILRODENSWMB.Web.BackUpVersionFour", icon: "save" },
    reload: { label: "FILRODENSWMB.Web.Reload", icon: "sync" },
});

/**
 * @param {HTMLElement} frame - The page's .fwmb frame, whose contents a message replaces.
 * @param {object} options
 * @param {{localize: Function, format: Function}} options.i18n
 * @param {() => void} options.reload
 */
export function createStartPage(frame, { i18n, reload }) {
    const doc = frame.ownerDocument;
    /** The message drawn: its kind, its element and its count's. */
    let shown = null;

    function draw(kind) {
        const { title, text, buttons = [] } = PAGES[kind];
        const section = doc.createElement("section");
        section.className = "fwmb-start-page";
        section.dataset.page = kind;
        section.setAttribute("role", "status");
        const heading = doc.createElement("h1");
        heading.textContent = i18n.localize(title);
        const line = doc.createElement("p");
        line.textContent = i18n.localize(text);
        const count = doc.createElement("p");
        count.className = "fwmb-start-page-count";
        section.append(heading, line, count);
        if (buttons.length) {
            const row = doc.createElement("div");
            row.className = "fwmb-start-page-buttons";
            for (const [index, id] of buttons.entries()) {
                const button = doc.createElement("button");
                button.type = "button";
                button.className = index ? "fwmb-btn" : "fwmb-btn fwmb-btn--primary";
                button.dataset.choice = id;
                const icon = doc.createElement("span");
                icon.className = `fwmb-icon fwmb-icon--${BUTTONS[id].icon}`;
                icon.setAttribute("aria-hidden", "true");
                button.append(icon, i18n.localize(BUTTONS[id].label));
                row.append(button);
            }
            section.append(row);
        }
        frame.replaceChildren(section);
        shown = { kind, section, count };
        return section;
    }

    return {
        /** Shows a message, with how far it has got where it counts ({ index, count }). */
        show(kind, { index = null, count = null } = {}) {
            if (shown?.kind !== kind || !shown.section.isConnected) draw(kind);
            shown.count.textContent = count ? i18n.format("FILRODENSWMB.Web.CopyingCount", { index, count }) : "";
        },

        /** Shows a message with buttons; resolves with the one pressed (Reload reloads the page). */
        ask(kind) {
            const section = draw(kind);
            section.querySelector("button")?.focus();
            return new Promise((resolve) => {
                section.addEventListener("click", (event) => {
                    const choice = event.target.closest?.("[data-choice]")?.dataset.choice;
                    if (!choice) return;
                    if (choice === "reload") reload();
                    else resolve(choice);
                });
            });
        },

        /** Takes the message away: the studio is about to be drawn. */
        clear() {
            if (shown?.section.isConnected) shown.section.remove();
            shown = null;
        },
    };
}
