import { anchor, read } from "./historyUi";
import { html, identifier, reviewBadge, reviewLabels } from "../ui";
import { api, CaptureSummary } from "../api";

export function renderCapturesList(container: HTMLElement, signal: AbortSignal) {
  let captures: CaptureSummary[] = [];
  let total = 0;
  let page = 0;
  const pageSize = 15;
  let query = "";
  let selectedScenario = "";
  let sortBy = "created_at";
  let sortDesc = true;
  let requestId = 0;

  container.innerHTML = `
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <div>
          <h1>Library</h1>
        </div>
        <div style="display: flex; gap: 10px; align-items: center;">
          <button id="refresh-btn" class="btn" title="Scan disk for newly completed captures">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
            Refresh
          </button>
        </div>
      </div>

      <!-- Filters & Search Toolbar -->
      <div class="card" style="margin-bottom: 20px; padding: 12px;">
        <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
          <input type="text" id="search-input" aria-label="Search library" placeholder="Screens, events, build, branch, date, resolution…" style="flex: 1 1 240px;" />
          <select id="scenario-filter" aria-label="Scenario" style="flex: 0 1 180px;">
            <option value="">All Scenarios</option>
          </select>
          <select id="review-filter" aria-label="Review status">
            <option value="">All Review Statuses</option>
            ${Object.entries(reviewLabels).map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}
          </select>
          <select id="sort-filter" style="flex: 0 1 160px;">
            <option value="created_at:desc">Newest First</option>
            <option value="created_at:asc">Oldest First</option>
            <option value="duration_ms:desc">Longest Duration</option>
          </select>
        </div>
      </div>

      <div id="subject-matches" class="history-tools" aria-live="polite"></div>
      <!-- Captures List Container -->
      <div id="captures-content">
        <div style="text-align: center; padding: 40px; color: var(--text-muted);">Loading captures...</div>
      </div>

      <!-- Pagination -->
      <div id="pagination-controls" style="display: flex; justify-content: space-between; align-items: center; margin-top: 16px;"></div>
    </div>
  `;

  const refreshBtn = container.querySelector("#refresh-btn") as HTMLButtonElement;
  const searchInput = container.querySelector("#search-input") as HTMLInputElement;
  const scenarioFilter = container.querySelector("#scenario-filter") as HTMLSelectElement;
  const reviewFilter = container.querySelector<HTMLSelectElement>("#review-filter")!;
  const sortFilter = container.querySelector("#sort-filter") as HTMLSelectElement;
  const contentDiv = container.querySelector("#captures-content") as HTMLElement;
  const paginationDiv = container.querySelector("#pagination-controls") as HTMLElement;

  const matches = container.querySelector<HTMLElement>("#subject-matches")!;
  let pending: AbortController | undefined;
  let searchTimer: number | undefined;
  async function searchHistory(term: string) {
    pending?.abort();
    matches.replaceChildren();
    if (!term) return;
    const status = term.toLowerCase();
    if (["changed","unchanged","missing","uncovered"].includes(status)) {
      matches.append(anchor("Show " + status + " subjects", "#/map?mode=history&view=list&status=" + status));
    }
    const controller = pending = new AbortController();
    try {
      const subjects = await read<{label:string; address:string}[]>(
        "query/find?" + new URLSearchParams({text:term}), controller.signal);
      if (!controller.signal.aborted) {
        matches.append(...subjects.map(item => anchor(item.label, item.address)));
      }
    } catch (error) {
      if (!controller.signal.aborted) matches.append("Subject search unavailable");
    }
  }

  async function loadData(): Promise<void> {
    window.clearTimeout(searchTimer);
    const id = ++requestId;
    void searchHistory(query.trim());
    try {
      const res = await api.listCaptures({
        scenario: selectedScenario || undefined,
        review_status: reviewFilter.value || undefined,
        query: query.trim() || undefined,
        sort_by: sortBy,
        sort_desc: sortDesc,
        limit: pageSize,
        offset: page * pageSize,
      });

      if (id !== requestId || !contentDiv.isConnected) return;
      captures = res.captures;
      total = res.total;
      if (!captures.length && total && page) {
        page = Math.ceil(total / pageSize) - 1;
        return loadData();
      }
      scenarioFilter.replaceChildren(new Option("All Scenarios", ""),
        ...res.scenarios.map(scenario => {
          const option = new Option(scenario, scenario);
          option.dir = "auto";
          return option;
        }));
      scenarioFilter.value = selectedScenario;
      renderList();
    } catch (err: any) {
      if (id !== requestId || !contentDiv.isConnected) return;
      contentDiv.innerHTML = `
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${html(err.message)}
        </div>
      `;
    }
  }

  function renderList() {
    if (captures.length === 0) {
      contentDiv.innerHTML = `
        <div class="card" style="text-align: center; padding: 48px 20px;">
          <div style="margin-bottom: 12px; color: var(--text-muted);">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
          </div>
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 6px;">No Capture Bundles Found</h3>
          <p style="color: var(--text-muted); font-size: 13px; max-width: 480px; margin: 0 auto 20px;">
            Run a scenario via adapter or ingest a video recording using the framediff CLI:
          </p>
          <div style="display: inline-flex; flex-direction: column; gap: 8px; text-align: left;">
            <code class="code-pill" style="font-size: 12px; padding: 6px 12px;">framediff capture &lt;scenario_name&gt;</code>
            <code class="code-pill" style="font-size: 12px; padding: 6px 12px;">framediff ingest &lt;path/to/video.mp4&gt; --scenario &lt;name&gt;</code>
          </div>
        </div>
      `;
      paginationDiv.innerHTML = "";
      return;
    }

    let rowsHtml = captures
      .map((c) => {
        const durStr = c.duration_ms ? `${(c.duration_ms / 1000).toFixed(1)}s` : "unknown dur";
        const resStr = c.resolution ? `${c.resolution[0]}×${c.resolution[1]}` : "unknown res";
        const statusBadge =
          c.status === "completed"
            ? '<span class="badge badge-success">Completed</span>'
            : '<span class="badge badge-warning">Incomplete</span>';

        return `
          <tr>
            <td><div class="capture-row-identity">
              ${c.thumbnail_artifact_id ? `<img class="capture-thumb" src="${api.getMediaUrl(c.thumbnail_artifact_id)}" alt="" loading="lazy">` : ""}
              <a href="#/captures/${encodeURIComponent(c.capture_id)}" dir="auto">${html(c.scenario || "Unspecified scenario")}</a>
            </div></td>
            <td>${identifier(c.capture_id, "#/captures/" + encodeURIComponent(c.capture_id))}</td>
            <td class="compact-cell" title="${html(new Date(c.created_at).toLocaleString())}">${relativeDate(c.created_at)}</td>
            <td class="compact-cell">${resStr} · ${durStr}</td>
            <td>${c.build ? identifier(c.build) : "unknown"}</td>
            <td>${statusBadge}</td>
            <td>${reviewBadge(c.review_status ?? "unreviewed")}</td>
            <td class="compact-cell">${c.events_count} events · ${c.derived_count} derived</td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(c.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(c.capture_id)}" class="btn btn-sm">Compare</a>
            </td>
          </tr>
        `;
      })
      .join("");

    contentDiv.innerHTML = `
      <div class="data-table-wrap">
        <table class="data-table captures-table">
          <thead>
            <tr>
              <th>Scenario</th>
              <th>Capture ID</th>
              <th>Date</th>
              <th>Format</th>
              <th>Build</th>
              <th>Status</th>
              <th>Review</th>
              <th>Evidence</th>
              <th style="text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;

    // Pagination
    const totalPages = Math.ceil(total / pageSize) || 1;
    paginationDiv.innerHTML = `
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, total)} of ${total} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${page === 0 ? "disabled" : ""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${page + 1} of ${totalPages}
        </span>
        <button id="next-page" class="btn btn-sm" ${page + 1 >= totalPages ? "disabled" : ""}>Next</button>
      </div>
    `;

    container.querySelector("#prev-page")?.addEventListener("click", () => {
      if (page > 0) {
        page--;
        loadData();
      }
    });

    container.querySelector("#next-page")?.addEventListener("click", () => {
      if ((page + 1) * pageSize < total) {
        page++;
        loadData();
      }
    });
  }

  // Event Listeners
  refreshBtn.addEventListener("click", () => {
    loadData();
  });

  searchInput.addEventListener("input", () => {
    query = searchInput.value;
    page = 0;
    requestId++;
    pending?.abort();
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(loadData, 200);
  });

  scenarioFilter.addEventListener("change", () => {
    selectedScenario = scenarioFilter.value;
    page = 0;
    loadData();
  });

  reviewFilter.addEventListener("change", () => {
    page = 0;
    loadData();
  });

  sortFilter.addEventListener("change", () => {
    const [sb, sd] = sortFilter.value.split(":");
    sortBy = sb;
    sortDesc = sd === "desc";
    page = 0;
    loadData();
  });

  // Initial load
  loadData();

  // Background polling every 5 seconds to discover new captures
  const pollInterval = window.setInterval(() => {
    if (!contentDiv.contains(document.activeElement)) loadData();
  }, 5000);

  signal.addEventListener("abort", () => {
    window.clearInterval(pollInterval);
    window.clearTimeout(searchTimer);
    pending?.abort();
  }, { once: true });
}

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" });

function relativeDate(timestamp: string) {
  const date = new Date(timestamp);
  const seconds = (date.getTime() - Date.now()) / 1000;
  if (!Number.isFinite(seconds)) return "Unknown";
  if (Math.abs(seconds) < 60) return relativeTime.format(0, "second");
  if (Math.abs(seconds) < 3600) return relativeTime.format(Math.trunc(seconds / 60), "minute");
  if (Math.abs(seconds) < 86400) return relativeTime.format(Math.trunc(seconds / 3600), "hour");
  if (Math.abs(seconds) < 604800) return relativeTime.format(Math.trunc(seconds / 86400), "day");
  return html(date.toLocaleDateString());
}
