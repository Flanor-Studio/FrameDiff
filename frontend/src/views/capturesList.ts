import { api, CaptureSummary } from "../api";

export function renderCapturesList(container: HTMLElement) {
  let captures: CaptureSummary[] = [];
  let total = 0;
  let page = 0;
  const pageSize = 15;
  let query = "";
  let selectedScenario = "";
  let sortBy = "created_at";
  let sortDesc = true;
  let pollInterval: number | null = null;

  container.innerHTML = `
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <div>
          <h1 style="font-size: 20px; font-weight: 700; margin-bottom: 4px;">Capture Bundles</h1>
          <p style="color: var(--text-muted); font-size: 13px;">Historical game session evidence, media, and derivations.</p>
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
          <input type="text" id="search-input" placeholder="Search capture ID, scenario, build..." style="flex: 1 1 240px;" />
          <select id="scenario-filter" style="flex: 0 1 180px;">
            <option value="">All Scenarios</option>
          </select>
          <select id="sort-filter" style="flex: 0 1 160px;">
            <option value="created_at:desc">Newest First</option>
            <option value="created_at:asc">Oldest First</option>
            <option value="duration_ms:desc">Longest Duration</option>
          </select>
        </div>
      </div>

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
  const sortFilter = container.querySelector("#sort-filter") as HTMLSelectElement;
  const contentDiv = container.querySelector("#captures-content") as HTMLElement;
  const paginationDiv = container.querySelector("#pagination-controls") as HTMLElement;

  async function loadData() {
    try {
      const res = await api.listCaptures({
        scenario: selectedScenario || undefined,
        query: query.trim() || undefined,
        sort_by: sortBy,
        sort_desc: sortDesc,
        limit: pageSize,
        offset: page * pageSize,
      });

      captures = res.captures;
      total = res.total;

      // Populate scenarios filter if empty
      if (scenarioFilter.options.length <= 1) {
        const scenarios = new Set<string>();
        captures.forEach((c) => {
          if (c.scenario) scenarios.add(c.scenario);
        });
        scenarios.forEach((s) => {
          const opt = document.createElement("option");
          opt.value = s;
          opt.textContent = s;
          scenarioFilter.appendChild(opt);
        });
      }

      renderList();
    } catch (err: any) {
      contentDiv.innerHTML = `
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${err.message}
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
        const resStr = c.resolution ? `${c.resolution[0]}x${c.resolution[1]}` : "unknown res";
        const statusBadge =
          c.status === "completed"
            ? '<span class="badge badge-success">Completed</span>'
            : '<span class="badge badge-warning">Incomplete</span>';

        return `
          <tr>
            <td>
              <a href="#/captures/${encodeURIComponent(c.capture_id)}" style="font-weight: 600; text-decoration: none; color: var(--primary); font-family: var(--font-mono);">
                ${c.capture_id}
              </a>
            </td>
            <td>
              <span class="badge badge-neutral" style="font-weight: 600;">${c.scenario || "unspecified"}</span>
            </td>
            <td style="color: var(--text-muted); font-size: 12px;">
              ${new Date(c.created_at).toLocaleString()}
            </td>
            <td>
              <span class="badge badge-neutral">${resStr}</span>
              <span class="badge badge-neutral">${durStr}</span>
            </td>
            <td style="font-family: var(--font-mono); font-size: 12px; color: var(--text-muted);">
              ${c.build || "unknown"}
            </td>
            <td>
              ${statusBadge}
            </td>
            <td style="font-size: 12px; color: var(--text-muted);">
              <span>${c.events_count} events</span> &middot;
              <span>${c.derived_count} derived</span>
            </td>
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
        <table class="data-table">
          <thead>
            <tr>
              <th>Capture ID</th>
              <th>Scenario</th>
              <th>Date</th>
              <th>Format</th>
              <th>Build</th>
              <th>Status</th>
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
    loadData();
  });

  scenarioFilter.addEventListener("change", () => {
    selectedScenario = scenarioFilter.value;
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
  pollInterval = window.setInterval(() => {
    loadData();
  }, 5000);

  // Cleanup on navigation away
  const observer = new MutationObserver(() => {
    if (!document.contains(container) && pollInterval !== null) {
      clearInterval(pollInterval);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
