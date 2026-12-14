// A long list drawn only where it is seen (ListWindow, PF): its rows cut from their HTML and made
// elements only when wanted, the first rows shown while the list cannot be measured, a row found
// and revealed by id, the rows marked as they arrive, and the keys (ListNav) reaching rows not on
// the page. happy-dom does not lay out the page: scrolling, the spacers and the rows in view are
// checked in a browser (design/checks/pf/pf-lists-check.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

const window = new Window({ url: "http://localhost/" });
globalThis.window = window;
globalThis.document = window.document;
globalThis.HTMLElement = window.HTMLElement;

const { ListWindow } = await import("../../src/shell/ListWindow.js");
const { ListNav } = await import("../../src/shell/ListNav.js");

const rowsHtml = (count) =>
    Array.from({ length: count }, (_, index) => `\n<div role="option" tabindex="-1" data-list-item class="fwmb-list-item" data-id="r${index}">\n    <span>Row ${index}</span>\n    <div class="inner">x</div>\n</div>`).join("");

function makeList() {
    document.body.innerHTML = `<div role="listbox" data-list-nav data-list-version="1" data-list-rows="pin"></div>`;
    return document.querySelector("[data-list-nav]");
}

test("a list that cannot be measured shows its first rows, each made from its own HTML", () => {
    const list = makeList();
    let settled = 0;
    ListWindow.fill(list, rowsHtml(500), () => settled++);
    const shown = [...list.querySelectorAll("[data-list-item]")];
    assert.equal(ListWindow.count(list), 500);
    assert.ok(shown.length > 0 && shown.length < 500, `${shown.length} rows on the page`);
    assert.deepEqual(shown.slice(0, 3).map((row) => row.dataset.id), ["r0", "r1", "r2"]);
    assert.equal(shown[0].querySelector(".inner").textContent, "x", "a row keeps its own children");
    assert.ok(settled >= 1, "the rows on the page are marked");
});

test("a row not on the page is found by id, and revealed: on the page and marked", () => {
    const list = makeList();
    const marked = [];
    ListWindow.fill(list, rowsHtml(500), (element) => marked.push([...element.querySelectorAll("[data-list-item]")].map((row) => row.dataset.id)));
    const row = ListWindow.find(list, "r400");
    assert.equal(row?.dataset.id, "r400");
    assert.equal(row.isConnected, false);
    assert.equal(ListWindow.indexOf(list, row), 400);
    ListWindow.reveal(list, row);
    assert.equal(row.isConnected, true);
    assert.ok(marked.at(-1).includes("r400"));
    assert.equal(list.querySelector('[data-id="r0"]'), null, "the first rows have gone");
    assert.equal(ListWindow.find(list, "nothing"), null);
});

test("filled again, the rows are the new ones, and a row that stays is not moved", () => {
    const list = makeList();
    ListWindow.fill(list, rowsHtml(100));
    const first = list.querySelector('[data-id="r0"]');
    ListWindow.fill(list, rowsHtml(120));
    assert.equal(ListWindow.count(list), 120);
    assert.notEqual(list.querySelector('[data-id="r0"]'), first, "the new HTML's rows");
    assert.equal(list.querySelectorAll('[data-id="r0"]').length, 1);
});

test("HTML not cut into options is one row a top element (the empty list's line)", () => {
    const list = makeList();
    ListWindow.fill(list, `<div class="fwmb-list-empty" role="none">No pins</div>`);
    assert.equal(ListWindow.count(list), 1);
    assert.equal(list.querySelector(".fwmb-list-empty")?.textContent, "No pins");
});

test("the keys reach the whole list: End to its last row, Up to the one before, Home back to the first", () => {
    const list = makeList();
    ListWindow.fill(list, rowsHtml(300), (element) => ListNav.settle(element));
    const key = (target, name) => {
        const event = new window.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
        Object.defineProperty(event, "target", { value: target });
        return ListNav.handleKey(event);
    };
    const start = list.querySelector('[data-id="r0"]');
    start.focus();
    assert.equal(key(start, "End"), true);
    assert.equal(document.activeElement?.dataset.id, "r299");
    key(document.activeElement, "ArrowUp");
    assert.equal(document.activeElement?.dataset.id, "r298");
    key(document.activeElement, "Home");
    assert.equal(document.activeElement?.dataset.id, "r0");
    key(document.activeElement, "ArrowDown");
    assert.equal(document.activeElement?.dataset.id, "r1");
    assert.equal(list.querySelectorAll('[data-list-item][tabindex="0"]').length, 1, "one tab stop on the page");
    // Page Down and Page Up move a page of rows (ten where the list cannot be measured), the focus on a row
    key(document.activeElement, "PageDown");
    assert.equal(document.activeElement?.dataset.id, "r11");
    key(document.activeElement, "PageUp");
    assert.equal(document.activeElement?.dataset.id, "r1");
});
