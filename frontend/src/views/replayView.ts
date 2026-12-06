import { identifier } from "../ui";
import { api, getReplay, recaptureView } from "../api";
import type { ReplayAction } from "../api";
import { anchor, button, element } from "./historyUi";

let showHotspots = false;

export async function renderReplayView(container: HTMLElement, params: URLSearchParams) {
  const replayHash = window.location.hash;
  const page = element("section", "", "replay-page");
  container.replaceChildren(page);
  page.append(element("h1", "Game replay"));
  const status = element("p", "Loading replay…");
  status.setAttribute("role", "status");
  page.append(status);

  try {
    const replay = await getReplay();
    if (!page.isConnected) return;
    status.textContent = "";
    if (replay.build) {
      const build = element("p", "", "recorded-build");
      build.innerHTML = "Recorded build " + identifier(replay.build);
      status.before(build);
    }
    const key = params.get("view") || replay.start;
    const view = Object.prototype.hasOwnProperty.call(replay.views, key) ? replay.views[key] : undefined;

    const layout = element("div", "", "replay-layout");
    const directory = element("aside", "", "replay-directory");
    const search = element("input");
    search.type = "search";
    search.placeholder = "Find a view";
    search.setAttribute("aria-label", "Find a view");
    const links = element("ul");
    const views = Object.values(replay.views).map((entry) => {
      const row = element("li");
      const link = anchor(entry.label, entry.link);
      if (entry.key === key) link.setAttribute("aria-current", "page");
      row.append(link);
      return { row, text: `${entry.label} ${entry.key} ${entry.screen} ${entry.phase || ""}`.toLowerCase() };
    });
    links.append(...views.map(({ row }) => row));
    search.oninput = () => {
      const query = search.value.trim().toLowerCase();
      for (const { row, text } of views) row.hidden = !text.includes(query);
    };
    directory.onkeydown = event => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      const target = event.target as HTMLElement;
      if (target !== search && !links.contains(target)) return;
      const visible = [...links.querySelectorAll<HTMLAnchorElement>("li:not([hidden]) a")];
      if (!visible.length) return;
      event.preventDefault();
      const current = visible.indexOf(target as HTMLAnchorElement);
      const start = event.key === "ArrowDown" ? 0 : visible.length - 1;
      const next = current === -1 ? start : Math.max(0, Math.min(visible.length - 1, current + (event.key === "ArrowDown" ? 1 : -1)));
      visible[next].focus();
    };
    const recordings = element("details");
    recordings.append(element("summary", "Full recordings"));
    for (const run of replay.journeys) recordings.append(anchor(run.key.replaceAll("-", " "), run.link));
    directory.append(search, links, recordings);

    const player = element("div", "", "replay-player");
    layout.append(directory, player);
    page.append(layout);
    if (!view) {
      status.textContent = "Choose a recorded view from the list.";
      return;
    }

    const breadcrumb = element("nav", "", "replay-breadcrumb");
    breadcrumb.setAttribute("aria-label", "Replay path");
    // The shortest recorded path also works for direct links to this view.
    const queue = [replay.start];
    const parent = new Map<string, string | null>([[replay.start, null]]);
    for (const source of queue) {
      if (source === key) break;
      for (const action of replay.views[source].actions) {
        if (!parent.has(action.target)) {
          parent.set(action.target, source);
          queue.push(action.target);
        }
      }
    }
    const path = [key];
    for (let previous = parent.get(key); previous; previous = parent.get(previous)) path.unshift(previous);
    for (const entry of path) {
      if (entry === key) {
        const current = element("span", view.label);
        current.setAttribute("aria-current", "page");
        breadcrumb.append(current);
      } else {
        const separator = element("span", "›");
        separator.setAttribute("aria-hidden", "true");
        breadcrumb.append(anchor(replay.views[entry].label, replay.views[entry].link), separator);
      }
    }

    const stage = element("div", "", "replay-stage");
    stage.classList.toggle("show-hotspots", showHotspots);
    const [width, height] = view.size;
    stage.style.aspectRatio = `${width} / ${height}`;
    const poster = element("img");
    poster.src = api.getMediaUrl(view.poster);
    poster.alt = view.label;
    stage.append(poster);
    const controls = element("div", "", "replay-controls");
    const evidence = element("div", "", "replay-controls");
    const captureStatus = element("span");
    captureStatus.setAttribute("role", "status");
    const capture = button("Recapture this view", async () => {
      capture.disabled = true;
      captureStatus.textContent = "Recording view…";
      try {
        const { job_id } = await recaptureView(view.key);
        while (page.isConnected) {
          const { job } = await api.getJob(job_id);
          if (job.status === "failed") throw new Error(job.error);
          if (job.status === "succeeded") {
            captureStatus.replaceChildren(anchor("Open fresh capture", job.result.capture_link));
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      } catch (error) {
        captureStatus.textContent = String(error instanceof Error ? error.message : error);
      } finally {
        capture.disabled = false;
      }
    });
    evidence.append(anchor("Open source capture", view.capture_link), capture, captureStatus);
    const header = element("div", "", "replay-stage-header");
    const toggle = element("label", "", "hotspot-toggle");
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.checked = showHotspots;
    checkbox.onchange = () => {
      showHotspots = checkbox.checked;
      stage.classList.toggle("show-hotspots", showHotspots);
    };
    toggle.append(checkbox, "Show Hotspots");
    header.append(breadcrumb);
    if (view.actions.some(action => action.rect)) header.append(toggle);
    player.append(header, stage, controls, evidence);

    let activeClip: HTMLVideoElement | undefined;
    const play = (action: ReplayAction) => {
      if (activeClip) return;
      const destination = replay.views[action.target];
      status.textContent = `Loading ${action.label}…`;
      const video = element("video");
      activeClip = video;
      video.src = api.getMediaUrl(action.clip);
      video.playsInline = true;
      video.controls = true;
      const openDestination = () => {
        if (!page.isConnected || window.location.hash !== replayHash) return;
        if (replayHash === destination.link) {
          void renderReplayView(container, new URLSearchParams({ view: destination.key }));
        } else {
          window.location.hash = destination.link;
        }
      };
      video.onended = openDestination;
      video.onplaying = () => { status.textContent = `Playing ${action.label}…`; };
      const continueLink = anchor(`Continue to ${destination.label}`, destination.link);
      continueLink.className = "btn btn-sm";
      continueLink.onclick = (event) => {
        if (replayHash !== destination.link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openDestination();
      };
      const showError = () => {
        status.textContent = "Playback failed. You can still open the recorded destination.";
      };
      video.onerror = showError;
      toggle.hidden = true;
      stage.replaceChildren(video);
      controls.replaceChildren(continueLink);
      video.focus({ preventScroll: true });
      video.play().catch((error) => {
        if (error.name === "NotAllowedError" && !video.error) {
          status.textContent = `Press Play to watch ${action.label}.`;
        } else {
          showError();
        }
      });
    };

    for (const action of view.actions) {
      const destination = replay.views[action.target];
      const playAction = () => play(action);
      const actionButton = button(action.label, playAction);
      actionButton.title = `Open ${destination.label}`;
      controls.append(actionButton);
      if (!action.rect) continue;
      const [x, y, w, h] = action.rect;
      const hotspot = button("", playAction);
      hotspot.className = "replay-hotspot";
      hotspot.dir = "auto";
      hotspot.setAttribute("aria-label", action.label);
      hotspot.title = action.label;
      Object.assign(hotspot.style, {
        left: `${x / width * 100}%`, top: `${y / height * 100}%`,
        width: `${w / width * 100}%`, height: `${h / height * 100}%`,
      });
      stage.append(hotspot);
    }
    const input = params.get("input");
    if (input !== null) {
      const action = view.actions.find((entry) => entry.input === input);
      if (action) play(action);
      else status.textContent = "This action is no longer recorded for this view.";
    }
  } catch (error) {
    status.textContent = String(error instanceof Error ? error.message : error);
  }
}
