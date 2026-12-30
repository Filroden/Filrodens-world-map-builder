// The tutorial's videos on YouTube, one a chapter, with a section per page. The wiki pages link to
// their own section. A video can't be replaced at its address: one made again has a new address and
// new times here. The times are design/video's (compose.py writes them).

/**
 * The videos, by chapter: `url`, and `starts`, where each of the chapter's pages starts, in
 * seconds, then where the closing does. A chapter not uploaded yet has none, and its pages say nothing.
 */
const VIDEOS = Object.freeze({
    1: { url: "https://www.youtube.com/watch?v=SxIoaUGaZ00", starts: [67, 180, 265, 390, 477, 575, 654, 726, 790] },
    2: { url: "https://www.youtube.com/watch?v=xqaGnlhDFDQ", starts: [68, 168, 271, 368, 486] },
    3: { url: "https://www.youtube.com/watch?v=2Y7CwXXVF-0", starts: [67, 168, 275] },
    4: { url: "https://www.youtube.com/watch?v=rCeFWQGCrMc", starts: [69, 187, 281, 393] },
    5: { url: "https://www.youtube.com/watch?v=_dq6COsfWbA", starts: [67, 177, 347] },
});

/**
 * Where a page is in its chapter's video.
 * @param {object} page - The step file's page.
 * @param {object[]} pages - Every page, in order.
 * @returns {{url: string, minutes: number} | null}
 */
export function videoSection(page, pages) {
    const video = VIDEOS[page.chapter];
    const index = pages.filter((each) => each.chapter === page.chapter).indexOf(page);
    const [start, end] = [video?.starts[index], video?.starts[index + 1]];
    if (start === undefined || end === undefined) return null;
    return { url: `${video.url}&t=${start}s`, minutes: Math.max(1, Math.round((end - start) / 60)) };
}
