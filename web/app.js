// App shell: router, header, project switcher, live event connection
import { $, api, bus, esc, state, toast } from "./ui.js";
import { renderRace } from "./race.js";
import { renderArena } from "./arena.js";
import { renderPlayground } from "./playground.js";
import { renderWizard } from "./wizard.js";
import { openKey, openModels } from "./models.js";

const VIEWS = { race: renderRace, arena: renderArena, playground: renderPlayground, new: renderWizard };
const main = $("#main");
let cleanup = null;

function parseHash() {
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  return { view: VIEWS[path] ? path : "race", params: new URLSearchParams(query ?? "") };
}

export function go(view, params = {}) {
  const q = new URLSearchParams(params).toString();
  location.hash = `#/${view}${q ? `?${q}` : ""}`;
}

export async function loadConfig(project) {
  const p = project ?? localStorage.getItem("project") ?? "";
  try {
    state.cfg = await api(`/api/config?project=${encodeURIComponent(p)}`);
  } catch {
    state.cfg = await api(`/api/config`); // remembered project no longer exists
  }
  state.project = state.cfg.project;
  localStorage.setItem("project", state.project);
  renderHeader();
  return state.cfg;
}

function renderHeader() {
  const { cfg } = state;
  $("#project").innerHTML =
    cfg.projects.map((p) => `<option value="${esc(p.slug)}">${esc(p.name)}</option>`).join("") +
    `<option value="__new">New benchmark…</option>`;
  $("#project").value = state.project;
  $("#modelCount").textContent = `${cfg.models.length} models`;
  $("#keyBtn").classList.toggle("off", !cfg.settings.openrouterKey);
  $("#keyLabel").textContent = cfg.settings.openrouterKey ? "OpenRouter key" : "Add API key";
}

async function route() {
  const { view, params } = parseHash();
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.dataset.view === view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"),
    );
  await loadConfig(params.get("p") ?? undefined);
  try {
    cleanup?.();
  } catch {}
  cleanup = null;
  main.innerHTML = "";
  window.scrollTo(0, 0);
  try {
    cleanup = (await VIEWS[view](main, params)) ?? null;
  } catch (e) {
    main.innerHTML = `<div class="panel empty">Something went wrong: ${esc(e.message)}</div>`;
  }
}

$("#project").addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "__new") return go("new");
  localStorage.setItem("project", v);
  const { view } = parseHash();
  go(view === "new" ? "arena" : view, { p: v });
});
$("#modelsBtn").addEventListener("click", () => openModels(() => route()));
$("#keyBtn").addEventListener("click", () => openKey(() => loadConfig(state.project)));
window.addEventListener("hashchange", route);

// Server-sent events; EventSource reconnects on its own
const es = new EventSource("/api/stream");
es.onmessage = (m) => bus.emit(JSON.parse(m.data));
bus.on((ev) => {
  if (ev.type === "job-done" && ev.error) toast(ev.error, true);
});

route().catch((e) => toast(e.message, true));
