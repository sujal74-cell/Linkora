/* Linkora preview: local-first storage with an isolated PostgreSQL backup.
   Account and role switching remain the original repository's demo behavior. */
(function () {
  "use strict";
  const KEY = "linkora_db_v2";
  const REVISION_KEY = "linkora_preview_revision";
  let snapshot = null;
  let localRevision = 0;
  let localValue = null;
  try {
    snapshot = JSON.parse(document.getElementById("linkora-preview-state").textContent);
  } catch (_) {}
  try {
    localValue = localStorage.getItem(KEY);
    localRevision = Number(localStorage.getItem(REVISION_KEY)) || 0;
    if (localValue) JSON.parse(localValue);
  } catch (_) {
    localValue = null;
  }

  // Restore the backup before the upstream synchronous data loader runs.
  if (snapshot && snapshot.state && (!localValue || snapshot.revision > localRevision)) {
    try {
      localStorage.setItem(KEY, JSON.stringify(snapshot.state));
      localStorage.setItem(REVISION_KEY, String(snapshot.revision));
    } catch (_) {}
  }

  let revision = Math.max(localRevision, snapshot ? snapshot.revision : 0);
  let lastQueued = snapshot && snapshot.state ? JSON.stringify(snapshot.state) : null;
  let latest = null;
  let pending = null;
  let running = null;
  let timer = null;

  function status(value) {
    document.documentElement.dataset.previewStorage = value;
  }

  function save(state) {
    const serialized = JSON.stringify(state);
    if (serialized === lastQueued) return;
    lastQueued = serialized;
    revision = Math.max(Date.now(), revision + 1);
    latest = { state: JSON.parse(serialized), revision: revision };
    pending = latest;
    try {
      localStorage.setItem(KEY, serialized);
      localStorage.setItem(REVISION_KEY, String(revision));
    } catch (_) {}
    status("pending");
    clearTimeout(timer);
    timer = setTimeout(flush, 180);
  }

  function flush() {
    clearTimeout(timer);
    if (running) return running.then(function () { return pending ? flush() : undefined; });
    if (!pending) return Promise.resolve();
    const writing = pending;
    pending = null;
    const payload = JSON.stringify(writing);
    status("syncing");
    running = fetch("/api/state", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: new Blob([payload]).size < 60000,
    }).then(function (response) {
      if (!response.ok) throw new Error("Storage returned " + response.status);
      status(pending ? "pending" : "saved");
    }).catch(function (error) {
      if (!pending || pending.revision < writing.revision) pending = writing;
      status("local");
      console.warn("Linkora: changes are saved locally; server sync will retry.", error.message);
    }).finally(function () {
      running = null;
    });
    return running.then(function () {
      if (pending && pending.revision > writing.revision) return flush();
    });
  }

  window.LinkoraStorage = {
    initialState: snapshot && snapshot.state,
    save: save,
    flush: flush,
  };
  status(snapshot && snapshot.state ? "saved" : "local");

  window.addEventListener("pagehide", function () {
    if ((!pending && !running) || !latest) return;
    const payload = new Blob([JSON.stringify(latest)], { type: "application/json" });
    if (payload.size < 60000 && navigator.sendBeacon) navigator.sendBeacon("/api/state", payload);
  });
  window.addEventListener("online", function () { flush(); });
  setInterval(function () { if (pending && !running && navigator.onLine) flush(); }, 15000);
})();
