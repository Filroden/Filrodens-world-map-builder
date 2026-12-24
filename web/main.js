/**
 * Starts the map studio in a web page: the web version of Filroden's World Map Builder.
 *
 * The page (index.html) loads the module's stylesheets, the web base stylesheet and Handlebars,
 * then this script, which:
 *
 * 1. loads PixiJS and makes it the global the studio's canvas code expects (Foundry provides it
 *    there);
 * 2. reads the module's manifest, picks a language from the browser's preferences and loads its
 *    strings over the English ones;
 * 3. builds the web platform services and installs them in place of Foundry's (see src/platform),
 *    then opens the saved worlds, version 4's maps copied in first (see openWorlds.js), a page in
 *    the studio's place saying what stands in the way when something does;
 * 4. loads every template, draws the studio's frame (templates/shell/studio.hbs) into the page and
 *    mounts the shell, with the studios the site offers, in it.
 *
 * Everything is fetched relative to the page, so the site works from any address or folder.
 */
import * as PIXI from "../vendor/pixi/pixi.min.mjs";

globalThis.PIXI = PIXI;

/** Where the templates list is (written by the web pack, or served by the development server). */
const TEMPLATE_LIST = "templates.json";

const fetchFrom = (path, read, options) =>
    fetch(new URL(path, document.baseURI), options).then((response) => {
        if (!response.ok) throw new Error(`${path}: ${response.status} ${response.statusText}`);
        return read(response);
    });
const fetchJson = (path, options) => fetchFrom(path, (response) => response.json(), options);
const fetchText = (path) => fetchFrom(path, (response) => response.text());

/**
 * The page's own light or dark theme, from the reader's system preference, kept up to date when
 * it changes. It is what the studio's "Automatic" theme follows; a theme chosen in the studio
 * overrides it (see src/shell/Theme.js).
 */
function followSystemTheme() {
    const query = globalThis.matchMedia?.("(prefers-color-scheme: light)");
    const apply = () => {
        const light = Boolean(query?.matches);
        document.body.classList.toggle("theme-light", light);
        document.body.classList.toggle("theme-dark", !light);
    };
    apply();
    query?.addEventListener?.("change", apply);
}

/** The language strings: English, with the chosen language's own strings over it. */
async function loadStrings(manifest, { chooseLanguage, flattenStrings }) {
    const preferred = navigator.languages?.length ? navigator.languages : [navigator.language ?? "en"];
    const chosen = chooseLanguage(manifest.languages ?? [], preferred) ?? { lang: "en", path: "languages/en.json" };
    const files = [await fetchJson("languages/en.json")];
    if (chosen.path !== "languages/en.json") files.push(await fetchJson(chosen.path));
    return { lang: chosen.lang, strings: flattenStrings(...files) };
}

/** Version 4's maps saved to a file, offered when they cannot be copied. */
async function backUpVersionFour(maps) {
    const [{ EarlierMaps }, { MapTransfer }] = await Promise.all([import("../src/studios/world/data/EarlierMaps.js"), import("../src/studios/world/app/MapTransfer.js")]);
    const { name, bytes } = await EarlierMaps.backup(maps);
    MapTransfer.download(new Blob([bytes], { type: "application/json" }), name);
}

/**
 * How a failure to start is put into words. Until the strings are loaded it can only be English
 * (the failure may be loading them); once the platform is installed, the reader's language.
 */
let describeFailure = (detail) => `The map builder could not start: ${detail}`;

