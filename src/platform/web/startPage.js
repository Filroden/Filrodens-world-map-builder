/**
 * The message shown in the studio's place once this page has made way for version 5 (see letGo.js):
 * a title, a line, and Reload.
 *
 * @param {HTMLElement} frame - The page's .fwmb frame, whose contents the message replaces.
 * @param {object} options
 * @param {{localize: (key: string) => string}} options.i18n
 * @param {() => void} options.reload
 */
export function showVersionFivePage(frame, { i18n, reload }) {
    const doc = frame.ownerDocument;
    const section = doc.createElement("section");
    section.className = "fwmb-start-page";
    section.setAttribute("role", "status");
    const heading = doc.createElement("h1");
    heading.textContent = i18n.localize("FILRODENSWMB.Web.VersionFiveOpenTitle");
    const line = doc.createElement("p");
    line.textContent = i18n.localize("FILRODENSWMB.Web.VersionFiveOpenText");
    const row = doc.createElement("div");
    row.className = "fwmb-start-page-buttons";
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "fwmb-btn fwmb-btn--primary";
    const icon = doc.createElement("span");
    icon.className = "fwmb-icon fwmb-icon--sync";
    icon.setAttribute("aria-hidden", "true");
    button.append(icon, i18n.localize("FILRODENSWMB.Web.Reload"));
    button.addEventListener("click", () => reload());
    row.append(button);
    section.append(heading, line, row);
    frame.replaceChildren(section);
    button.focus();
}
