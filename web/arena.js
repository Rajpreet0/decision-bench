// Results view: summary, savings, leaderboard, charts, confusion matrix and message explorer
import {
  $,
  api,
  color,
  colorHex,
  coverageAt,
  css,
  darkMode,
  esc,
  f,
  int,
  modelTag,
  nice,
  pageHead,
  state,
  toast,
  usd,
  verdictChip,
} from "./ui.js";

const TARGETS = [95, 98, 99, 99.5];
const PAGE_SIZE = 25;

export async function renderArena(main, params) {
  const { cfg } = state;
  const splits = cfg.resultSplits;
  const project = encodeURIComponent(cfg.project);

  if (!splits.length) {
    main.innerHTML = `
      ${pageHead("Results", esc(cfg.name))}
      <div class="panel empty">
        No results yet. Start a <a href="#/race?mode=live">live run</a>, or run
        <code>npm run bench -- --project ${esc(cfg.project)} --model all --split ${esc(cfg.splits[0] ?? "test")}</code>.
      </div>`;
    return;
  }

  const S = {
    split: params.get("split") ?? (splits.includes("large") ? "large" : splits[0]),
    target: 99,
    results: [],
    charts: {},
    volume: Number(localStorage.getItem("savings.volume") ?? 10000),
    humanCost: Number(localStorage.getItem("savings.humanCost") ?? 1.5),
    explorer: { model: null, rows: [], filter: "confident", cell: null, limit: PAGE_SIZE, cache: new Map(), shown: [] },
  };
  const targetOptions = TARGETS.map(
    (t) => `<option value="${t}"${t === 99 ? " selected" : ""}>≥ ${t} % accuracy</option>`,
  ).join("");

  main.innerHTML = `
    ${pageHead("Results", `${esc(cfg.name)} · <span id="splitInfo"></span>`)}
    <div class="toolbar">
      <span class="label-sm">Split</span>
      <select id="split">${splits.map((s) => `<option>${esc(s)}</option>`).join("")}</select>
      <span class="grow"></span>
      <span class="label-sm">Automate at</span>
      <select id="target">${targetOptions}</select>
    </div>
    <div id="banner"></div>
    <div class="panel summary" id="summaryPanel"></div>
    <div class="tiles" id="tiles"></div>

    <div class="panel">
      <h2>Savings</h2>
      <p class="sub">
        A model answers on its own only when it is confident enough to stay above the accuracy target;
        everything else goes to a person. Model cost is counted for every message.
      </p>
      <div class="savings-inputs">
        <label class="field">Messages per month<input type="number" id="volume" min="0" step="1000" /></label>
        <label class="field">Cost of one human answer ($)<input type="number" id="humanCost" min="0" step="0.1" /></label>
        <label class="field">Accuracy target<select id="target2">${targetOptions}</select></label>
      </div>
      <div id="savings"></div>
    </div>

    <div class="panel">
      <div class="row spread">
        <div><h2>Leaderboard</h2><p class="sub" id="lbSub"></p></div>
        <a class="btn small" id="share">Download SVG</a>
      </div>
      <div class="scroll"><table id="summary"></table></div>
    </div>

    <div class="grid2">
      <div class="panel">
        <h2>Accuracy</h2>
        <p class="sub">Dot = strict accuracy, line = 95 % confidence interval. Overlapping lines: the difference may be chance.</p>
        <div id="cAcc"></div>
      </div>
      <div class="panel">
        <h2>Speed vs. accuracy</h2>
        <p class="sub">Median latency per message against strict accuracy.</p>
        <div class="chart-box"><canvas id="cSpeed"></canvas></div>
      </div>
      <div class="panel">
        <h2>Accuracy vs. automation</h2>
        <p class="sub" id="covSub"></p>
        <div class="chart-box"><canvas id="cCov"></canvas></div>
      </div>
      <div class="panel">
        <h2>Calibration</h2>
        <p class="sub">Stated confidence against actual accuracy. On the diagonal the confidence is honest. Dot size = number of messages.</p>
        <div class="chart-box"><canvas id="cCal"></canvas></div>
      </div>
    </div>

    <div class="panel">
      <div class="row spread" style="margin-bottom: 12px">
        <div>
          <h2>Confusion matrix</h2>
          <p class="sub" style="margin: 0">Rows = expected, columns = predicted. Click a cell to see those messages.</p>
        </div>
        <select id="cmModel" aria-label="Model"></select>
      </div>
      <div class="scroll"><table class="cm" id="cm"></table></div>
    </div>

    <div class="panel" id="explorer">
      <div class="row spread" style="margin-bottom: 12px">
        <div><h2>Messages</h2><p class="sub" style="margin: 0" id="exSub"></p></div>
        <input type="search" id="exSearch" placeholder="Search messages" aria-label="Search messages" />
      </div>
      <div class="filters" id="exFilters"></div>
      <div id="exList"></div>
    </div>`;

  $("#split").value = S.split;
  $("#volume").value = S.volume;
  $("#humanCost").value = S.humanCost;

  const comparable = (r) => r.status.state === "ok" || r.status.state === "unknown";
  const best = (arr, key, dir = 1) => arr.reduce((a, b) => (dir * (key(b) - key(a)) > 0 ? b : a));

  async function load() {
    main.classList.add("loading");
    S.results = await api(`/api/results?project=${project}&split=${encodeURIComponent(S.split)}`);
    S.explorer.cache.clear();
    S.explorer.cell = null;

    const n = Math.max(0, ...S.results.map((m) => m.status.total || m.n));
    $("#splitInfo").textContent = `${int(n)} messages · ${S.results.length} models`;
    updateShareLink();

    const previous = $("#cmModel").value;
    $("#cmModel").innerHTML = S.results.map((m) => `<option>${esc(m.model)}</option>`).join("");
    if (S.results.some((m) => m.model === previous)) $("#cmModel").value = previous;

    renderAll();
    await loadExplorer();
    main.classList.remove("loading");
  }

  function renderAll() {
    renderBanner();
    renderSummaryText();
    renderTiles();
    renderSavings();
    renderLeaderboard();
    renderAccuracy();
    renderCharts();
    renderConfusion();
  }

  function updateShareLink() {
    $("#share").href =
      `/api/leaderboard.svg?project=${project}&split=${encodeURIComponent(S.split)}&target=${S.target}`;
    $("#share").download = `${cfg.project}-${S.split}-leaderboard.svg`;
  }

  // Summary

  function renderBanner() {
    const bad = S.results.filter((m) => !comparable(m));
    if (!bad.length) {
      $("#banner").innerHTML = "";
      return;
    }
    const items = bad.map((m) => {
      const action = m.status.state === "stale" ? "Re-run" : "Finish it";
      const fix = m.rerun ? ` ${action} with <code>${esc(m.rerun)}</code>` : "";
      return `<li>${modelTag(m.model)}: ${esc(m.status.reason)}.${fix}</li>`;
    });
    $("#banner").innerHTML = `
      <div class="banner">
        <p>${bad.length === 1 ? "One run is" : `${bad.length} runs are`} not comparable with the rest</p>
        <ul>${items.join("")}</ul>
      </div>`;
  }

  function renderSummaryText() {
    const candidates = S.results.filter(comparable);
    if (!candidates.length) {
      $("#summaryPanel").innerHTML = `<p>No comparable runs for this split.</p>`;
      return;
    }
    const [first, second] = candidates;
    const n = first.status.total || first.n;
    const auto = coverageAt(first, S.target);
    const tie = second && first.ciLow <= second.ciHigh;

    let text = `<b>${esc(first.model)}</b> has the highest strict accuracy: <b>${f(first.strict)} %</b> on ${int(n)} messages (95 % CI ${f(first.ciLow)}–${f(first.ciHigh)}).`;
    if (second) {
      text += tie
        ? ` The gap to ${esc(second.model)} (${f(second.strict)} %) is within the margin of error.`
        : ` ${esc(second.model)} follows with ${f(second.strict)} %.`;
    }
    if (auto) text += ` At ≥ ${S.target} % accuracy it can handle ${f(auto.coverage)} % of messages without a person.`;
    text += ` Median latency ${int(first.p50)} ms, ${usd(first.usdPer1000, 3)} per 1,000 messages.`;

    $("#summaryPanel").innerHTML = `
      <h2>Summary</h2>
      <p>${text}</p>
      <div class="row">
        <a class="btn" href="#/race?split=${encodeURIComponent(S.split)}&autoplay">Watch the replay</a>
        <a class="btn" href="#/playground">Open playground</a>
      </div>`;
  }

  function renderTiles() {
    const candidates = S.results.filter(comparable);
    if (!candidates.length) {
      $("#tiles").innerHTML = "";
      return;
    }
    const tile = (title, value, model, note) => `
      <div class="tile">
        <div class="label-sm">${title}</div>
        <div class="v">${value}</div>
        ${modelTag(model)}
        ${note ? `<div class="x">${note}</div>` : ""}
      </div>`;

    const accurate = best(candidates, (m) => m.strict);
    const fastest = best(candidates, (m) => m.p50, -1);
    const cheapest = best(candidates, (m) => m.usdPer1000, -1);
    const tiles = [
      tile(
        "Most accurate",
        `${f(accurate.strict)} %`,
        accurate.model,
        `95 % CI ${f(accurate.ciLow)}–${f(accurate.ciHigh)}`,
      ),
      tile("Fastest", `${int(fastest.p50)} ms`, fastest.model, `median, p95 ${int(fastest.p95)} ms`),
      tile(
        "Cheapest",
        cheapest.usdPer1000 ? usd(cheapest.usdPer1000, 3) : "$0",
        cheapest.model,
        cheapest.usdPer1000 ? "per 1,000 messages" : "local model, no API cost",
      ),
    ];

    const withAuto = candidates.map((m) => ({ m, auto: coverageAt(m, S.target) })).filter((x) => x.auto);
    if (withAuto.length) {
      const top = best(withAuto, (x) => x.auto.coverage);
      tiles.push(
        tile(
          `Automated at ≥ ${S.target} %`,
          `${f(top.auto.coverage)} %`,
          top.m.model,
          `threshold ${top.auto.t.toFixed(2)}`,
        ),
      );
    }
    if (cfg.critical) {
      const safest = best(candidates, (m) => m.missedCritical, -1);
      tiles.push(
        tile(
          `Fewest ${esc(cfg.critical.title.toLowerCase())}`,
          `${safest.missedCritical} / ${safest.criticalTotal}`,
          safest.model,
        ),
      );
    }
    $("#tiles").innerHTML = tiles.join("");
  }

  // Savings

  function automatedShare(m) {
    const auto = coverageAt(m, S.target);
    if (auto)
      return { share: auto.coverage / 100, note: `automates ${f(auto.coverage)} % (threshold ${auto.t.toFixed(2)})` };
    if (m.thresholds.length) return { share: 0, note: `never reaches ${S.target} % accuracy` };
    if (m.strict >= S.target)
      return { share: 1, note: `no confidence score, but ${f(m.strict)} % overall is above the target` };
    return {
      share: 0,
      note: `no confidence score, so it cannot tell which answers are safe to automate at ≥ ${S.target} %`,
    };
  }

  function renderSavings() {
    const volume = Math.max(0, S.volume);
    const humanCost = Math.max(0, S.humanCost);
    const rows = S.results
      .filter(comparable)
      .map((m) => {
        const { share, note } = automatedShare(m);
        const modelCost = (volume * m.usdPer1000) / 1000;
        return { m, note, modelCost, net: volume * share * humanCost - modelCost };
      })
      .sort((a, b) => b.net - a.net);
    const max = Math.max(1, ...rows.map((r) => r.net));

    $("#savings").innerHTML = rows
      .map(
        (r) => `
        <div class="sav-row" style="--c: ${color(r.m.model)}">
          ${modelTag(r.m.model)}
          <div class="bar"><i style="transform: scaleX(${Math.max(0, r.net) / max})"></i></div>
          <div class="money">${r.net > 0 ? usd(r.net, 0) : "$0"} <span class="faint" style="font-size: 12px; font-weight: 400">/ month</span></div>
          <div class="note">${esc(r.note)} · model cost ${usd(r.modelCost, r.modelCost < 10 ? 2 : 0)} / month</div>
        </div>`,
      )
      .join("");
  }

  // Leaderboard

  function statusChip(status) {
    const title = esc(status.reason ?? "Criteria, prompt and dataset match the current setup");
    if (status.state === "ok") return `<span class="chip ok" title="${title}">current</span>`;
    if (status.state === "stale") return `<span class="chip warn" title="${title}">stale</span>`;
    if (status.state === "incomplete")
      return `<span class="chip warn" title="${title}">${int(status.done)}/${int(status.total)}</span>`;
    return `<span class="chip neutral" title="${title}">unknown</span>`;
  }

  function renderLeaderboard() {
    const t = S.target;
    $("#lbSub").textContent =
      `Strict = exact label. Auto @ ${t} % = the largest share handled without a person while staying at least ${t} % correct.`;
    const critHead = cfg.critical ? `<th title="${esc(cfg.critical.description)}">${esc(cfg.critical.title)}</th>` : "";
    const head = `
      <tr>
        <th>Model</th><th>Run</th><th>Strict</th><th>95 % CI</th><th>Lenient</th>${critHead}<th>Auto @ ${t} %</th>
        <th>p50 ms</th><th>p95 ms</th><th>$ / 1,000</th>
        <th title="Expected calibration error, lower is better">ECE</th>
        <th title="How well confidence separates right from wrong, higher is better">AUROC</th>
      </tr>`;
    const rows = S.results.map((m) => {
      const auto = coverageAt(m, t);
      const autoCell = auto
        ? `${f(auto.coverage)} % <span class="faint">t = ${auto.t.toFixed(2)}</span>`
        : `<span class="faint">${m.thresholds.length ? "never" : "no confidence"}</span>`;
      return `
        <tr class="${comparable(m) ? "" : "dim"}">
          <td>${modelTag(m.model)}</td>
          <td>${statusChip(m.status)}</td>
          <td><b>${f(m.strict)} %</b></td>
          <td>${f(m.ciLow)}–${f(m.ciHigh)}</td>
          <td>${f(m.lenient)} %</td>
          ${cfg.critical ? `<td>${m.missedCritical} / ${m.criticalTotal}</td>` : ""}
          <td>${autoCell}</td>
          <td>${int(m.p50)}</td>
          <td>${int(m.p95)}</td>
          <td>${f(m.usdPer1000, 4)}</td>
          <td>${f(m.ece, 3)}</td>
          <td>${f(m.auroc, 3)}</td>
        </tr>`;
    });
    $("#summary").innerHTML = head + rows.join("");
  }

  // Charts

  // Dot and whisker plot, drawn as SVG so it follows the theme colors
  function renderAccuracy() {
    const results = S.results;
    const width = 560;
    const rowH = 40;
    const top = 6;
    const left = 140;
    const right = 70;
    const lo = Math.max(0, Math.min(90, Math.floor(Math.min(...results.map((m) => m.ciLow)) / 5) * 5));
    const step = 100 - lo > 30 ? 10 : 5;
    const height = top + results.length * rowH + 30;
    const x = (v) => left + ((v - lo) / (100 - lo)) * (width - left - right);

    let svg = `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Strict accuracy with 95 % confidence intervals">`;
    for (let t = lo; t <= 100; t += step) {
      svg += `<line x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${height - 26}" style="stroke: var(--grid)" />`;
      svg += `<text x="${x(t)}" y="${height - 8}" text-anchor="middle" font-size="11" style="fill: var(--ink-3)">${t} %</text>`;
    }
    results.forEach((m, i) => {
      const cy = top + i * rowH + rowH / 2;
      const c = color(m.model);
      const hollow = !comparable(m);
      svg += `<g><title>${esc(m.model)}: ${f(m.strict)} % (95 % CI ${f(m.ciLow)}–${f(m.ciHigh)}), n = ${m.n}${hollow ? ", not comparable" : ""}</title>`;
      svg += `<rect x="0" y="${cy - rowH / 2}" width="${width}" height="${rowH}" fill="transparent" />`;
      svg += `<text x="0" y="${cy + 4}" font-size="13" style="fill: var(--ink)">${esc(m.model)}</text>`;
      svg += `<line x1="${x(m.ciLow)}" x2="${x(m.ciHigh)}" y1="${cy}" y2="${cy}" stroke-width="2" style="stroke: ${c}" />`;
      for (const v of [m.ciLow, m.ciHigh]) {
        svg += `<line x1="${x(v)}" x2="${x(v)}" y1="${cy - 5}" y2="${cy + 5}" stroke-width="2" style="stroke: ${c}" />`;
      }
      svg += `<circle cx="${x(m.strict)}" cy="${cy}" r="8" style="fill: var(--surface)" />`;
      svg += hollow
        ? `<circle cx="${x(m.strict)}" cy="${cy}" r="5" stroke-width="2" style="fill: var(--surface); stroke: ${c}" />`
        : `<circle cx="${x(m.strict)}" cy="${cy}" r="6" style="fill: ${c}" />`;
      svg += `<text x="${width}" y="${cy + 5}" text-anchor="end" font-size="13" font-weight="600" style="fill: var(--ink)">${f(m.strict)} %</text></g>`;
    });
    $("#cAcc").innerHTML = svg + "</svg>";
  }

  // Writes each dataset's name next to its point, so identity does not rely on color alone
  const directLabels = {
    id: "directLabels",
    afterDatasetsDraw(chart, _args, options) {
      if (!options?.enabled) return;
      const { ctx, chartArea } = chart;
      ctx.save();
      ctx.font = "12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      ctx.fillStyle = css("--ink");
      ctx.textBaseline = "middle";
      chart.data.datasets.forEach((ds, i) => {
        const meta = chart.getDatasetMeta(i);
        const point = meta.data[0];
        if (!ds.directLabel || meta.hidden || !point) return;
        const width = ctx.measureText(ds.directLabel).width;
        const flip = point.x + 12 + width > chartArea.right;
        ctx.textAlign = flip ? "right" : "left";
        ctx.fillText(ds.directLabel, flip ? point.x - 12 : point.x + 12, point.y + (ds.labelBelow ? 16 : 0));
      });
      ctx.restore();
    },
  };

  function chart(id, config) {
    S.charts[id]?.destroy();
    Chart.defaults.color = css("--ink-2");
    Chart.defaults.borderColor = css("--grid");
    Chart.defaults.font.family = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    config.options = { responsive: true, maintainAspectRatio: false, animation: false, ...config.options };
    S.charts[id] = new Chart(document.getElementById(id), { ...config, plugins: [directLabels] });
  }

  function renderCharts() {
    const results = S.results;
    const t = S.target;
    const surface = css("--surface");
    const legend = {
      position: "bottom",
      labels: {
        usePointStyle: true,
        pointStyle: "circle",
        boxWidth: 8,
        boxHeight: 8,
        padding: 14,
        filter: (item, data) => !data.datasets[item.datasetIndex].hideInLegend,
      },
    };
    const axis = (title, extra = {}) => ({
      title: { display: true, text: title },
      grid: { drawTicks: false, color: css("--grid") },
      border: { color: css("--axis") },
      ...extra,
    });

    chart("cSpeed", {
      type: "scatter",
      data: {
        datasets: results.map((m) => ({
          label: m.model,
          directLabel: m.model,
          data: [{ x: m.p50, y: m.strict }],
          backgroundColor: colorHex(m.model),
          borderColor: surface,
          borderWidth: 2,
          pointRadius: 7,
          pointHitRadius: 14,
        })),
      },
      options: {
        scales: {
          x: axis("Median latency (ms)", { min: 0, suggestedMax: Math.max(...results.map((m) => m.p50)) * 1.3 }),
          y: axis("Strict accuracy (%)", {
            suggestedMin: Math.floor(Math.min(...results.map((m) => m.strict)) - 2),
            suggestedMax: 100,
          }),
        },
        plugins: {
          legend: { display: false },
          directLabels: { enabled: true },
          tooltip: {
            callbacks: { label: (c) => `${c.dataset.label}: ${c.raw.y.toFixed(1)} % at ${Math.round(c.raw.x)} ms` },
          },
        },
      },
    });

    const withProbabilities = results.filter((m) => m.thresholds.length);
    $("#covSub").textContent = withProbabilities.length
      ? `Each line follows one model as the confidence threshold rises: fewer messages are handled automatically, but those are right more often. Dots mark the most a model can automate at ≥ ${t} %.`
      : "None of the models on this split return probabilities.";
    const accuracies = withProbabilities.flatMap((m) =>
      m.thresholds.filter((p) => p.accuracy !== null).map((p) => p.accuracy),
    );
    const yMin = Math.max(0, Math.floor(Math.min(t, ...accuracies) / 5) * 5);

    const curves = withProbabilities.map((m) => ({
      label: m.model,
      borderColor: colorHex(m.model),
      backgroundColor: colorHex(m.model),
      borderWidth: 2,
      pointRadius: 0,
      pointHitRadius: 8,
      data: m.thresholds
        .filter((p) => p.accuracy !== null && p.count > 0)
        .map((p) => ({ x: p.coverage, y: p.accuracy, t: p.t })),
    }));
    const markers = withProbabilities
      .map((m, i) => {
        const auto = coverageAt(m, t);
        if (!auto) return null;
        return {
          label: m.model,
          hideInLegend: true,
          directLabel: `${f(auto.coverage, 0)} %`,
          labelBelow: i % 2 === 1,
          showLine: false,
          data: [{ x: auto.coverage, y: auto.accuracy, t: auto.t }],
          backgroundColor: colorHex(m.model),
          borderColor: surface,
          borderWidth: 2,
          pointRadius: 6,
        };
      })
      .filter(Boolean);
    const targetLine = {
      label: "target",
      hideInLegend: true,
      data: [
        { x: 0, y: t },
        { x: 100, y: t },
      ],
      borderColor: css("--ink-3"),
      borderWidth: 1,
      pointRadius: 0,
      pointHitRadius: 0,
    };

    chart("cCov", {
      type: "line",
      data: { datasets: [...curves, ...markers, targetLine] },
      options: {
        parsing: false,
        interaction: { mode: "nearest", intersect: false },
        scales: {
          x: axis("Handled automatically (%)", { type: "linear", min: 0, max: 100 }),
          y: axis("Accuracy on those (%)", { min: yMin, max: 100 }),
        },
        plugins: {
          legend,
          directLabels: { enabled: true },
          tooltip: {
            filter: (c) => c.raw.t !== undefined,
            callbacks: {
              label: (c) =>
                `${c.dataset.label}: threshold ${c.raw.t.toFixed(2)} → ${c.raw.x.toFixed(1)} % automated, ${c.raw.y.toFixed(1)} % correct`,
            },
          },
        },
      },
    });

    chart("cCal", {
      type: "scatter",
      data: {
        datasets: [
          {
            label: "diagonal",
            hideInLegend: true,
            data: [
              { x: 0, y: 0 },
              { x: 100, y: 100 },
            ],
            showLine: true,
            borderColor: css("--axis"),
            borderWidth: 1,
            pointRadius: 0,
            pointHitRadius: 0,
          },
          ...withProbabilities.map((m) => ({
            label: m.model,
            showLine: true,
            borderColor: colorHex(m.model),
            backgroundColor: colorHex(m.model),
            borderWidth: 2,
            data: m.calibration.map((b) => ({ x: b.avgConf * 100, y: b.accuracy * 100, n: b.count })),
            pointRadius: (c) => Math.max(3, Math.min(10, 2 + Math.sqrt(c.raw?.n ?? 1) / 2)),
            pointBorderColor: surface,
            pointBorderWidth: 2,
            pointHitRadius: 10,
          })),
        ],
      },
      options: {
        scales: {
          x: axis("Stated confidence (%)", { min: 0, max: 100 }),
          y: axis("Actual accuracy (%)", { min: 0, max: 100 }),
        },
        plugins: {
          legend,
          tooltip: {
            filter: (c) => c.raw.n !== undefined,
            callbacks: {
              label: (c) =>
                `${c.dataset.label}: says ${c.raw.x.toFixed(0)} %, right ${c.raw.y.toFixed(0)} % (${c.raw.n} messages)`,
            },
          },
        },
      },
    });
  }

  // Confusion matrix

  function renderConfusion() {
    const m = S.results.find((x) => x.model === $("#cmModel").value);
    if (!m) return;
    const showInvalid = m.confusion.some((row) => row[row.length - 1] > 0);
    const columns = showInvalid ? [...cfg.labels, "invalid"] : cfg.labels;

    const head = `<tr><th></th>${columns.map((l) => `<th>${esc(nice(l))}</th>`).join("")}</tr>`;
    const rows = m.confusion.map((row, i) => {
      const expected = cfg.labels[i];
      const total = row.reduce((a, b) => a + b, 0) || 1;
      const cells = columns.map((predicted, j) => {
        const value = row[j];
        const diagonal = i === j;
        const strength = Math.round(Math.min(70, 10 + (value / total) * 300));
        const background = !value
          ? "transparent"
          : diagonal
            ? "var(--surface-2)"
            : `color-mix(in srgb, var(--crit) ${strength}%, transparent)`;
        const selected = S.explorer.cell?.[0] === expected && S.explorer.cell?.[1] === predicted;
        return `
          <td class="cell ${diagonal ? "diag" : ""} ${selected ? "sel" : ""}" tabindex="0" role="button"
            data-e="${esc(expected)}" data-p="${esc(predicted)}" style="background: ${background}"
            title="${value} of ${total} “${esc(nice(expected))}” predicted as “${esc(nice(predicted))}”">${value || `<span class="faint">·</span>`}</td>`;
      });
      return `<tr><td>${esc(nice(expected))}</td>${cells.join("")}</tr>`;
    });
    $("#cm").innerHTML = head + rows.join("");
  }

  function selectCell(td) {
    Object.assign(S.explorer, { cell: [td.dataset.e, td.dataset.p], filter: "cell", limit: PAGE_SIZE });
    renderConfusion();
    renderExplorer();
    $("#explorer").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Message explorer

  async function loadExplorer() {
    const ex = S.explorer;
    ex.model = $("#cmModel").value;
    if (!ex.model) return;
    const key = `${S.split}/${ex.model}`;
    if (!ex.cache.has(key)) {
      const url = `/api/messages?project=${project}&split=${encodeURIComponent(S.split)}&model=${encodeURIComponent(ex.model)}`;
      ex.cache.set(key, await api(url));
    }
    ex.rows = ex.cache.get(key);
    if (!ex.rows.some((r) => r.confidence !== null) && ex.filter === "confident") ex.filter = "wrong";
    renderExplorer();
  }

  function filterRows() {
    const ex = S.explorer;
    const crit = cfg.critical?.label;
    const query = $("#exSearch").value.trim().toLowerCase();
    const confidence = (r) => r.confidence ?? 0;
    let rows = ex.rows.filter((r) => !query || (r.message ?? "").toLowerCase().includes(query));

    switch (ex.filter) {
      case "confident":
        return rows.filter((r) => !r.acceptableHit).sort((a, b) => confidence(b) - confidence(a));
      case "wrong":
        return rows.filter((r) => !r.correct);
      case "critical":
        return rows.filter((r) => r.expected === crit && r.predicted !== crit);
      case "unsure":
        return rows.filter((r) => r.correct).sort((a, b) => confidence(a) - confidence(b));
      case "cell": {
        if (!ex.cell) return rows;
        const [expected, predicted] = ex.cell;
        return rows.filter(
          (r) =>
            r.expected === expected &&
            (predicted === "invalid" ? !cfg.labels.includes(r.predicted) : r.predicted === predicted),
        );
      }
      default:
        return rows;
    }
  }

  const FILTER_TEXT = {
    confident: "Wrong answers (not even an acceptable label), most confident first. A threshold cannot catch these.",
    wrong: "Every answer that is not the expected label, including acceptable ones (≈) for ambiguous messages.",
    unsure: "Correct answers with the lowest confidence first. A threshold sends these to a person unnecessarily.",
    cell: "Messages from the selected cell of the confusion matrix.",
  };

  function renderExplorer() {
    const ex = S.explorer;
    const hasConfidence = ex.rows.some((r) => r.confidence !== null);
    const filters = [
      hasConfidence && ["confident", "Confidently wrong"],
      ["wrong", "All misses"],
      cfg.critical && ["critical", cfg.critical.title],
      hasConfidence && ["unsure", "Correct but unsure"],
      ex.cell && ["cell", `${nice(ex.cell[0])} → ${nice(ex.cell[1])}`],
    ].filter(Boolean);
    $("#exFilters").innerHTML = filters
      .map(
        ([key, label]) =>
          `<button class="filter" data-f="${key}" aria-pressed="${ex.filter === key}">${esc(label)}</button>`,
      )
      .join("");

    const rows = filterRows();
    const description = ex.filter === "critical" ? (cfg.critical?.description ?? "") : (FILTER_TEXT[ex.filter] ?? "");
    $("#exSub").innerHTML = `${modelTag(ex.model)} · ${int(rows.length)} messages. ${esc(description)}`;

    ex.shown = rows.slice(0, ex.limit);
    if (!ex.shown.length) {
      $("#exList").innerHTML =
        `<div class="empty">No messages.${ex.filter === "critical" ? " Every critical message was routed correctly." : ""}</div>`;
      return;
    }

    const items = ex.shown.map((r, i) => {
      const text =
        r.message === null ? `<span class="faint">(message text not found: ${esc(r.id)})</span>` : esc(r.message);
      const verdict = r.error
        ? `<span class="chip crit">error</span>`
        : verdictChip(r.predicted, r.expected, r.acceptable, esc(nice(r.predicted ?? "none")));
      const alternatives = r.acceptable
        .filter((a) => a !== r.expected)
        .map(nice)
        .join(", ");
      const confidence = hasConfidence
        ? `<div class="conf num">${r.confidence === null ? "–" : `${Math.round(r.confidence * 100)} %`}<small>confidence</small></div>`
        : "";
      return `
        <div class="msg-row ${hasConfidence ? "" : "noconf"}">
          <p class="text">${text}</p>
          ${confidence}
          <div class="meta">
            <span>expected <b>${esc(nice(r.expected))}</b></span>
            ${verdict}
            ${r.ambiguous ? `<span class="chip neutral">ambiguous, also ok: ${esc(alternatives)}</span>` : ""}
            <span class="faint">${esc(r.id)}</span>
            ${r.message ? `<button class="link" data-try="${i}">Open in playground</button>` : ""}
          </div>
        </div>`;
    });
    const remaining = rows.length - ex.limit;
    const more =
      remaining > 0
        ? `<div class="empty"><button class="link" id="exMore">Show ${Math.min(PAGE_SIZE, remaining)} more of ${int(remaining)}</button></div>`
        : "";
    $("#exList").innerHTML = items.join("") + more;
  }

  // Events

  function setTarget(value) {
    S.target = Number(value);
    $("#target").value = value;
    $("#target2").value = value;
    updateShareLink();
    renderSummaryText();
    renderTiles();
    renderSavings();
    renderLeaderboard();
    renderCharts();
  }

  $("#split").addEventListener("change", (e) => {
    S.split = e.target.value;
    load();
  });
  $("#target").addEventListener("change", (e) => setTarget(e.target.value));
  $("#target2").addEventListener("change", (e) => setTarget(e.target.value));

  $("#volume").addEventListener("input", (e) => {
    S.volume = Number(e.target.value) || 0;
    localStorage.setItem("savings.volume", S.volume);
    renderSavings();
  });
  $("#humanCost").addEventListener("input", (e) => {
    S.humanCost = Number(e.target.value) || 0;
    localStorage.setItem("savings.humanCost", S.humanCost);
    renderSavings();
  });

  $("#cm").addEventListener("click", (e) => {
    const td = e.target.closest("td.cell");
    if (td) selectCell(td);
  });
  $("#cm").addEventListener("keydown", (e) => {
    const td = e.target.closest("td.cell");
    if (td && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      selectCell(td);
    }
  });
  $("#cmModel").addEventListener("change", async () => {
    S.explorer.cell = null;
    if (S.explorer.filter === "cell") S.explorer.filter = "confident";
    renderConfusion();
    await loadExplorer();
  });

  $("#exFilters").addEventListener("click", (e) => {
    const button = e.target.closest("[data-f]");
    if (!button) return;
    S.explorer.filter = button.dataset.f;
    S.explorer.limit = PAGE_SIZE;
    if (S.explorer.filter !== "cell") {
      S.explorer.cell = null;
      renderConfusion();
    }
    renderExplorer();
  });
  $("#exSearch").addEventListener("input", () => {
    S.explorer.limit = PAGE_SIZE;
    renderExplorer();
  });
  $("#exList").addEventListener("click", (e) => {
    if (e.target.id === "exMore") {
      S.explorer.limit += PAGE_SIZE;
      renderExplorer();
      return;
    }
    const button = e.target.closest("[data-try]");
    if (!button) return;
    const row = S.explorer.shown[Number(button.dataset.try)];
    sessionStorage.setItem(
      "playground.try",
      JSON.stringify({ message: row.message, expected: row.expected, acceptable: row.acceptable }),
    );
    location.hash = "#/playground";
  });

  // Charts read the theme colors when they are drawn, so redraw them when the system theme changes
  const onThemeChange = () => renderCharts();
  darkMode.addEventListener("change", onThemeChange);

  await load().catch((e) => toast(e.message, true));

  return () => {
    darkMode.removeEventListener("change", onThemeChange);
    Object.values(S.charts).forEach((c) => c.destroy());
  };
}
