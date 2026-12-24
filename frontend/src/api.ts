/**
 * API client for FrameDiff inspector backend.
 * Automatically fetches and includes CSRF token for mutating requests.
 */

export interface CaptureSummaryConfig {
  mode: string;
  source_dir?: string | null;
  base_url?: string | null;
  steps_count: number;
  config_path?: string | null;
}

export interface SessionInfo {
  token: string;
  project: {
    root: string;
    project_id: string;
    artifact_dir: string;
    asset_roots: string[];
    config_path?: string | null;
    capture?: CaptureSummaryConfig | null;
  };
}

export interface StatusObservation {
  id: string;
  revision: string;
  variant: Record<string, unknown>;
  variant_key: string;
  is_clip: boolean;
  frame_ordinal?: number;
  start_ms?: number | null;
  end_ms?: number | null;
  width?: number | null;
  height?: number | null;
  mime?: string | null;
  event?: string | null;
  occurrence?: number | null;
  visual_digest?: string | null;
  thumbnail_url: string;
  media_url: string;
  address: string;
}

export type StatusBucket =
  | "modified"
  | "added"
  | "removed"
  | "missing"
  | "attention"
  | "within_tolerance"
  | "unchanged";

export interface StatusItem {
  subject: string;
  key: string;
  label: string;
  kind: string;
  flow: string;
  status: StatusBucket;
  reason?: string | null;
  variant_key?: string | null;
  approved: boolean;
  review_status?: string | null;
  baseline_source?: string | null;
  head: StatusObservation | null;
  base: StatusObservation | null;
  metrics: {
    changed_pixels?: number;
    changed_ratio?: number;
    global_luminance_ssim?: number;
    within_tolerance?: boolean;
    pixel_status?: string;
    regions?: Array<Record<string, any>>;
    diff_url?: string;
    start_ms?: number;
    end_ms?: number;
    duration_ms?: number;
    before_duration_ms?: number;
    duration_delta_ms?: number;
    onset_delta_ms?: number;
    motion_status?: string;
  };
  address: string;
  compare_url: string;
}

export interface VisualStatusResponse {
  schema_version: number;
  project: string;
  project_id: string | null;
  revision: string | null;
  branch: string | null;
  baseline_mode: string;
  baseline: string | null;
  baseline_revision?: string | null;
  variant?: Record<string, unknown> | null;
  state_version: string;
  counts: Record<StatusBucket, number>;
  total: number;
  checked: number;
  clean: boolean;
  items: StatusItem[];
  groups: Record<StatusBucket, StatusItem[]>;
}

export interface SyncStateResponse {
  ok: boolean;
  state_version: string;
  vh_sequence: number;
  captures_count: number;
  operations_seq: number;
  replay_mtime_ns: number;
}

export interface CaptureSummary {
  capture_id: string;
  project_id: string;
  scenario: string | null;
  build: string | null;
  seed: number | null;
  created_at: string;
  resolution: [number, number] | null;
  duration_ms: number | null;
  status: string;
  review_status: ReviewRecord["decision"] | "unreviewed";
  events_count: number;
  derived_count: number;
  thumbnail_artifact_id: string | null;
  time_model?: Record<string, any>;
}

export interface GameplayEvent {
  timestamp_ms: number;
  event: string;
  sim_tick?: number;
  sim_time_ms?: number;
  source_order?: number;
  occurrence?: number;
  video_seek_ms?: number | null;
  data?: Record<string, any>;
}

export interface Artifact {
  id: string;
  kind: string;
  path: string;
  width?: number;
  height?: number;
  duration_ms?: number;
  timestamp_ms?: number;
  capture_id?: string;
  source_artifact_id?: string;
  crop_rect?: [number, number, number, number];
  transform_params?: Record<string, any>;
  content_hash?: string;
  legacy?: boolean;
}

export interface CaptureDetail {
  manifest: Record<string, any>;
  video: {
    available: boolean;
    artifact_id: string | null;
    probe?: Record<string, any>;
  };
  events: GameplayEvent[];
  runtime: Record<string, any>;
  runtime_snapshot_timestamped: boolean;
  artifacts: Artifact[];
  frames_index: Array<{
    frame_index: number;
    sim_tick?: number;
    sim_time_ms?: number;
    acquisition_wall_time_ms?: number;
    encoded_pts_ms?: number;
  }>;
}

export interface ReviewRevision {
  revision_id?: number;
  review_id: string;
  reviewer: string;
  decision: "accepted" | "needs_work" | "inconclusive";
  observations?: string;
  hypotheses?: string;
  limitations?: string;
  timestamp: string;
}

export interface ReviewRecord {
  id: string;
  target_type: "capture" | "artifact" | "comparison";
  target_id: string;
  reviewer: string;
  decision: "accepted" | "needs_work" | "inconclusive";
  observations?: string;
  hypotheses?: string;
  limitations?: string;
  created_at: string;
  updated_at: string;
  revisions: ReviewRevision[];
}

