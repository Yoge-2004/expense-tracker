/**
 * @fileoverview Declarative zero-build HTML partial loader (SRP / OCP).
 *
 * Replaces placeholder elements carrying `[data-partial="<relative-url>"]` with fetched
 * HTML partial fragments before page controllers bind DOM event listeners. Enables large
 * pages (such as `dashboard.html`) to keep layout landmarks separate from modal dialogs
 * without introducing a frontend bundler.
 *
 * @module core/html-partials
 */

/**
 * Fetches and mounts all `[data-partial]` placeholders found within `root` in parallel.
 *
 * @param {ParentNode} [root=document] - Container searched for `[data-partial]` slots.
 * @param {typeof fetch} [fetcher=globalThis.fetch] - Fetch implementation (injectable for DIP/testing).
 * @returns {Promise<number>} Number of HTML partials successfully mounted.
 */
export async function mountHtmlPartials(root = document, fetcher = globalThis.fetch) {
  if (!root || typeof root.querySelectorAll !== "function" || typeof fetcher !== "function") {
    return 0;
  }
  const slots = Array.from(root.querySelectorAll("[data-partial]"));
  if (!slots.length) return 0;

  let mounted = 0;
  await Promise.all(
    slots.map(async (slot) => {
      const url = (slot.getAttribute("data-partial") || "").trim();
      if (!url || /^https?:|^\/\/|^javascript:/i.test(url)) return;
      const res = await fetcher(url, { credentials: "same-origin" });
      if (!res || !res.ok) {
        throw new Error(`Failed to load HTML partial "${url}" (HTTP ${res?.status ?? "network"})`);
      }
      const html = await res.text();
      const tpl = root.ownerDocument ? root.ownerDocument.createElement("template") : document.createElement("template");
      tpl.innerHTML = html;
      slot.replaceWith(tpl.content);
      mounted += 1;
    })
  );
  return mounted;
}
