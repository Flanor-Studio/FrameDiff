import { html, installCopyControls } from "./ui";
import { getSession } from "./api";
import { renderCapturesList } from "./views/capturesList";
import { renderCaptureDetail } from "./views/captureDetail";
import { renderCompareView } from "./views/compareView";
import { renderReplayView } from "./views/replayView";
import { renderActivityView } from "./views/activityView";

import { renderReviewView } from "./views/reviewView";
import { renderMapView } from "./views/mapView";
import { invalidateHistoryCache } from "./views/historyView";
import { onLiveSync, startLiveSync } from "./sync";

const appDiv = document.getElementById("app") as HTMLElement;

async function init() {
  let projectInfo: any = null;
  try {
    const session = await getSession();
    projectInfo = session.project;
  } catch (e) {
    console.warn("Could not load session project info:", e);
  }

  // Base layout shell
  appDiv.innerHTML = `
    <header class="app-header">
      <div class="header-left">
        <a href="#/map?mode=diff" class="brand">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
          </svg>
          <span>FrameDiff</span>
        </a>
        ${
          projectInfo
            ? `<div class="project-context">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
                <span>${html(projectInfo.project_id)}</span>
              </div>`
            : ""
        }
      </div>

      <nav class="nav-links" aria-label="Inspector">
        <a href="#/map?mode=diff" class="nav-link" id="nav-overview">Overview</a>
        <a href="#/map?mode=routes" class="nav-link" id="nav-explore">Explore</a>
        <a href="#/compare" class="nav-link" id="nav-compare">Compare</a>
        <a href="#/map?mode=history" class="nav-link" id="nav-history">History</a>
        <a href="#/captures" class="nav-link" id="nav-captures">Library</a>
      </nav>

      <div class="header-right">
        <span id="sync-pill" class="sync-pill" data-state="synced" role="status" title="Live-synced with local FrameDiff CLI and store">
          <span class="sync-dot" aria-hidden="true"></span>
          <span class="sync-pill-label">Synced</span>
        </span>
        <button id="copy-link-btn" class="btn btn-sm" title="Copy current local URL">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          Copy Link
        </button>
      </div>
    </header>

    <main id="main-content"></main>
  `;

  installCopyControls(appDiv);
  startLiveSync(document.getElementById("sync-pill"));
  onLiveSync(() => invalidateHistoryCache());

  const copyLinkBtn = document.getElementById("copy-link-btn") as HTMLButtonElement;
  copyLinkBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      copyLinkBtn.textContent = "Copy failed";
      return;
    }
    copyLinkBtn.textContent = "Copied!";
    setTimeout(() => {
      copyLinkBtn.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `;
    }, 2000);
  };

  let routeCleanup = new AbortController();
  function handleRoute() {
    routeCleanup.abort();
    routeCleanup = new AbortController();
    const { signal } = routeCleanup;
    const mainContent = document.createElement("div");
    document.getElementById("main-content")!.replaceChildren(mainContent);
    const hash = window.location.hash || (location.pathname === "/"
      ? "#/map?mode=diff" : "#" + location.pathname + location.search);
    const [pathPart, queryPart] = hash.slice(1).split("?");
    const params = new URLSearchParams(queryPart || "");

    const route = pathPart.split("/")[1];
    const destination = route === "status" ? "overview"
      : route === "map" ? (params.get("mode") === "diff" ? "overview"
      : params.get("mode") === "routes" || !params.size ? "explore" : "history")
      : ({review:"overview", activity:"overview", replay:"explore"} as Record<string,string>)[route] || route;
    document.querySelectorAll(".nav-link").forEach(link => {
      const active = link.id === "nav-" + destination;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    if (pathPart === "/status") {
      const statusParams = new URLSearchParams(params);
      statusParams.set("mode", "diff");
      renderMapView(mainContent, statusParams, signal);
    } else if (pathPart === "/review") {
      renderReviewView(mainContent, params);
    } else if (pathPart === "/map") {
      renderMapView(mainContent, params, signal);
    } else if (pathPart === "/replay") {
      renderReplayView(mainContent, params);
    } else if (pathPart.startsWith("/captures/")) {
      try {
        const captureId = decodeURIComponent(pathPart.slice("/captures/".length));
        void renderCaptureDetail(mainContent, captureId, params, signal);
      } catch {
        mainContent.textContent = "Invalid capture address.";
      }
    } else if (pathPart === "/compare") {
      renderCompareView(mainContent, params);
    } else if (pathPart === "/activity") {
      renderActivityView(mainContent);
    } else {
      renderCapturesList(mainContent, signal);
    }
  }

  window.addEventListener("hashchange", handleRoute);
  handleRoute();
}

init();
