// Keeps OBS's browser sources from dying while the tracker is closed.
//
// OBS loads a Browser Source's address once. With nothing listening there -
// OBS started before the tracker, or reloaded the source while it was closed -
// it got the browser's "connection refused" page, which never tries again: the
// source stayed empty until its address was entered anew. This worker is the
// one piece of the tracker OBS's browser keeps, so it's there to answer
// instead, with a page that waits for the tracker (stream_waiting.html).
//
// It only ever answers for a page that can't be loaded. Nothing of the tracker
// is kept, so a display is always the running tracker's own version.
//
// Served by race_display.rs, which puts the waiting page in, and registered by
// every stream display (src/app.html).
const WAITING_PAGE = "__WAITING_PAGE__";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate") event.respondWith(loadPage(event.request));
});

async function loadPage(request) {
  try {
    // The time limit is for a request that never ends: the browser's networking
    // crashed under it. The waiting page then loads the display.
    const page = await Promise.race([fetch(request), new Promise((_, giveUp) => setTimeout(giveUp, 15000))]);
    if (page.ok) return page;
  } catch {
    // Nothing is listening.
  }
  return new Response(WAITING_PAGE, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
  });
}
