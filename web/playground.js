// Playground: classify one message with every model and compare the answers
import { $, api, color, esc, modelTag, nice, pageHead, state, toast, verdictChip } from "./ui.js";

export async function renderPlayground(main) {
  const { cfg } = state;
  let answers = {};
  let expected = null; // { expected, acceptable } when the message comes from the dataset

  const modelOptions = cfg.models
    .map((m) => `<option value="${esc(m.name)}">${esc(m.name)}${m.local ? " (local)" : ""}</option>`)
    .join("");

  main.innerHTML = `
    ${pageHead("Playground", `Classify a message with every model and compare the answers. ${esc(cfg.name)}.`)}
    <div class="panel">
      <textarea id="msg" rows="3" placeholder="Type a message (Ctrl/⌘ + Enter to classify)" aria-label="Message"></textarea>
      <div class="examples" id="examples">
        ${cfg.examples.map((e, i) => `<button class="example" data-i="${i}" title="${esc(e)}">${esc(e)}</button>`).join("")}
      </div>
      <div class="row">
        <select id="model" aria-label="Model"><option value="__all">All models</option>${modelOptions}</select>
        <div class="thr">
          <label for="thr" class="muted">Confidence threshold</label>
          <input id="thr" type="range" min="0" max="1" step="0.01" value="0.6" />
          <b id="thrVal" class="num">0.60</b>
        </div>
        <span style="flex: 1"></span>
        <button class="btn primary" id="run">Classify</button>
      </div>
      <div class="muted hidden" id="expected" style="margin-top: 12px; font-size: 13px"></div>
    </div>
    <div class="cards" id="cards"></div>`;

  function setExpected(row) {
    expected = row ? { expected: row.expected, acceptable: row.acceptable ?? [row.expected] } : null;
    $("#expected").classList.toggle("hidden", !row);
    if (!row) {
      $("#expected").innerHTML = "";
      return;
    }
    const also = expected.acceptable.filter((a) => a !== row.expected).map(nice);
    $("#expected").innerHTML =
      `From the dataset. Expected label: <b>${esc(nice(row.expected))}</b>` +
      (also.length ? ` (also acceptable: ${esc(also.join(", "))})` : "");
  }

  const cardFor = (name) => main.querySelector(`[data-card="${CSS.escape(name)}"]`);

  async function classifyAll() {
    const message = $("#msg").value.trim();
    if (!message) {
      $("#msg").focus();
      return;
    }
    const selected = $("#model").value;
    const names = selected === "__all" ? cfg.models.map((m) => m.name) : [selected];
    answers = {};
    $("#cards").innerHTML = names
      .map(
        (n) => `
        <div class="card" data-card="${esc(n)}" style="--c: ${color(n)}">
          <div class="card-head">${modelTag(n)}</div>
          <div class="thinking">Waiting for answer…</div>
        </div>`,
      )
      .join("");

    $("#run").disabled = true;
    await Promise.all(
      names.map(async (name) => {
        try {
          answers[name] = await api("/api/classify", { project: cfg.project, model: name, message });
          renderCard(name, answers[name]);
        } catch (e) {
          const card = cardFor(name);
          if (card)
            card.innerHTML = `<div class="card-head">${modelTag(name)}</div><p class="chip crit" style="margin-top: 12px; white-space: normal">${esc(e.message)}</p>`;
        }
      }),
    );
    $("#run").disabled = false;
  }

  function renderCard(name, r) {
    const card = cardFor(name);
    if (!card) return;
    const threshold = Number($("#thr").value);
    const head = `<div class="card-head">${modelTag(name)}<span class="num">${Math.round(r.latencyMs)} ms · $${(r.costUsd ?? 0).toFixed(6)}</span></div>`;
    const verdict = expected ? verdictChip(r.predicted, expected.expected, expected.acceptable) : "";

    if (!r.probabilities) {
      card.innerHTML = `
        ${head}
        <div class="decision"><span class="label">${esc(nice(r.predicted))}</span><span class="pct faint">–</span></div>
        <div class="chips">${verdict}<span class="chip neutral">no confidence score</span></div>
        <p class="muted" style="margin: 0">This model only returns a label, so there is no way to tell when it is unsure.</p>`;
      return;
    }

    const entries = Object.entries(r.probabilities).sort((a, b) => b[1] - a[1]);
    const top = entries[0][1];
    const routing =
      top >= threshold
        ? `<span class="chip ok">handled automatically</span>`
        : `<span class="chip warn">below threshold, goes to a person</span>`;
    const bars = entries
      .map(
        ([label, p], i) => `
        <div class="pbar">
          <span>${esc(nice(label))}</span>
          <div class="track">
            <div class="fill" style="transform: scaleX(${p});${i === 0 ? " background: var(--c)" : ""}"></div>
            <div class="marker" style="left: ${threshold * 100}%"></div>
          </div>
          <span class="num" style="text-align: right">${Math.round(p * 100)} %</span>
        </div>`,
      )
      .join("");

    card.innerHTML = `
      ${head}
      <div class="decision"><span class="label">${esc(nice(r.predicted))}</span><span class="pct num">${Math.round(top * 100)} %</span></div>
      <div class="chips">${verdict}${routing}</div>
      ${bars}`;
  }

  $("#thr").addEventListener("input", () => {
    $("#thrVal").textContent = Number($("#thr").value).toFixed(2);
    for (const [name, r] of Object.entries(answers)) renderCard(name, r);
  });
  $("#run").addEventListener("click", classifyAll);
  $("#msg").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) classifyAll();
  });
  $("#msg").addEventListener("input", () => setExpected(null));
  $("#examples").addEventListener("click", (e) => {
    const button = e.target.closest(".example");
    if (!button) return;
    $("#msg").value = cfg.examples[button.dataset.i];
    setExpected(null);
    classifyAll();
  });

  // Opened from the message explorer on the results page
  const handoff = sessionStorage.getItem("playground.try");
  if (handoff) {
    sessionStorage.removeItem("playground.try");
    const row = JSON.parse(handoff);
    $("#msg").value = row.message;
    setExpected(row);
    classifyAll().catch((e) => toast(e.message, true));
  }
}
