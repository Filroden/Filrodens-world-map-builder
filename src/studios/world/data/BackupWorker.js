import { serveTasks } from "../../../kernel/workers/WorkerHost.js";
import { Backup } from "./Backup.js";

/**
 * The backup's zip made off the page's thread, for the copy kept in a folder (WS): fifteen large
 * worlds take a second and a half, which the studio would otherwise stand still for.
 */
function zip({ entries }) {
    const bytes = Backup.zip(entries);
    return { value: bytes, transfer: [bytes.buffer] };
}

serveTasks({ zip });
