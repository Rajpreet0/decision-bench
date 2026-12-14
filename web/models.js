// Models and API key dialogs
import { $, api, color, esc, modal, state, toast } from "./ui.js";

export function openKey(onSaved) {
  const has = state.cfg?.settings.openrouterKey;
  modal(
    `
    <h2>Your OpenRouter key</h2>
    <p class="muted" style="margin:0 0 16px">${has ? "A key is set. Paste a new one to replace it." : "Needed to run cloud models and to generate datasets. Local Ollama models work without it."}
      It is saved to <code>.env</code> on this computer only and sent nowhere except to OpenRouter. Get one at <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a>.</p>
    <form id="keyForm" class="row">
      <input type="password" id="keyInput" placeholder="sk-or-v1-…" autocomplete="off" style="flex:1;min-width:260px" required>
      <button class="btn primary" type="submit">Save key</button>
    </form>`,
    (el, close) => {
      el.querySelector("#keyInput").focus();
      el.querySelector("#keyForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await api("/api/settings/key", { key: el.querySelector("#keyInput").value });
          toast("Key saved to .env");
          close();
          onSaved?.();
        } catch (err) {
          toast(err.message, true);
        }
      });
    },
  );
}

export function openModels(onChange) {
  let catalog = null;
  modal(
    `
    <h2>Models</h2>
    <p class="muted" style="margin:0">These models are compared in runs and in the playground. Stored in <code>models.json</code>.</p>
    <div class="model-list" id="mList"></div>
    <h2 style="font-size:15px">Add an OpenRouter model</h2>
    <p class="muted" style="margin:0 0 10px;font-size:13px">Chat models answer with a label only. Decision models (SystemOne API) also return a probability per category.</p>
    <div class="row"><input type="search" id="mSearch" placeholder="Search, for example claude, gpt, gemini, llama" style="flex:1">
      <label class="row muted" style="gap:6px;font-size:13px"><input type="checkbox" id="mSystemone"> decision model</label></div>
    <div class="search-results" id="mResults"><div class="faint" style="padding:10px">Loading the OpenRouter catalog…</div></div>`,
    (el) => {
      const list = () => {
        el.querySelector("#mList").innerHTML = state.cfg.models
          .map(
            (m) => `
        <div class="model-item"><span class="model"><span class="dot" style="background:${color(m.name)}"></span>${esc(m.name)} <span class="faint mono">${esc(m.model)}</span></span>
          <span class="chip neutral">${m.local ? "local" : m.adapter === "systemone" ? "decision" : "chat"}</span>
          <button class="btn small ghost" data-remove="${esc(m.name)}" title="Remove from the comparison (results stay on disk)">Remove</button></div>`,
          )
          .join("");
      };
      const results = () => {
        const q = el.querySelector("#mSearch").value.trim().toLowerCase();
        const taken = new Set(state.cfg.models.map((m) => m.model));
        const hits = (catalog ?? [])
          .filter((m) => !taken.has(m.id) && (!q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)))
          .slice(0, 40);
        el.querySelector("#mResults").innerHTML =
          catalog === null
            ? `<div class="faint" style="padding:10px">Loading…</div>`
            : hits.length
              ? hits
                  .map(
                    (
                      m,
                    ) => `<button data-add="${esc(m.id)}"><span><b>${esc(m.name)}</b> <span class="faint mono">${esc(m.id)}</span></span>
            <span class="faint num">${m.prompt ? `$${m.prompt.toFixed(2)} / $${m.completion.toFixed(2)} per 1M` : "free"}</span></button>`,
                  )
                  .join("")
              : `<div class="faint" style="padding:10px">No match. You can also type a full id like <code>provider/model</code> and press Enter.</div>`;
      };
      const refresh = async () => {
        state.cfg.models = await api("/api/models");
        list();
        results();
        onChange?.();
      };
      const add = async (id) => {
        try {
          await api("/api/models", {
            model: id,
            adapter: el.querySelector("#mSystemone").checked ? "systemone" : "chat",
          });
          toast(`Added ${id}`);
          await refresh();
        } catch (e) {
          toast(e.message, true);
        }
      };
      list();
      api("/api/openrouter/models")
        .then((m) => {
          catalog = m;
          results();
        })
        .catch(() => {
          catalog = [];
          results();
        });
      el.querySelector("#mSearch").addEventListener("input", results);
      el.querySelector("#mSearch").addEventListener("keydown", (e) => {
        if (e.key === "Enter" && /\//.test(e.target.value)) add(e.target.value.trim());
      });
      el.querySelector("#mResults").addEventListener("click", (e) => {
        const b = e.target.closest("[data-add]");
        if (b) add(b.dataset.add);
      });
      el.querySelector("#mList").addEventListener("click", async (e) => {
        const b = e.target.closest("[data-remove]");
        if (!b) return;
        try {
          await api("/api/models/remove", { name: b.dataset.remove });
          await refresh();
        } catch (err) {
          toast(err.message, true);
        }
      });
    },
  );
}
