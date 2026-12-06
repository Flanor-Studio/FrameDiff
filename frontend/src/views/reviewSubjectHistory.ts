import { anchor, button, element, read } from "./historyUi";

interface Sample {
  revision: string; variant_key: string; run: string | null; match: string; address: string;
  event: string | null; occurrence: number | null; region: number[] | null; visual_digest: string;
  end_ms: number | null;
}

export function subjectHistory(parent: HTMLElement, scope: URLSearchParams) {
  const panel = element("details");
  panel.append(element("summary", "Subject history"));
  parent.append(panel);
  const query = new URLSearchParams({project:scope.get("project")!, subject:scope.get("subject")!, rev:scope.get("rev")!});
  const stats = element("p");
  stats.setAttribute("role", "status");
  const list = element("ul");
  const next = button("Next samples", () => void load());
  panel.ontoggle = () => {
    if (!panel.open || panel.contains(stats)) return;
    panel.append(stats, list, next);
    void load();
  };

  async function load() {
    next.disabled = true;
    try {
      const page = await read<{items:Sample[]; next_cursor:string | null}>("query/timeline?" + query);
      const samples = new Map<string, Set<string>>();
      const runs = new Set<string>();
      const historical = new Set<string>();
      const exact = new Set<string>();
      const rows = [];
      for (const sample of page.items) {
        (sample.match === "exact" ? exact : historical).add(sample.variant_key);
        if (sample.run !== null) runs.add(JSON.stringify([sample.revision, sample.run]));
        const key = JSON.stringify([sample.revision, sample.variant_key, sample.event, sample.occurrence,
          sample.region, sample.end_ms !== null]);
        const digests = samples.get(key) ?? new Set<string>();
        digests.add(sample.visual_digest);
        samples.set(key, digests);
        const row = element("li");
        row.append(anchor(sample.revision, sample.address), " · ", element("code", sample.variant_key));
        rows.push(row);
      }
      const varied = [...samples.values()].filter(values => values.size > 1).length;
      stats.textContent = `${page.items.length} samples · ${runs.size} recorded runs · ${varied} of ${samples.size} comparable groups varied on this page`;
      const gaps = [...historical].filter(key => !exact.has(key));
      list.replaceChildren(...rows);
      if (gaps.length) list.append(element("li", "Historical variants without exact evidence on this page · " + gaps.join(" · ")));
      next.hidden = !page.next_cursor;
      if (page.next_cursor) query.set("cursor", page.next_cursor);
    } catch (error) { stats.textContent = String(error); }
    finally { next.disabled = false; }
  }
}