export interface OperationRecord {
  id: string;
  parent_id?: string;
  name: string;
  caller: "cli" | "ui";
  project_id?: string;
  capture_id?: string;
  artifact_ids: string[];
  started_at: string;
  ended_at?: string;
  duration_ms?: number;
  status: "queued" | "running" | "succeeded" | "failed" | "interrupted";
  stage?: string;
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  error?: string;
}

let sessionPromise: Promise<SessionInfo> | null = null;

export function getSession(): Promise<SessionInfo> {
  if (sessionPromise) return sessionPromise;
  const pending = fetch("/api/v1/session", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`Failed to bootstrap session: ${res.statusText}`);
      const data = await res.json();
      return { token: data.csrf_token, project: data.project };
    })
    .catch((error) => {
      if (sessionPromise === pending) sessionPromise = null;
      throw error;
    });
  return sessionPromise = pending;
}

export function refreshSession(previous?: Promise<SessionInfo>) {
  if (!previous || sessionPromise === previous) sessionPromise = null;
  return getSession();
}

export async function fetchWithSession(endpoint: string, options: RequestInit) {
  const headers = new Headers(options.headers);
  if (typeof options.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const session = getSession();
  headers.set("X-CSRF-Token", (await session).token);
  const response = await fetch(endpoint, { ...options, headers });
  if (response.status !== 403) return response;
  const error = await response.clone().json().catch(() => null);
  if (error?.code !== "invalid_csrf") return response;
  headers.set("X-CSRF-Token", (await refreshSession(session)).token);
  return fetch(endpoint, { ...options, headers });
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const res = await (["POST", "PUT", "DELETE", "PATCH"].includes(method)
    ? fetchWithSession(endpoint, options)
    : fetch(endpoint, options));
  if (!res.ok) {
    let errDetail = `${res.status} ${res.statusText}`;
    try {
      const errJson = await res.json();
      if (errJson.detail) errDetail = errJson.detail.message || errJson.detail;
      else if (errJson.error) errDetail = errJson.error;
    } catch {}
    throw new ApiError(errDetail, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getMediaUrl(artifactId: string): string {
    return `/api/v1/media/${encodeURIComponent(artifactId)}`;
  },

  async listCaptures(params: {
    scenario?: string;
    review_status?: string;
    query?: string;
    sort_by?: string;
    sort_desc?: boolean;
    limit?: number;
    offset?: number;
  } = {}): Promise<{
    total: number;
    limit: number;
    offset: number;
    captures: CaptureSummary[];
    scenarios: string[];
  }> {
    const qs = new URLSearchParams();
    if (params.scenario) qs.set("scenario", params.scenario);
    if (params.review_status) qs.set("review_status", params.review_status);
    if (params.query) qs.set("query", params.query);
    if (params.sort_by) qs.set("sort_by", params.sort_by);
    if (params.sort_desc !== undefined) qs.set("sort_desc", String(params.sort_desc));
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));

    return request(`/api/v1/captures?${qs.toString()}`);
  },

  async getCapture(captureId: string): Promise<CaptureDetail> {
    const res = await request<{ ok: boolean; data: CaptureDetail }>(
      `/api/v1/captures/${encodeURIComponent(captureId)}`
    );
    return res.data;
  },

  async deriveFrame(captureId: string, atMs: number, runAsync: boolean = false) {
    return request<{ ok: boolean; artifact?: Artifact; operation?: OperationRecord; job_id?: string }>(
      "/api/v1/derivations/frame",
      {
        method: "POST",
        body: JSON.stringify({ capture_id: captureId, at_ms: atMs, run_async: runAsync }),
      }
    );
  },

  async deriveCrop(frameRef: string, rect: [number, number, number, number], runAsync: boolean = false) {
    return request<{ ok: boolean; artifact?: Artifact; operation?: OperationRecord; job_id?: string }>(
      "/api/v1/derivations/crop",
      {
        method: "POST",
        body: JSON.stringify({ frame_ref: frameRef, rect, run_async: runAsync }),
      }
    );
  },

  async deriveClip(captureId: string, fromMs: number, toMs: number, runAsync: boolean = false) {
    return request<{ ok: boolean; artifact?: Artifact; operation?: OperationRecord; job_id?: string }>(
      "/api/v1/derivations/clip",
      {
        method: "POST",
        body: JSON.stringify({ capture_id: captureId, from_ms: fromMs, to_ms: toMs, run_async: runAsync }),
      }
    );
  },

  async deriveAudio(captureId: string, fromMs: number, toMs: number) {
    return request<{ ok: boolean; artifact?: Artifact; operation?: OperationRecord }>(
      "/api/v1/derivations/audio",
      {
        method: "POST",
        body: JSON.stringify({ capture_id: captureId, from_ms: fromMs, to_ms: toMs }),
      }
    );
  },

  async deriveCompare(params: {
    before_capture_id: string;
    after_capture_id: string;
    event_name?: string;
    event_occurrence?: number;
    before_occurrence?: number;
    after_occurrence?: number;
    before_ms?: number;
    after_ms?: number;
    at_ms?: number;
    sim_tick?: number;
    generate_clip?: boolean;
    generate_diff?: boolean;
    run_async?: boolean;
  }) {
    return request<{
      ok: boolean;
      artifacts?: Artifact[];
      metadata?: Record<string, any>;
      operation?: OperationRecord;
      job_id?: string;
    }>("/api/v1/derivations/compare", {
      method: "POST",
      body: JSON.stringify(params),
    });
  },

  async getJob(jobId: string, signal?: AbortSignal) {
    return request<{ ok: boolean; job: Record<string, any> }>(`/api/v1/jobs/${encodeURIComponent(jobId)}`, { signal });
  },

  async listOperations(params: { capture_id?: string; limit?: number; offset?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.capture_id) qs.set("capture_id", params.capture_id);
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.offset) qs.set("offset", String(params.offset));
    return request<{ ok: boolean; operations: OperationRecord[] }>(`/api/v1/operations?${qs.toString()}`);
  },

  async listReviews(params: { target_type?: string; target_id?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.target_type) qs.set("target_type", params.target_type);
    if (params.target_id) qs.set("target_id", params.target_id);
    return request<{ ok: boolean; reviews: ReviewRecord[] }>(`/api/v1/reviews?${qs.toString()}`);
  },

  async saveReview(review: {
    review_id?: string;
    target_type: "capture" | "artifact" | "comparison";
    target_id: string;
    reviewer: string;
    decision: "accepted" | "needs_work" | "inconclusive";
    observations?: string;
    hypotheses?: string;
    limitations?: string;
  }) {
    return request<{ ok: boolean; review: ReviewRecord }>("/api/v1/reviews", {
      method: "POST",
      body: JSON.stringify(review),
    });
  },

  async inspect(params: { capture_id?: string; object_name?: string; scope?: string }) {
    const qs = new URLSearchParams();
    if (params.capture_id) qs.set("capture_id", params.capture_id);
    if (params.object_name) qs.set("object_name", params.object_name);
    if (params.scope) qs.set("scope", params.scope);
    return request<{ ok: boolean; data: Record<string, any>; operation: OperationRecord }>(
      `/api/v1/inspect?${qs.toString()}`, { method: "POST" }
    );
  },
};

