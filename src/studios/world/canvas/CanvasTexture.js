/**
 * The pictures the canvas draws by their address: pin icons, link badges and image decorations.
 *
 * PIXI starts loading a picture as its texture is made and leaves nobody to hear that the load
 * failed, so a picture moved or deleted since the map was saved raised a page error (4.3's
 * Aethoria; the RF review). Here the failure is heard: the place stays empty, as it did, and the
 * console names the file. What the map says is unchanged, so the picture shows again once its file
 * is back and the page is loaded afresh.
 */
export class CanvasTexture {
    /** The pictures whose loading is already being heard, so each is named once. */
    static #heard = new WeakSet();

    /**
     * The texture of a picture, from PIXI's shared cache.
     * @param {object} pixi - PIXI
     * @param {string} url - As the page can load it (see platform.assets.url)
     * @returns {object} The texture, empty until its picture has loaded
     */
    static of(pixi, url) {
        const texture = pixi.Texture.from(url);
        const resource = texture.baseTexture?.resource;
        if (typeof resource?.load === "function" && !this.#heard.has(resource)) {
            this.#heard.add(resource);
            // A load under way (or done, or failed) is given back rather than started again
            Promise.resolve(resource.load()).catch(() => console.warn(`FWMB | A picture on the map could not be loaded: ${url}`));
        }
        return texture;
    }
}
