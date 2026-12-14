// Shared helpers for every view
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const nice = (l) => String(l ?? "").replaceAll("_", " ");
export const f = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? "–" : Number(x).toFixed(d));
export const int = (n) => Math.round(n).toLocaleString("en-US");
export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const usd = (x, d = 2) => (x >= 1000 ? `$${Math.round(x).toLocaleString("en-US")}` : `$${x.toFixed(d)}`);
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const darkMode = matchMedia("(prefers-color-scheme: dark)");

export async function api(path, body) {
  const res = await fetch(
    path,
    body === undefined
      ? {}
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || res.statusText);
  return json;
}

// Model color: the slot comes from the server (position in models.json), so a model keeps its color everywhere
export const state = { cfg: null, project: null };
export function slot(name) {
  return state.cfg?.models.find((m) => m.name === name)?.color ?? 0;
}
export const color = (name) => `var(--s${slot(name)})`;
export const colorHex = (name) => css(`--s${slot(name)}`);
export const modelTag = (name, extra = "") =>
  `<span class="model"><span class="dot" style="background:${color(name)}"></span>${esc(name)}${extra}</span>`;

// Page title with an optional subtitle and right-hand content
export function pageHead(title, sub = "", aside = "") {
  return `
    <div class="page-head">
      <div>
        <h1>${title}</h1>
        ${sub ? `<p class="sub">${sub}</p>` : ""}
      </div>
      ${aside}
    </div>`;
}

let toastTimer;
export function toast(msg, error = false) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = `toast${error ? " error" : ""}`;
  el.textContent = msg;
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), error ? 6000 : 2600);
}

export function modal(html, onMount) {
  const root = document.getElementById("overlay");
  root.innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const close = () => {
    root.innerHTML = "";
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", onKey);
  root.querySelector(".modal-backdrop").addEventListener("mousedown", (e) => {
    if (e.target.classList.contains("modal-backdrop")) close();
  });
  onMount?.(root.querySelector(".modal"), close);
  return close;
}

// ✓ exact label, ≈ an acceptable label of an ambiguous message, ✕ wrong
export function verdictChip(predicted, expected, acceptable, text = "") {
  if (predicted === expected) return `<span class="chip ok">✓ ${text || "Correct"}</span>`;
  if (acceptable?.includes(predicted))
    return `<span class="chip neutral" title="Not the expected label, but acceptable for this ambiguous message">≈ ${text || "Acceptable"}</span>`;
  return `<span class="chip crit">✕ ${text || "Wrong"}</span>`;
}

// Largest share a model can automate while staying at or above the target accuracy (same rule as src/metrics.ts)
export function coverageAt(m, t) {
  const ok = m.thresholds.filter((p) => p.accuracy !== null && p.accuracy >= t);
  return ok.length ? ok.reduce((a, b) => (b.coverage > a.coverage ? b : a)) : null;
}

export const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.5 * s.length) - 1)];
};

export function fmtDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

// Live events from the server (race + dataset pipeline), one connection for the whole app
export const bus = {
  job: null, // snapshot of the running or last job
  listeners: new Set(),
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  },
  emit(ev) {
    if (ev.type === "snapshot") this.job = ev.job;
    else if (ev.type === "job-start")
      this.job = {
        id: ev.jobId,
        kind: ev.kind,
        project: ev.project,
        split: ev.split,
        running: true,
        startedAt: ev.startedAt,
        lanes: {},
        log: [],
      };
    else if (ev.type === "job-done" && this.job)
      Object.assign(this.job, { running: false, endedAt: Date.now(), costUsd: ev.costUsd });
    else if (ev.type === "race-start" && this.job) this.job.lanes[ev.model] = { ...ev.lane };
    else if (ev.type === "race-result" && this.job?.lanes[ev.model]) {
      const l = this.job.lanes[ev.model];
      l.done = ev.done;
      if (ev.r.correct) l.correct++;
      if (ev.r.lenient) l.lenient++;
      if (ev.r.missed) l.missedCritical++;
      l.costUsd += ev.r.costUsd ?? 0;
      if (!ev.r.error && ev.r.latencyMs !== null) l.latencies.push(ev.r.latencyMs);
    } else if (ev.type === "race-finish" && this.job?.lanes[ev.model])
      Object.assign(this.job.lanes[ev.model], { finished: true, finishedAt: ev.lane?.finishedAt ?? Date.now() });
    else if (ev.type === "race-error" && this.job) {
      this.job.lanes[ev.model] = {
        ...(this.job.lanes[ev.model] ?? {
          model: ev.model,
          done: 0,
          total: 0,
          correct: 0,
          lenient: 0,
          missedCritical: 0,
          costUsd: 0,
          latencies: [],
        }),
        error: ev.error,
        finished: true,
      };
    } else if (ev.type === "pipeline" && this.job) this.job.log.push(ev);
    for (const fn of this.listeners) fn(ev);
  },
};