export interface ReplayAction {
  input: string;
  label: string;
  target: string;
  clip: string;
  rect: [number, number, number, number] | null;
}

interface ReplayView {
  key: string;
  label: string;
  screen: string;
  phase?: string | null;
  capture_id?: string;
  capture_link: string;
  poster: string;
  size: [number, number];
  link: string;
  actions: ReplayAction[];
}

export interface Replay {
  start: string;
  build?: string | null;
  views: Record<string, ReplayView>;
  journeys: { key: string; link: string }[];
}

export async function getReplay(): Promise<Replay> {
  const result = await request<{ data: Replay }>("/api/v1/replay");
  return result.data;
}


export function recaptureView(view: string): Promise<{ job_id: string }> {
  return request("/api/v1/replay/capture", {
    method: "POST",
    body: JSON.stringify({ view }),
  });
}

export async function getSyncState(): Promise<SyncStateResponse> {
  return request<SyncStateResponse>("/api/v1/sync-state");
}

export async function getVisualStatus(params: {
  project?: string | null;
  head?: string | null;
  against?: string | null;
  variant?: string | null;
  branch?: string | null;
} = {}): Promise<VisualStatusResponse> {
  const qs = new URLSearchParams();
  if (params.project) qs.set("project", params.project);
  if (params.head) qs.set("head", params.head);
  if (params.against) qs.set("against", params.against);
  if (params.variant) qs.set("variant", params.variant);
  if (params.branch) qs.set("branch", params.branch);
  const query = qs.toString();
  return request<VisualStatusResponse>(query ? `/api/v1/status?${query}` : "/api/v1/status");
}

export async function approveStatus(payload: {
  subjects?: string[];
  variant?: string;
  all?: boolean;
  head?: string | null;
  branch?: string | null;
  reviewer?: string;
  reason?: string;
  project?: string | null;
}): Promise<{ ok: boolean; approved: Array<Record<string, any>>; skipped: string[]; status: VisualStatusResponse }> {
  return request("/api/v1/status/approve", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function retireStatus(payload: {
  subject: string;
  head?: string | null;
  branch?: string | null;
  reason?: string;
  project?: string | null;
}): Promise<{ ok: boolean; retired: Record<string, any>; status: VisualStatusResponse }> {
  return request("/api/v1/status/retire", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function triggerSnapshot(payload: {
  path?: string;
  web?: boolean;
  url?: string;
  rev?: string;
  branch?: string;
  retire_missing?: boolean;
} = {}): Promise<{ ok: boolean; job_id: string; status: string }> {
  return request("/api/v1/snapshot", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