async function start() {
    followSystemTheme();
    const frame = document.getElementById("fwmb-app");

    const [i18nModule, { createWebStore, MemoryRecords }, { createWebKeeping }, { openWorlds }, { createStartPage }, { createLetGo, reloadForNewer }, { watchForNewerVersion }, { createWebPlatform }, { installPlatform, platform }, { FilePickerElement }, { WebTooltips }] = await Promise.all([
        import("../src/platform/web/i18n.js"),
        import("../src/platform/web/store.js"),
        import("../src/platform/web/keeping.js"),
        import("../src/platform/web/openWorlds.js"),
        import("../src/platform/web/startPage.js"),
        import("../src/platform/web/letGo.js"),
        import("../src/platform/web/newerVersion.js"),
        import("../src/platform/web/index.js"),
        import("../src/platform/index.js"),
        import("../src/platform/web/FilePickerElement.js"),
        import("../src/platform/web/tooltips.js"),
    ]);

    const manifest = await fetchJson("module.json");
    const { lang, strings } = await loadStrings(manifest, i18nModule);
    document.documentElement.lang = lang;

    installPlatform(
        createWebPlatform({
            strings,
            lang,
            handlebars: globalThis.Handlebars,
            fetchTemplate: (path) => fetchText(`templates/${path}`),
            // Until the saved worlds are open, below
            records: new MemoryRecords(),
            frame,
            manifest,
            baseUrl: document.baseURI,
        }),
    );
    describeFailure = (detail) => platform.i18n.format("FILRODENSWMB.Web.StartFailed", { detail });
    const [{ registerPinIconSettings }, { attachTheme, registerThemeSettings }] = await Promise.all([import("../src/kernel/data/pinIcons.js"), import("../src/shell/Theme.js")]);
    registerPinIconSettings();
    registerThemeSettings();
    // The colour theme chosen in the studio, on the frame and on <body> (where the tooltip is)
    attachTheme(frame);
    attachTheme(document.body);

    // The saved worlds, before anything that reads them
    let shell = null;
    let leaving = false;
    let newer = null;
    const reload = () => {
        leaving = true;
        globalThis.location.reload();
    };
    const page = createStartPage(frame, { i18n: platform.i18n, reload });
    const { records, persistent } = await openWorlds({ factory: globalThis.indexedDB ?? null, locks: platform.worldLocks, page, backUp: backUpVersionFour });
    installPlatform({ store: createWebStore(records), keeping: createWebKeeping(records, { locks: platform.worldLocks }) });
    // A newer version asking for them: at once when nothing is unsaved, never before the studio is up
    const writing = () => platform.keeping.folder.writing;
    const close = () => {
        newer?.stop();
        records.close();
    };
    const letGo = createLetGo({ shell: () => shell, close, writing, page, platform: () => platform, reload });
    let asked = false;
    records.onNewer = () => {
        asked = true;
        if (shell) letGo();
    };

    // A picked image is known by its bytes and an SVG is cleaned before the studio keeps it (see ImageCheck)
    const [{ ImageCheck }, { ImportRefusal, Sanitize }] = await Promise.all([import("../src/kernel/data/ImageCheck.js"), import("../src/kernel/data/Sanitize.js")]);
    FilePickerElement.define(customElements, {
        browseLabel: platform.i18n.localize("FILRODENSWMB.UI.BrowseFiles"),
        check: (file) => ImageCheck.checkFile(file),
        onRefused: (error) => platform.notify.error(Sanitize.refusalMessage(error instanceof ImportRefusal ? error : new ImportRefusal("image"), platform.i18n)),
    });

    const [{ Shell }, { STUDIOS }, { registerExportFormatSettings }] = await Promise.all([
        import("../src/shell/Shell.js"),
        import("../src/studios/index.js"),
        import("../src/kernel/export/ImageFormat.js"),
    ]);
    registerExportFormatSettings();
    Shell.registerSettings(STUDIOS);

    await platform.templates.load(await fetchJson(TEMPLATE_LIST));
    frame.innerHTML = await platform.templates.render(`modules/${manifest.id}/templates/shell/studio.hbs`, {});
    Shell.applyTextDirection(frame);
    new WebTooltips(frame);

    // Saved maps made into worlds, and the like, before any studio opens
    await Shell.prepare(STUDIOS);
    shell = new Shell({ studios: STUDIOS });
    shell.mount(frame.querySelector(".fwmb-studio"));
    if (!persistent) platform.notify.warn(platform.i18n.localize("FILRODENSWMB.Web.StorageUnavailable"), { permanent: true });

    // Leaving the page with unsaved changes asks first, as closing the studio's window does in
    // Foundry; and while a copy is being written to the folder, so staying lets it finish (WS)
    globalThis.addEventListener("beforeunload", (event) => {
        if ((shell.isDirty || writing()) && !leaving) event.preventDefault();
    });

    // A tab left open for days says when the server has a newer version (BR). The message stays
    // until it is closed: it may come while no one is at the page
    newer = watchForNewerVersion({
        version: manifest.version,
        read: () => fetchJson("module.json", { cache: "no-store" }),
        show: () =>
            platform.notify.info(platform.i18n.localize("FILRODENSWMB.Web.NewerReady"), {
                permanent: true,
                actions: [{ label: platform.i18n.localize("FILRODENSWMB.Web.Reload"), run: () => reloadForNewer({ shell, writing, platform, reload }) }],
            }),
    });
    if (asked) letGo();
    // For the tutorial runner and the smoke checks: the shell, and the World studio's controller
    globalThis.fwmbShell = shell;
    globalThis.fwmbStudio = shell.studio;
}

start().catch((error) => {
    console.error("FWMB | The map builder could not start.", error);
    const status = document.createElement("p");
    status.className = "fwmb-web-status";
    status.textContent = describeFailure(error?.message ?? error);
    document.getElementById("fwmb-app")?.replaceChildren(status);
});
