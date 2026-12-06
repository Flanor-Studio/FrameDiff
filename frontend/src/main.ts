import { html, installCopyControls } from "./ui";
import { getSession } from "./api";
import { renderCapturesList } from "./views/capturesList";
import { renderCaptureDetail } from "./views/captureDetail";
import { renderCompareView } from "./views/compareView";
import { renderReplayView } from "./views/replayView";
import { renderActivityView } from "./views/activityView";

import { renderMapView } from "./views/mapView";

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
        <a href="#/captures" class="brand">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
          </svg>
          <span>FrameDiff</span>
          <span class="brand-badge">inspector</span>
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

      <nav class="nav-links">
        <a href="#/captures" class="nav-link" id="nav-captures">Captures</a>
        <a href="#/map" class="nav-link" id="nav-map">Visual map</a>
        <a href="#/replay" class="nav-link" id="nav-replay">Replay</a>
        <a href="#/compare" class="nav-link" id="nav-compare">Compare</a>
        <a href="#/activity" class="nav-link" id="nav-activity">Activity</a>
      </nav>

      <div class="header-right">
        <button id="copy-link-btn" class="btn btn-sm" title="Copy current local URL">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          Copy Link
        </button>
      </div>
    </header>

    <main id="main-content"></main>
  `;

  installCopyControls(appDiv);

  const copyLinkBtn = document.getElementById("copy-link-btn") as HTMLButtonElement;
  copyLinkBtn.onclick = () => {
    navigator.clipboard.writeText(window.location.href);
    copyLinkBtn.textContent = "Copied!";
    setTimeout(() => {
      copyLinkBtn.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `;
    }, 2000);
  };

  function handleRoute() {
    const mainContent = document.createElement("div");
    document.getElementById("main-content")!.replaceChildren(mainContent);
    const hash = window.location.hash || "#/captures";
    const [pathPart, queryPart] = hash.slice(1).split("?");
    const params = new URLSearchParams(queryPart || "");

    // Update active nav link
    document.querySelectorAll(".nav-link").forEach((link) => link.classList.remove("active"));
    if (pathPart === "/map") {
      document.getElementById("nav-map")?.classList.add("active");
    } else if (pathPart === "/replay") {
      document.getElementById("nav-replay")?.classList.add("active");
    } else if (pathPart.startsWith("/compare")) {
      document.getElementById("nav-compare")?.classList.add("active");
    } else if (pathPart.startsWith("/activity")) {
      document.getElementById("nav-activity")?.classList.add("active");
    } else {
      document.getElementById("nav-captures")?.classList.add("active");
    }

    if (pathPart === "/map") {
      renderMapView(mainContent, params);
    } else if (pathPart === "/replay") {
      renderReplayView(mainContent, params);
    } else if (pathPart.startsWith("/captures/")) {
      const captureId = decodeURIComponent(pathPart.slice("/captures/".length));
      renderCaptureDetail(mainContent, captureId, params);
    } else if (pathPart === "/compare") {
      renderCompareView(mainContent, params);
    } else if (pathPart === "/activity") {
      renderActivityView(mainContent);
    } else {
      renderCapturesList(mainContent);
    }
  }

  window.addEventListener("hashchange", handleRoute);
  handleRoute();
}

init();
