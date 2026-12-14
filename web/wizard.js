// New benchmark: describe → categories → test set → review → race.
// Every step that calls a model runs on the user's own OpenRouter key.
import { $, api, bus, color, esc, int, nice, pageHead, state, toast, usd } from "./ui.js";
import { go, loadConfig } from "./app.js";

const DEFAULT_MODELS = {
  drafter: "google/gemini-3.8-flash",
  generator: "google/gemini-3.8-flash",
  judge: "mistralai/mistral-medium-3-5",
};

const EXAMPLES = [
  [
    "SaaS support inbox",
    "Support emails for a project-management SaaS: billing questions, bug reports, feature requests, account access, cancellations. Anything angry, legal or about data loss must go to a human.",
  ],
  [
    "Online shop",
    "Messages to an online sneaker shop: order status, returns and exchanges, sizing questions, discount codes, delivery problems. Damaged items and payment issues go to a human.",
  ],
  [
    "Dental clinic",
    "WhatsApp messages to a dental clinic: book, move or cancel an appointment, prices and insurance, opening hours. Pain, swelling or emergencies must reach a human immediately.",
  ],
  [
    "IT helpdesk",
    "Tickets to a company IT helpdesk: password resets, new hardware requests, software installs, VPN or Wi-Fi problems, security incidents. Phishing and security incidents are critical.",
  ],
];

const SIZES = [60, 120, 300];
const STEPS = ["Describe", "Categories", "Test set", "Review", "Run"];

let catalog = null;
const loadCatalog = () => (catalog ??= api("/api/openrouter/models").catch(() => []));

function stepList(active) {
  const items = STEPS.map(
    (name, i) => `<li class="${i < active ? "done" : i === active ? "active" : ""}">${name}</li>`,
  );
  return `<ol class="steps">${items.join("")}</ol>`;
}

function modelInput(id, value) {
  return `<input type="text" id="${id}" value="${esc(value)}" list="orModels" spellcheck="false" style="min-width: 260px" />`;
}

// Suggestions for the model fields, from the public OpenRouter catalog
async function addModelSuggestions() {
  const list = await loadCatalog();
  if (document.getElementById("orModels")) return;
  const datalist = document.createElement("datalist");
  datalist.id = "orModels";
  datalist.innerHTML = list.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
  document.body.append(datalist);
}

