/**
 * Web Push in the service worker (T12). Pure on purpose: unit-tested (pwa/sw-push.test.mjs) and inlined
 * verbatim into the generated sw.js by scripts/build-pwa.mjs (the `export` keywords are stripped there).
 * Hapi sends `{ title, body, url, tag }` (backend/src/notifications/sender.ts → PushPayload); `url` is a
 * route inside the app without basePath, e.g. `/cliente/`.
 */

const DEFAULT_TITLE = 'Xtreme Center';

/**
 * Turns the push's JSON text into `showNotification(title, options)` arguments. Bad or empty data still
 * shows a generic notification (a push with `userVisibleOnly` must always show one).
 * @param {string | null | undefined} text
 * @param {string} basePath
 * @returns {{ title: string, options: { body: string, icon: string, badge: string, tag?: string, data: { url: string } } }}
 */
export function pushNotification(text, basePath) {
  let payload = {};
  try {
    const parsed = text ? JSON.parse(text) : {};
    if (parsed && typeof parsed === 'object') payload = parsed;
  } catch {
    payload = { body: typeof text === 'string' ? text : '' };
  }
  const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title : DEFAULT_TITLE;
  const options = {
    body: typeof payload.body === 'string' ? payload.body : '',
    icon: `${basePath}/icons/icon-192.png`,
    badge: `${basePath}/icons/favicon-32.png`,
    data: { url: appRoute(payload.url) },
  };
  if (typeof payload.tag === 'string' && payload.tag) options.tag = payload.tag;
  return { title, options };
}

/** Only routes inside the app (`/...`, not `//other-site`); anything else opens the Cliente's start page. */
function appRoute(url) {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/cliente/';
}

/**
 * Absolute URL that `notificationclick` opens: `origin + basePath + route`.
 * @param {unknown} route `notification.data.url`
 * @param {string} basePath
 * @param {string} origin
 */
export function notificationTarget(route, basePath, origin) {
  return new URL(`${basePath}${appRoute(route)}`, origin).href;
}

/**
 * True when a window client belongs to this app (same origin, under the basePath), so a click can focus it
 * instead of opening a new window.
 * @param {string} clientUrl
 * @param {string} basePath
 * @param {string} origin
 */
export function isAppWindow(clientUrl, basePath, origin) {
  try {
    const { origin: o, pathname } = new URL(clientUrl);
    return o === origin && (pathname === basePath || pathname.startsWith(`${basePath}/`));
  } catch {
    return false;
  }
}
