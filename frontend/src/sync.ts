/**
 * Live CLI <-> UI synchronization client powered by Server-Sent Events (/api/v1/events).
 */

import { getSyncState, refreshSession } from "./api";

export interface SyncDetail {
  state_version: string;
  vh_sequence?: number;
  captures_count?: number;
  operations_seq?: number;
  replay_mtime_ns?: number;
}

type SyncPillState = "synced" | "updating" | "reconnecting";

let source: EventSource | null = null;
let started = false;
let lastStateVersion: string | null = null;
let pillElement: HTMLElement | null = null;
let updatingTimer: number | null = null;
let reconnectTimer: number | null = null;

function setPill(state: SyncPillState) {
  if (!pillElement) return;
  pillElement.dataset.state = state;
  const label = pillElement.querySelector(".sync-pill-label");
  if (!label) return;
  if (state === "synced") {
    label.textContent = "Synced";
    pillElement.title = "Live-synced with local FrameDiff CLI and store";
  } else if (state === "updating") {
    label.textContent = "Updating…";
    pillElement.title = "Refreshing after store change";
  } else {
    label.textContent = "Reconnecting…";
    pillElement.title = "Reconnecting to local FrameDiff server";
  }
}

function handleFingerprint(detail: SyncDetail, isInitial = false) {
  const incoming = detail?.state_version;
  if (!incoming) return;
  if (lastStateVersion === null) {
    lastStateVersion = incoming;
    setPill("synced");
    return;
  }
  if (incoming !== lastStateVersion) {
    lastStateVersion = incoming;
    setPill("updating");
    if (updatingTimer !== null) window.clearTimeout(updatingTimer);
    window.dispatchEvent(new CustomEvent<SyncDetail>("framediff:sync", { detail }));
    updatingTimer = window.setTimeout(() => {
      updatingTimer = null;
      setPill("synced");
    }, 650);
  } else if (isInitial) {
    setPill("synced");
  }
}

function connect() {
  if (source) {
    source.close();
    source = null;
  }
  if (typeof EventSource === "undefined") {
    setPill("synced");
    return;
  }

  const es = new EventSource("/api/v1/events");
  source = es;
  let pendingHello: SyncDetail | null = null;

  es.addEventListener("hello", async (event) => {
    try {
      pendingHello = JSON.parse((event as MessageEvent).data) as SyncDetail;
      await refreshSession();
      if (source === es && pendingHello) handleFingerprint(pendingHello, true);
    } catch {
      if (source === es) setPill("reconnecting");
    } finally {
      pendingHello = null;
    }
  });

  es.addEventListener("state-changed", (event) => {
    try {
      const data = JSON.parse((event as MessageEvent).data) as SyncDetail;
      if (pendingHello) pendingHello = data;
      else handleFingerprint(data);
    } catch {
      setPill("synced");
    }
  });

  es.onopen = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  es.onerror = () => {
    if (updatingTimer !== null) window.clearTimeout(updatingTimer);
    updatingTimer = null;
    setPill("reconnecting");
    if (es.readyState === EventSource.CLOSED && reconnectTimer === null) {
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, 2000);
    }
  };
}

export function startLiveSync(pill?: HTMLElement | null) {
  if (pill) {
    pillElement = pill;
  }
  if (started) {
    setPill(source && source.readyState === EventSource.OPEN ? "synced" : "reconnecting");
    return;
  }
  started = true;
  setPill("synced");
  connect();
  window.addEventListener("pagehide", () => {
    source?.close();
    source = null;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    if (updatingTimer !== null) window.clearTimeout(updatingTimer);
    reconnectTimer = updatingTimer = null;
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) connect();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void getSyncState()
        .then((fp) => handleFingerprint(fp))
        .catch(() => setPill("reconnecting"));
    }
  });
}

export function onLiveSync(listener: (detail: SyncDetail) => void): () => void {
  const handler = (event: Event) => {
    listener((event as CustomEvent<SyncDetail>).detail);
  };
  window.addEventListener("framediff:sync", handler);
  return () => window.removeEventListener("framediff:sync", handler);
}
