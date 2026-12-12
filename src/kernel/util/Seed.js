/**
 * A map's seed for Randomize (FA4c, 5.5): six letters and digits. The one place a random seed is
 * made, read by the Surface map's Map setup (and a blank seed it is given), an Underground map's
 * Map setup and the default map name.
 */
export const Seed = Object.freeze({
    /** @returns {string} */
    random() {
        // Math.random() is enough here: a seed only needs to differ from map to map, and nothing
        // depends on it being unpredictable
        return Math.random().toString(36).substring(2, 8).toUpperCase(); // NOSONAR
    },
});