export async function renderWizard(main, params) {
  const slug = params.get("w");
  let cleanup = null;

  // Step 1: describe the use case

  function stepDescribe() {
    const saved = JSON.parse(sessionStorage.getItem("wizard.describe") ?? "{}");
    main.innerHTML = `
      ${stepList(0)}
      ${pageHead(
        "Describe your use case",
        "A model drafts the categories, writes test messages and a second model labels them. You settle the disagreements, then all models run on the result. Uses your OpenRouter key; 120 messages cost a few cents.",
      )}
      <div class="panel">
        <textarea id="desc" rows="4" placeholder="Example: Support emails for our SaaS: billing, bugs, feature requests, cancellations. Anything angry or legal goes to a human.">${esc(saved.desc ?? "")}</textarea>
        <div class="examples">
          <span class="faint" style="font-size: 13px">Examples:</span>
          ${EXAMPLES.map(([title], i) => `<button class="example" data-example="${i}">${esc(title)}</button>`).join("")}
        </div>
        <div class="row" style="align-items: flex-end">
          <label class="field">Language of the messages<input type="text" id="lang" value="${esc(saved.lang ?? "English")}" style="width: 180px" /></label>
          <label class="field">Model for the draft${modelInput("drafter", saved.drafter ?? DEFAULT_MODELS.drafter)}</label>
          <span style="flex: 1"></span>
          <button class="btn primary" id="draft">Draft categories</button>
        </div>
      </div>`;
    addModelSuggestions();

    main.querySelector(".examples").addEventListener("click", (e) => {
      const button = e.target.closest("[data-example]");
      if (button) $("#desc").value = EXAMPLES[button.dataset.example][1];
    });

    $("#draft").addEventListener("click", async () => {
      const body = { description: $("#desc").value, language: $("#lang").value, model: $("#drafter").value.trim() };
      sessionStorage.setItem(
        "wizard.describe",
        JSON.stringify({ desc: body.description, lang: body.language, drafter: body.model }),
      );
      if (!state.cfg.settings.openrouterKey) {
        $("#keyBtn").click();
        return;
      }
      $("#draft").disabled = true;
      $("#draft").textContent = "Drafting…";
      try {
        const { draft, costUsd } = await api("/api/draft", body);
        sessionStorage.setItem("wizard.draft", JSON.stringify(draft));
        toast(`Draft ready (${usd(costUsd, 4)})`);
        stepCategories(draft);
      } catch (e) {
        toast(e.message, true);
        $("#draft").disabled = false;
        $("#draft").textContent = "Draft categories";
      }
    });
  }

  // Step 2: review and edit the drafted categories

  function stepCategories(draft) {
    const generator = draft.generator;
    let categories = draft.categories.map((c) => ({ ...c }));
    let critical = draft.critical?.label ?? null;
    const details = generator.details.map((d) => `${d.name} (${d.count}): ${d.values.join(", ")}`).join("\n");

    main.innerHTML = `
      ${stepList(1)}
      ${pageHead("Review the categories", "This is exactly what every model will see. Clear, non-overlapping descriptions make the benchmark fair.")}
      <div class="panel">
        <div class="row" style="align-items: flex-start">
          <label class="field" style="flex: 1">Name<input type="text" id="dName" value="${esc(draft.name)}" /></label>
          <label class="field" style="flex: 2">Description<input type="text" id="dDesc" value="${esc(draft.description)}" /></label>
        </div>
        <label class="field" style="margin-top: 12px">Instructions for the models<textarea id="dInstr" rows="2">${esc(draft.instructions)}</textarea></label>
      </div>
      <div class="panel">
        <h2>Categories</h2>
        <p class="sub">Mark the critical category: a miss there is the most costly error and is counted separately.</p>
        <div id="cats"></div>
        <button class="btn small" id="addCat" style="margin-top: 10px">Add category</button>
      </div>
      <div class="grid2">
        <div class="panel">
          <h2>Labeling rules</h2>
          <p class="sub">One per line. They decide which label wins when a message contains two requests.</p>
          <textarea id="dRules" rows="6">${esc(draft.labeling_rules.join("\n"))}</textarea>
        </div>
        <div class="panel">
          <h2>Example messages</h2>
          <p class="sub">One per line. Used in the playground.</p>
          <textarea id="dEx" rows="6">${esc(draft.examples.join("\n"))}</textarea>
        </div>
      </div>
      <details class="panel">
        <summary style="cursor: pointer; font-weight: 600">Generator settings</summary>
        <div style="display: grid; gap: 12px; margin-top: 12px">
          <label class="field">Who writes to whom<input type="text" id="gCtx" value="${esc(generator.context)}" /></label>
          <label class="field">Language<input type="text" id="gLang" value="${esc(generator.language)}" /></label>
          <label class="field">Domain details, one group per line: <span class="mono">Name (count): value, value, …</span>
            <textarea id="gDet" rows="4">${esc(details)}</textarea>
          </label>
        </div>
      </details>
      <div class="row spread">
        <button class="btn" id="back">Back</button>
        <button class="btn primary" id="create">Create benchmark</button>
      </div>`;

    function renderCategories() {
      $("#cats").innerHTML = categories
        .map(
          (c, i) => `
          <div class="cat">
            <div>
              <input type="text" data-i="${i}" data-k="label" value="${esc(c.label)}" aria-label="Label" />
              <label class="row muted crit-tag" style="gap: 6px; font-size: 12.5px">
                <input type="radio" name="crit" data-crit="${i}" ${c.label === critical ? "checked" : ""} /> critical
              </label>
            </div>
            <textarea data-i="${i}" data-k="description" aria-label="Description">${esc(c.description)}</textarea>
            <button class="btn small ghost" data-del="${i}" title="Remove category">Remove</button>
          </div>`,
        )
        .join("");
    }
    renderCategories();

    $("#cats").addEventListener("input", (e) => {
      const i = e.target.dataset.i;
      if (i === undefined) return;
      const before = categories[i].label;
      categories[i][e.target.dataset.k] = e.target.value;
      if (e.target.dataset.k === "label" && critical === before) critical = e.target.value;
    });
    $("#cats").addEventListener("change", (e) => {
      if (e.target.dataset.crit !== undefined) critical = categories[e.target.dataset.crit].label;
    });
    $("#cats").addEventListener("click", (e) => {
      const button = e.target.closest("[data-del]");
      if (!button) return;
      categories.splice(Number(button.dataset.del), 1);
      renderCategories();
    });
    $("#addCat").addEventListener("click", () => {
      categories.push({ label: "new_category", description: "" });
      renderCategories();
    });
    $("#back").addEventListener("click", stepDescribe);

    function collect() {
      const lines = (selector) =>
        $(selector)
          .value.split("\n")
          .map((s) => s.trim())
          .filter(Boolean);
      const criticalCategory = categories.find((c) => c.label === critical);
      const parseDetails = (line) => {
        const m = line.match(/^(.+?)\s*\((\d+)\)\s*:\s*(.+)$/);
        if (!m) return null;
        return {
          name: m[1],
          count: Number(m[2]) || 2,
          values: m[3]
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
        };
      };
      return {
        ...draft,
        name: $("#dName").value,
        description: $("#dDesc").value,
        instructions: $("#dInstr").value,
        categories,
        labeling_rules: lines("#dRules"),
        examples: lines("#dEx"),
        critical: criticalCategory
          ? {
              label: criticalCategory.label,
              title: draft.critical?.title ?? `Missed ${nice(criticalCategory.label)}`,
              description: draft.critical?.description ?? "",
            }
          : null,
        generator: {
          ...generator,
          context: $("#gCtx").value,
          language: $("#gLang").value,
          details: lines("#gDet").map(parseDetails).filter(Boolean),
        },
      };
    }

    main.addEventListener("input", () => sessionStorage.setItem("wizard.draft", JSON.stringify(collect())));
    $("#create").addEventListener("click", async () => {
      try {
        const { slug: created } = await api("/api/projects", { draft: collect() });
        sessionStorage.removeItem("wizard.draft");
        sessionStorage.removeItem("wizard.describe");
        localStorage.setItem("project", created);
        go("new", { w: created, p: created });
      } catch (e) {
        toast(e.message, true);
      }
    });
  }

  // Step 3: generate and label the test set

  function stepGenerate(pipelineState) {
    const running = bus.job?.kind === "pipeline" && bus.job.project === slug && bus.job.running;
    let size = 120;

    main.innerHTML = `
      ${stepList(2)}
      ${pageHead(
        "Generate a test set",
        `${esc(state.cfg.name)}. The first model writes messages for every category and for mixed cases; the second labels them without seeing the intended label.`,
      )}
      <div class="panel">
        <div class="row" style="align-items: flex-end">
          <label class="field">Size
            <div class="seg" id="size">${SIZES.map((s) => `<button data-s="${s}" aria-pressed="${s === size}">${s} messages</button>`).join("")}</div>
          </label>
          <label class="field">Writes the messages${modelInput("gen", DEFAULT_MODELS.generator)}</label>
          <label class="field">Labels them${modelInput("judge", DEFAULT_MODELS.judge)}</label>
          <span style="flex: 1"></span>
          <div style="text-align: right">
            <div class="faint" id="estimate" style="margin-bottom: 4px; font-size: 12.5px">&nbsp;</div>
            <button class="btn primary" id="start">Generate</button>
          </div>
        </div>
        <p class="faint" style="margin: 12px 0 0; font-size: 12.5px">
          Use models that are not part of the comparison, ideally from different providers, so no model grades its own work.
        </p>
      </div>
      <div class="panel ${running || pipelineState.raw ? "" : "hidden"}" id="progress">
        <div class="row spread"><b id="pTitle">Writing messages</b><span class="faint num" id="pCost"></span></div>
        <div class="muted" id="pGenLabel" style="margin: 12px 0 6px">Writing</div>
        <div class="progress"><i id="pGen" style="transform: scaleX(0)"></i></div>
        <div class="muted" id="pJudgeLabel" style="margin: 12px 0 6px">Labeling</div>
        <div class="progress"><i id="pJudge" style="transform: scaleX(0)"></i></div>
        <ul class="stream" id="stream"></ul>
        <button class="btn small hidden" id="stop" style="margin-top: 12px">Stop</button>
      </div>`;
    addModelSuggestions();

    // Rough cost estimate from catalog prices: ~10 messages per generator call, ~20 per judge call
    async function updateEstimate() {
      const list = await loadCatalog();
      const generatorModel = list.find((m) => m.id === $("#gen").value.trim());
      const judgeModel = list.find((m) => m.id === $("#judge").value.trim());
      if (!generatorModel || !judgeModel) {
        $("#estimate").innerHTML = "&nbsp;";
        return;
      }
      const generation = (size / 10) * (1500 * generatorModel.prompt + 700 * generatorModel.completion);
      const labeling = (size / 20) * (1800 * judgeModel.prompt + 400 * judgeModel.completion);
      const cost = (generation + labeling) / 1e6;
      $("#estimate").textContent = `about ${usd(cost, cost < 0.01 ? 3 : 2)}`;
    }
    updateEstimate();

    $("#size").addEventListener("click", (e) => {
      const button = e.target.closest("[data-s]");
      if (!button) return;
      size = Number(button.dataset.s);
      main.querySelectorAll("#size button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      updateEstimate();
    });
    $("#gen").addEventListener("change", updateEstimate);
    $("#judge").addEventListener("change", updateEstimate);

    let generateTarget = 0;
    let labelTarget = 0;
    function onEvent(ev) {
      if (ev.type !== "pipeline" && ev.type !== "job-done") return;
      $("#progress").classList.remove("hidden");
      $("#stop").classList.toggle("hidden", ev.type === "job-done");
      if (ev.costUsd !== undefined) $("#pCost").textContent = `${usd(ev.costUsd, 4)} spent`;

      if (ev.type === "pipeline" && ev.step === "generate") {
        if (ev.messages !== undefined) generateTarget = ev.messages;
        if (ev.target) generateTarget = ev.target;
        if (ev.count !== undefined) {
          $("#pGen").style.transform = `scaleX(${generateTarget ? ev.count / generateTarget : 0})`;
          $("#pGenLabel").textContent = `Writing: ${int(ev.count)} of ${int(generateTarget)}`;
        }
        for (const sample of ev.samples ?? []) {
          const li = document.createElement("li");
          li.innerHTML = `<span class="chip neutral">${esc(nice(sample.label))}</span><span>${esc(sample.message)}</span>`;
          $("#stream").prepend(li);
          while ($("#stream").children.length > 10) $("#stream").lastElementChild.remove();
        }
      }

      if (ev.type === "pipeline" && ev.step === "label") {
        $("#pTitle").textContent = "Labeling messages";
        $("#pGen").style.transform = "scaleX(1)";
        if (ev.messages !== undefined) labelTarget = ev.messages;
        if (ev.target) labelTarget = ev.target;
        if (ev.count !== undefined) {
          $("#pJudge").style.transform = `scaleX(${labelTarget ? ev.count / labelTarget : 0})`;
          $("#pJudgeLabel").textContent =
            `Labeling: ${int(ev.count)} of ${int(labelTarget)}, ${Math.round(100 * ev.agreement)} % agreement`;
        }
      }

      if (ev.type === "pipeline" && ev.step === "warning") toast(ev.message, true);

      if (ev.type === "job-done" && ev.project === slug) {
        if (ev.error) {
          toast(ev.error, true);
          return;
        }
        toast(
          ev.stopped
            ? "Stopped. Start again to continue where it left off."
            : `Done. ${ev.review} disagreements to review.`,
        );
        if (!ev.stopped) setTimeout(route, 600);
      }
    }

    cleanup?.();
    cleanup = bus.on(onEvent);
    if (running) {
      $("#start").disabled = true;
      $("#stop").classList.remove("hidden");
      for (const ev of bus.job.log) onEvent(ev);
    }

    $("#stop").addEventListener("click", () => api("/api/jobs/stop", {}));
    $("#start").addEventListener("click", async () => {
      if (!state.cfg.settings.openrouterKey) {
        $("#keyBtn").click();
        return;
      }
      const generatorModel = $("#gen").value.trim();
      const judgeModel = $("#judge").value.trim();
      const inComparison = state.cfg.models.some((m) => m.model === generatorModel || m.model === judgeModel);
      if (
        inComparison &&
        !confirm("The generator or the judge is also one of the compared models, which can favour it. Continue anyway?")
      )
        return;
      try {
        $("#start").disabled = true;
        $("#stream").innerHTML = "";
        await api("/api/pipeline/start", { project: slug, size, generatorModel, judgeModel });
      } catch (e) {
        toast(e.message, true);
        $("#start").disabled = false;
      }
    });
  }

  // Step 4: settle the disagreements between generator and judge

  async function stepReview() {
    const labels = state.cfg.labels;
    const queue = await api(`/api/review?project=${encodeURIComponent(slug)}`);
    const agreement = Math.round(100 - (100 * queue.disputed) / Math.max(1, queue.labeled));
    let index = 0;
    let busy = false;

    main.innerHTML = `
      ${stepList(3)}
      ${pageHead(
        "Review disagreements",
        `The two models disagreed on ${queue.disputed} of ${queue.labeled} messages (${agreement} % agreement). Choose the correct label; each answer is saved immediately.`,
      )}
      <div class="panel" id="card"></div>
      <div class="row spread">
        <span class="faint">Keyboard: 1–${labels.length} label, G generator, J judge, D drop</span>
        <button class="btn small" id="skip">Skip the rest and build the dataset</button>
      </div>`;

    function render() {
      const item = queue.items[index];
      if (!item) {
        build();
        return;
      }
      const labelKeys = labels
        .map(
          (l, k) =>
            `<button class="key ${l === item.judge || l === item.expected ? "suggest" : ""}" data-label="${esc(l)}"><kbd>${k + 1}</kbd>${esc(nice(l))}</button>`,
        )
        .join("");
      $("#card").innerHTML = `
        <div class="row spread">
          <span class="label-sm">${index + 1} of ${queue.items.length} · ${item.kind === "audit" ? "random audit" : "disagreement"}</span>
          <span class="faint mono">${esc(item.id)}</span>
        </div>
        <p class="review-text">${esc(item.message)}</p>
        <div class="row" style="margin-bottom: 14px">
          <span class="muted">Generator:</span><span class="chip neutral">${esc(nice(item.expected))}</span>
          <span class="muted">Judge:</span><span class="chip warn">${esc(nice(item.judge))}</span>
        </div>
        <div class="keys">
          ${labelKeys}
          <button class="key" data-act="keep"><kbd>G</kbd>keep generator label</button>
          ${labels.includes(item.judge) ? `<button class="key" data-act="judge"><kbd>J</kbd>use judge label</button>` : ""}
          <button class="key" data-act="drop"><kbd>D</kbd>drop message</button>
        </div>`;
    }

    async function decide(action, label) {
      const item = queue.items[index];
      if (!item || busy) return;
      busy = true;
      try {
        await api("/api/review", { project: slug, id: item.id, action, ...(label ? { label } : {}) });
        index++;
        render(); // no transition on purpose: this is a keyboard flow
      } catch (e) {
        toast(e.message, true);
      }
      busy = false;
    }

    function act(item, kind, label) {
      if (kind === "keep") return decide("keep");
      if (kind === "judge") return decide("relabel", item.judge);
      if (kind === "drop") return decide("drop");
      if (!label) return;
      if (label === item.expected && !item.ambiguous) return decide("keep");
      return decide("relabel", label);
    }

    $("#card").addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (button) act(queue.items[index], button.dataset.act, button.dataset.label);
    });

    function onKey(e) {
      if (e.target instanceof Element && e.target.matches("input, textarea, select")) return;
      const item = queue.items[index];
      if (!item) return;
      const key = e.key.toLowerCase();
      if (/^[1-9]$/.test(key) && labels[Number(key) - 1]) act(item, null, labels[Number(key) - 1]);
      else if (key === "g") act(item, "keep");
      else if (key === "j" && labels.includes(item.judge)) act(item, "judge");
      else if (key === "d") act(item, "drop");
    }
    document.addEventListener("keydown", onKey);
    cleanup = () => document.removeEventListener("keydown", onKey);

    async function build() {
      document.removeEventListener("keydown", onKey);
      try {
        await api("/api/pipeline/build", { project: slug });
        route();
      } catch (e) {
        toast(e.message, true);
      }
    }
    $("#skip").addEventListener("click", build);
    render();
  }

  // Step 5: dataset is ready, start the first run

  function stepRun(pipelineState) {
    const cfg = state.cfg;
    const stats = pipelineState.stats ?? {};
    const selected = new Set(cfg.models.map((m) => m.name));
    const removed = (stats.exactDuplicates ?? 0) + (stats.nearDuplicates ?? 0);
    const notes = [
      `${stats.judgeAgreement ?? "–"} % agreement between generator and judge`,
      stats.droppedInReview ? `${stats.droppedInReview} dropped in review` : "",
      removed ? `${removed} duplicates removed` : "",
    ].filter(Boolean);

    main.innerHTML = `
      ${stepList(4)}
      ${pageHead("Dataset ready", `${int(pipelineState.dataset)} messages. ${notes.join(", ")}.`)}
      <div class="panel">
        <h2>Messages per category</h2>
        <div class="row" style="margin-top: 10px">
          ${Object.entries(stats.perLabel ?? {})
            .map(([label, n]) => `<span class="chip neutral">${esc(nice(label))}: ${n}</span>`)
            .join("")}
        </div>
      </div>
      <div class="panel">
        <h2>Models</h2>
        <p class="sub">Add more with the Models button at the top.</p>
        <div class="model-toggles" id="toggles"></div>
        <div class="row" style="margin-top: 16px">
          <button class="btn primary" id="run">Start run</button>
          ${pipelineState.results.length ? `<a class="btn" href="#/arena?p=${encodeURIComponent(slug)}">View results</a>` : ""}
        </div>
      </div>`;

    function renderToggles() {
      $("#toggles").innerHTML = cfg.models
        .map(
          (m) => `
          <button class="model-toggle" data-name="${esc(m.name)}" aria-pressed="${selected.has(m.name)}">
            <span class="dot" style="background: ${color(m.name)}"></span>${esc(m.name)}
          </button>`,
        )
        .join("");
    }
    renderToggles();

    $("#toggles").addEventListener("click", (e) => {
      const button = e.target.closest("[data-name]");
      if (!button) return;
      const name = button.dataset.name;
      if (selected.has(name)) selected.delete(name);
      else selected.add(name);
      renderToggles();
    });
    $("#run").addEventListener("click", async () => {
      try {
        await api("/api/race/start", { project: slug, split: "test", models: [...selected], fresh: false });
        go("race", { p: slug, split: "test", mode: "live" });
      } catch (e) {
        toast(e.message, true);
      }
    });
  }

  // Pick the step from what exists on disk, so a reload continues where the user left off

  async function route() {
    cleanup?.();
    cleanup = null;
    if (!slug) {
      const draft = sessionStorage.getItem("wizard.draft");
      if (draft && params.get("fresh") === null) stepCategories(JSON.parse(draft));
      else stepDescribe();
      return;
    }
    await loadConfig(slug);
    const projectParam = encodeURIComponent(slug);
    const pipelineState = await api(`/api/pipeline/state?project=${projectParam}`);
    const running = bus.job?.kind === "pipeline" && bus.job.project === slug && bus.job.running;
    if (running || !pipelineState.labeled || pipelineState.labeled < pipelineState.raw)
      return stepGenerate(pipelineState);
    if (!pipelineState.dataset && pipelineState.reviewLeft) return stepReview();
    if (!pipelineState.dataset) {
      await api("/api/pipeline/build", { project: slug });
      return route();
    }
    return stepRun(await api(`/api/pipeline/state?project=${projectParam}`));
  }

  await route();
  return () => cleanup?.();
}
