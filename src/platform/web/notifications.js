/**
 * Notifications on the web (the platform's `notify` service): short messages stacked at the top
 * of the page, as Foundry shows its own. Each fades after a few seconds, or stays until closed when
 * asked for with `{ permanent: true }`. It may carry buttons (`actions`: `{ label, run }`), which
 * close it: it then stays longer, and as long as the pointer or the keyboard is on it, but not until
 * closed, since it lies over the map's own controls (WSb's sign-off). Errors are also written to the console.
 */

/** How long a message stays, in milliseconds. */
const SHOW_MS = 5000;
/** And one with buttons. */
const SHOW_ACTIONS_MS = 15000;
/** The most messages shown at once; older ones make way. */
const MAX_SHOWN = 5;

/**
 * @param {HTMLElement} frame - The element the messages are drawn in (the page's .fwmb frame).
 * @param {object} [options]
 * @param {string} [options.closeLabel] - The close control's accessible name.
 */
export function createNotifications(frame, { closeLabel = "Close" } = {}) {
    const doc = frame.ownerDocument;
    const list = doc.createElement("ol");
    list.className = "fwmb-notifications";
    list.setAttribute("aria-live", "polite");
    frame.append(list);

    function show(kind, text, { permanent = false, actions = [] } = {}) {
        // The page draws the studio into the frame after the platform (and this list) is made,
        // replacing the frame's contents, so the list is put back whenever it has been taken out
        if (!list.isConnected) frame.append(list);
        const item = doc.createElement("li");
        item.className = `fwmb-notification fwmb-notification--${kind}`;
        item.setAttribute("role", kind === "error" ? "alert" : "status");

        const message = doc.createElement("span");
        message.textContent = text;
        const close = doc.createElement("button");
        close.type = "button";
        close.className = "fwmb-notification-close";
        close.setAttribute("aria-label", closeLabel);
        close.dataset.tooltip = closeLabel;
        close.innerHTML = '<i class="fwmb-icon fwmb-icon--cancel"></i>';
        close.addEventListener("click", () => item.remove());

        const buttons = actions.map(({ label, run }) => {
            const button = doc.createElement("button");
            button.type = "button";
            button.className = "fwmb-btn";
            button.textContent = label;
            button.addEventListener("click", () => {
                item.remove();
                run();
            });
            return button;
        });
        item.append(message, ...buttons, close);
        list.append(item);
        while (list.children.length > MAX_SHOWN) list.firstElementChild.remove();
        if (!permanent) {
            const leave = () => (item.matches(":hover, :focus-within") ? setTimeout(leave, SHOW_MS) : item.remove());
            setTimeout(actions.length ? leave : () => item.remove(), actions.length ? SHOW_ACTIONS_MS : SHOW_MS);
        }
        return item;
    }

    return {
        info: (text, options) => show("info", text, options),
        warn: (text, options) => show("warning", text, options),
        error: (text, options) => {
            console.error(`FWMB | ${text}`);
            return show("error", text, options);
        },
    };
}
