import { api } from "../api";
import type { CaptureDetail } from "../api";
import { anchor, element } from "./historyUi";
import type { Observation } from "./historyUi";

function captureEvents(capture: CaptureDetail) {
  const counts = new Map<string, number>();
  return new Map(capture.events.map(event => {
    const occurrence = event.occurrence ?? counts.get(event.event) ?? 0;
    counts.set(event.event, occurrence + 1);
    return [JSON.stringify([event.event, occurrence]), event] as const;
  }));
}

export function reviewContext(parent: HTMLElement, baseline: Observation, candidate: Observation) {
  if (!baseline.capture || !candidate.capture) return;
  const panel = element("details");
  panel.append(element("summary", "Gameplay events and runtime"));
  parent.append(panel);
  let loaded = false;
  let fetching = false;
  let failure: HTMLElement | undefined;
  panel.ontoggle = async () => {
    if (!panel.open || loaded || fetching) return;
    fetching = true;
    failure?.remove();
    const loading = element("p", "Loading recording context…");
    panel.append(loading);
    try {
      const before = await api.getCapture(baseline.capture!);
      const after = baseline.capture === candidate.capture ? before : await api.getCapture(candidate.capture!);
      const left = captureEvents(before);
      const right = captureEvents(after);
      const changes = [];
      for (const key of new Set([...left.keys(), ...right.keys()])) {
        const old = left.get(key);
        const current = right.get(key);
        if (JSON.stringify(old) !== JSON.stringify(current)) {
          const [event, occurrence] = JSON.parse(key);
          changes.push({event, occurrence, baseline:old ?? null, candidate:current ?? null});
        }
      }
      const runtime = Object.fromEntries([...new Set([...Object.keys(before.runtime), ...Object.keys(after.runtime)])]
        .filter(key => JSON.stringify(before.runtime[key]) !== JSON.stringify(after.runtime[key]))
        .map(key => [key, {baseline:before.runtime[key] ?? null, candidate:after.runtime[key] ?? null}]));
      panel.append(element("p", `${changes.length} event differences across the full source recordings.`),
        element("pre", JSON.stringify({events:changes.slice(0, 50), runtime}, null, 2), "review-context-data"));
      if (changes.length > 50) panel.append(element("p", "Showing the first 50 event differences."));
      panel.append(anchor("Open candidate recording", "#/captures/" + encodeURIComponent(candidate.capture!)));
      loaded = true;
    } catch (error) {
      failure = element("p", String(error), "notice-box danger");
      panel.append(failure);
    } finally {
      loading.remove();
      fetching = false;
    }
  };
}
