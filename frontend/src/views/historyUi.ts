import { fetchWithSession } from "../api";

export interface Project {
  heads: string[]; name: string; id: string; revisions: string[]; variants: string[];
  refs: {name: string; kind: string; rev: string}[];
}
export interface Observation {
  id: string; revision: string; subject: string; media: {mime: string; width: number; height: number; duration_ms?: number};
  at_ms?: number; end_ms?: number; frame?: {identity: {ordinal: number}; actual_ms: number}; last_frame?: number;
  region?: number[]; variant: Record<string, unknown>; variant_key: string; run: string; capture?: string;
  created_at: string; captured_at?: string; event?: string;
  review?: {decision: string}; branch_review?: {branch:string; status:string}; method: string; assignment?: {reason: string};
}
export interface Subject {
  id: string; key: string; label: string; kind: string; status: string; flow: string; aliases: string[];
  inside: string[]; predecessors: string[]; source?: string; target?: string; coverage: string; change?: string;
  match?: string; observation?: Observation; history: Observation[];
}
export type Params = Record<string, string | null>;
export const readable = (s: string) => s.replaceAll("_", " ");

export function url(params: URLSearchParams, changes: Params = {}) {
  const q = new URLSearchParams(params);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === "") q.delete(k);
    else q.set(k, v);
  }
  return "#/map?" + q;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, value = "", cls = "") {
  const el = document.createElement(tag);
  if (value) {
    el.textContent = value;
    el.dir = "auto";
  }
  if (cls) el.className = cls;
  return el;
}

export function svgElement<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, content = "") {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (content) {
    node.textContent = content;
    node.setAttribute("unicode-bidi", "plaintext");
  }
  return node;
}

export function anchor(label: string, href: string) {
  const el = element("a", label);
  // Links can come from imported replay.json/packs; only allow in-app, same-origin or http(s) targets.
  el.href = /^(#|\/(?![\/\\])|https?:\/\/)/i.test(href) ? href : "#/";
  return el;
}

export function button(label: string, fn: () => void) {
  const b = element("button", label, "btn btn-sm");
  b.onclick = fn;
  return b;
}

export function select(label: string, values: [string,string][], current: string, change: (value: string) => void) {
  const wrapper = element("label", label);
  const control = element("select");
  control.setAttribute("aria-label", label);
  for (const [v, text] of values) control.add(new Option(text, v));
  control.value = current;
  control.onchange = () => change(control.value);
  wrapper.append(control);
  return wrapper;
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail ?? payload?.error ?? (response.statusText || String(response.status));
    if (detail?.code === "reference_conflict") {
      const ids = (items: string[]) => items.length ? items.join(", ") : "none";
      throw Error(`Approved evidence changed. Expected ${ids(detail.expected)}. Current ${ids(detail.actual)}. Reload before reviewing again.`);
    }
    if (detail?.code === "branch_head_conflict") {
      throw Error(`Branch moved from ${detail.expected_revision} to ${detail.actual_revision}. Reload before reviewing again.`);
    }
    if (detail?.code === "assignment_conflict") throw Error("The evidence assignment changed. Reload before reviewing again.");
    throw Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return response.json() as Promise<T>;
}

export async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  return json(await fetch("/api/v1/history/" + path, {signal}));
}

export async function write<T>(path: string, payload: object): Promise<T> {
  return json(await fetchWithSession("/api/v1/history/" + path, {
    method: "POST",
    body: JSON.stringify(payload)
  }));
}

export function mediaUrl(project: string, o: Observation, frame?: number, crop = false) {
  const q = new URLSearchParams({project});
  if (frame !== undefined) q.set("frame", String(frame));
  if (crop) q.set("crop", "true");
  return "/api/v1/history/observations/" + encodeURIComponent(o.id) + "/media?" + q;
}

export function image(project: string, obs: Observation, frame = obs.frame?.identity.ordinal ?? 0, crop = false) {
  const img = element("img");
  img.alt = obs.revision + " · frame " + frame;
  img.src = mediaUrl(project, obs, frame, crop);
  img.loading = "lazy";
  return img;
}
