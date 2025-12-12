/*
  Tiny DOM helpers for a dependency-free SPA.

  We intentionally keep rendering very simple:
  - Views return HTML strings
  - We attach ONE event listener to the app root (event delegation)
  - Actions are encoded using data-action attributes

  This approach avoids framework dependencies while remaining maintainable.
*/

/**
 * @param {string} html
 * @returns {DocumentFragment}
 */
export function htmlToFragment(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html.trim();
  return tpl.content;
}

/**
 * Replaces an element's children with provided HTML.
 * @param {HTMLElement} el
 * @param {string} html
 */
export function setHtml(el, html) {
  el.replaceChildren(htmlToFragment(html));
}

/**
 * @param {EventTarget|null} t
 * @returns {HTMLElement|null}
 */
export function asEl(t) {
  return t && /** @type {HTMLElement} */ (t instanceof HTMLElement ? t : null);
}

/**
 * Finds the closest element in the event path that has a data-action attribute.
 *
 * @param {HTMLElement} start
 * @returns {HTMLElement|null}
 */
export function closestActionEl(start) {
  return start.closest("[data-action]");
}

/**
 * Parses an integer from an input element (or returns NaN).
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} input
 * @returns {number}
 */
export function readInt(input) {
  return parseInt(String(input.value).trim(), 10);
}

