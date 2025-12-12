/*
  Hash router (SPA).

  We use hash routing so the app works when served from static file hosting
  without server-side route rewriting.

  Routes:
  - #/display (default)
  - #/admin
  - #/payouts
*/

/**
 * @returns {"/display"|"/admin"|"/payouts"}
 */
export function getRoute() {
  const raw = String(location.hash || "");
  const path = raw.startsWith("#") ? raw.slice(1) : raw;
  if (path.startsWith("/admin")) return "/admin";
  if (path.startsWith("/payouts")) return "/payouts";
  return "/display";
}

/**
 * Navigates to a route.
 * @param {"/display"|"/admin"|"/payouts"} route
 */
export function nav(route) {
  location.hash = `#${route}`;
}

/**
 * Subscribes to route changes.
 * @param {() => void} fn
 * @returns {() => void}
 */
export function onRouteChange(fn) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}

