// Race view: every model works through the same messages.
// Replay plays back saved results with their real latencies (free). Live runs the models now with your key.
import {
  $,
  api,
  bus,
  color,
  esc,
  f,
  fmtDuration,
  int,
  median,
  modelTag,
  nice,
  pageHead,
  reducedMotion,
  state,
  toast,
  usd,
} from "./ui.js";

const DURATIONS = [15, 30, 60]; // replay length in seconds

function emptyLane(model, sub = "") {
  return {
    model,
    sub,
    total: 0,
    done: 0,
    correct: 0,
    lenient: 0,
    missed: 0,
    cost: 0,
    lat: [],
    finished: false,
    finishMs: 0,
    error: null,
  };
}

export async function renderRace(main, params) {
  const { cfg } = state;
  const splits = cfg.resultSplits.length ? cfg.resultSplits : cfg.splits;
  const liveJob = bus.job?.kind === "race" && bus.job.project === cfg.project && bus.job.running;
  const durationParam = Number(params.get("duration"));

  const ui = {
    mode: liveJob || params.get("mode") === "live" ? "live" : "replay",
    split: liveJob ? bus.job.split : (params.get("split") ?? (splits.includes("large") ? "large" : splits[0])),
    duration: DURATIONS.includes(durationParam) ? durationParam : 30,
    selected: new Set(cfg.models.map((m) => m.name)),
    fresh: false,
  };
  const critTitle = cfg.critical?.title?.toLowerCase() ?? null;
  let raf = 0;
  let stopReplay = null;
  let replay = null;
  let lanes = [];
  const laneEls = new Map();

  const clock = `
    <div class="clock">
      <div class="label-sm" id="clockLabel">Real time</div>
      <b class="num" id="clock">0:00</b>
      <div class="faint" id="speed">&nbsp;</div>
    </div>`;

  main.innerHTML = `
    ${pageHead("Race", `<span id="rInfo"></span>`, clock)}
    <div class="toolbar">
      <div class="seg" id="mode">
        <button data-m="replay">Replay results</button>
        <button data-m="live">Run live</button>
      </div>
      <select id="split" aria-label="Dataset split">${splits.map((s) => `<option>${esc(s)}</option>`).join("")}</select>
      <select id="duration" aria-label="Replay length">
        ${DURATIONS.map((d) => `<option value="${d}">${d} s replay</option>`).join("")}
      </select>
      <div class="model-toggles" id="toggles"></div>
      <label class="row muted" id="freshWrap" style="gap: 6px"><input type="checkbox" id="fresh" /> Start over</label>
      <span class="grow"></span>
      <span class="faint" id="hint"></span>
      <button class="btn primary" id="go"></button>
    </div>
    <div class="lanes" id="lanes"></div>
    <div class="race-bottom">
      <div class="panel">
        <h2>Wrong answers</h2>
        <p class="sub">Latest mistakes while the race runs.${critTitle ? ` Red: ${esc(critTitle)}.` : ""}</p>
        <ul class="feed" id="feed"></ul>
      </div>
      <div class="panel">
        <h2>Summary</h2>
        <p class="sub" id="podiumSub">Shown once the first model has finished.</p>
        <div class="podium" id="podium"></div>
      </div>
    </div>`;

  if (!splits.length) {
    $("#lanes").innerHTML =
      `<div class="empty">No dataset yet. Create one under <a href="#/new">New benchmark</a>.</div>`;
    return;
  }
  $("#split").value = ui.split;
  $("#duration").value = String(ui.duration);

  // Lanes

  function mountLanes(list) {
    lanes = list;
    $("#lanes").innerHTML =
      lanes
        .map(
          (l) => `
        <div class="lane" data-model="${esc(l.model)}" style="--c: ${color(l.model)}">
          <div class="pos">–</div>
          <div class="who">${modelTag(l.model)}<small>${esc(l.sub)}</small></div>
          <div class="bar-col">
            <div class="bar-track"><div class="bar-fill"></div></div>
            <div class="stats"></div>
            <div class="err hidden"></div>
          </div>
          <div class="acc"><div class="v">–</div><div class="l">accuracy</div></div>
        </div>`,
        )
        .join("") || `<div class="empty">No results for this split yet. Switch to “Run live”.</div>`;

    laneEls.clear();
    for (const el of main.querySelectorAll(".lane")) {
      laneEls.set(el.dataset.model, {
        fill: el.querySelector(".bar-fill"),
        stats: el.querySelector(".stats"),
        acc: el.querySelector(".acc .v"),
        label: el.querySelector(".acc .l"),
        pos: el.querySelector(".pos"),
        err: el.querySelector(".err"),
        sub: el.querySelector(".who small"),
      });
    }
    $("#feed").innerHTML = "";
    $("#podium").innerHTML = "";
    $("#podiumSub").textContent = "Shown once the first model has finished.";
  }

  let lastText = 0;
  function paint(clockMs, speedLabel, force = false) {
    const now = performance.now();
    const updateText = force || now - lastText > 100;
    // Rank: finished lanes by finish time, then the rest by progress
    const order = [...lanes].sort((a, b) => {
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.done - a.done;
    });

    for (const l of lanes) {
      const e = laneEls.get(l.model);
      if (!e) continue;
      const progress = l.total ? Math.min(1, l.done / l.total) : 0;
      e.fill.style.transform = `scaleX(${progress})`;
      if (!updateText) continue;

      const p50 = median(l.lat);
      e.pos.textContent = l.done ? String(order.indexOf(l) + 1) : "–";
      e.acc.textContent = l.done ? `${f((100 * l.correct) / l.done)} %` : "–";
      e.acc.style.opacity = l.done < 25 ? 0.5 : 1; // too few answers to mean much yet
      e.label.textContent = l.finished && !l.error ? `finished ${fmtDuration(l.finishMs)}` : "accuracy";
      e.sub.textContent = l.sub;
      e.stats.innerHTML = [
        `${int(l.done)} / ${int(l.total)}`,
        `p50 ${p50 === null ? "–" : int(p50)} ms`,
        usd(l.cost, l.cost < 1 ? 4 : 2),
        critTitle ? `${l.missed} ${esc(critTitle)}` : "",
      ]
        .filter(Boolean)
        .map((s) => `<span>${s}</span>`)
        .join("");
      if (l.error) {
        e.err.textContent = l.error;
        e.err.classList.remove("hidden");
      }
    }

    if (updateText) {
      lastText = now;
      $("#clock").textContent = fmtDuration(clockMs);
      $("#speed").textContent = speedLabel;
    }
  }

  // Feed of wrong answers (throttled so it stays readable)

  let lastFeed = 0;
  function addToFeed(model, message, predicted, expected, missed) {
    const now = performance.now();
    if (!missed && now - lastFeed < 300) return;
    lastFeed = now;
    const li = document.createElement("li");
    li.innerHTML = `
      ${modelTag(model)}
      <span class="msg">${esc(message)}</span>
      <span class="res">
        <span class="chip ${missed ? "crit" : "neutral"}">${esc(nice(predicted ?? "error"))}</span>
        <span class="faint">expected ${esc(nice(expected))}</span>
      </span>`;
    const list = $("#feed");
    list.prepend(li);
    while (list.children.length > 7) list.lastElementChild.remove();
  }

  // Summary cards

  function showSummary(complete) {
    const done = lanes.filter((l) => l.finished && !l.error && l.done >= l.total && l.status !== "stale");
    if (!done.length) return;
    const best = (arr, key, dir = 1) => arr.reduce((a, b) => (dir * (key(b) - key(a)) > 0 ? b : a));
    const card = (title, value, lane, note = "") => `
      <div class="card">
        <div class="label-sm">${title}</div>
        <div class="v">${value}</div>
        ${modelTag(lane.model)}
        ${note ? `<div class="faint" style="font-size: 12.5px">${note}</div>` : ""}
      </div>`;

    const fastest = best(done, (l) => l.finishMs, -1);
    const accurate = best(done, (l) => l.correct / l.done);
    const cheapest = best(done, (l) => l.cost / l.done, -1);
    const cards = [
      card(
        "Finished first",
        fmtDuration(fastest.finishMs),
        fastest,
        ui.mode === "replay" ? "real time for all messages" : "elapsed time",
      ),
      card(
        "Most accurate",
        `${f((100 * accurate.correct) / accurate.done)} %`,
        accurate,
        `${int(accurate.correct)} of ${int(accurate.done)} correct`,
      ),
      card(
        "Cheapest",
        cheapest.cost ? usd((cheapest.cost / cheapest.done) * 1000, 3) : "$0",
        cheapest,
        cheapest.cost ? "per 1,000 messages" : "local model, no API cost",
      ),
    ];
    if (critTitle) {
      const safest = best(done, (l) => l.missed, -1);
      cards.push(card(`Fewest ${esc(critTitle)}`, String(safest.missed), safest, `of ${int(safest.total)} messages`));
    }
    $("#podium").innerHTML = cards.join("");
    $("#podiumSub").textContent = complete ? "Final results." : "Among the models that have finished so far.";
  }

  // Replay

  async function setupReplay() {
    cancelAnimationFrame(raf);
    stopReplay?.();
    const project = encodeURIComponent(cfg.project);
    const data = await api(`/api/replay?project=${project}&split=${encodeURIComponent(ui.split)}`);
    const crit = data.critical === null ? -1 : data.labels.indexOf(data.critical);
    const prepared = data.lanes.map((ln) => {
      let sum = 0;
      const cum = ln.rows.map((r) => (sum += r[1])); // cumulative latency per answer
      return { ln, cum, realTotal: sum };
    });

    mountLanes(
      prepared.map(({ ln }) => ({
        ...emptyLane(ln.model, ln.status === "ok" ? `${int(ln.rows.length)} saved answers` : `${ln.status} run`),
        total: data.total,
        status: ln.status,
      })),
    );
    $("#rInfo").textContent = `${cfg.name} · ${int(data.total)} messages · split ${ui.split} · replay`;

    const maxReal = Math.max(1, ...prepared.map((p) => p.realTotal));
    const speed = maxReal / (ui.duration * 1000);
    paint(0, `${f(speed, 0)}× speed`, true);
    return { data, prepared, crit, maxReal, speed };
  }

  function playReplay(r) {
    cancelAnimationFrame(raf);
    for (const l of lanes)
      Object.assign(l, { done: 0, correct: 0, lenient: 0, missed: 0, cost: 0, lat: [], finished: false, finishMs: 0 });
    $("#feed").innerHTML = "";
    $("#podium").innerHTML = "";

    const pointers = r.prepared.map(() => 0);
    const t0 = performance.now();
    let stopped = false;
    stopReplay = () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };

    const frame = () => {
      if (stopped) return;
      const t = reducedMotion() ? r.maxReal : (performance.now() - t0) * r.speed;
      r.prepared.forEach((p, i) => {
        const lane = lanes[i];
        while (pointers[i] < p.ln.rows.length && p.cum[pointers[i]] <= t) {
          const [msgIndex, latency, strict, lenient, microUsd, predIndex] = p.ln.rows[pointers[i]];
          const expected = r.data.expected[msgIndex];
          const missed = r.crit >= 0 && expected === r.crit && predIndex !== r.crit;
          lane.done++;
          lane.correct += strict;
          lane.lenient += lenient;
          lane.cost += microUsd / 1e6;
          lane.lat.push(latency);
          if (missed) lane.missed++;
          if (!lenient) {
            addToFeed(
              lane.model,
              r.data.messages[msgIndex],
              r.data.labels[predIndex] ?? null,
              r.data.labels[expected],
              missed,
            );
          }
          pointers[i]++;
        }
        if (!lane.finished && pointers[i] >= p.ln.rows.length) {
          lane.finished = true;
          lane.finishMs = p.realTotal;
          showSummary(false);
        }
      });

      const over = lanes.every((l) => l.finished);
      paint(Math.min(t, r.maxReal), `${f(r.speed, 0)}× speed`, over);
      if (over) {
        showSummary(true);
        updateButton();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    updateButton(true);
  }

  // Live

  function lanesFromJob() {
    const job = bus.job;
    return Object.values(job.lanes).map((l) => {
      const local = cfg.models.find((m) => m.name === l.model)?.local;
      return {
        model: l.model,
        sub: l.done || l.finished ? (local ? "local model" : "via OpenRouter") : "warming up…",
        total: l.total,
        done: l.done,
        correct: l.correct,
        lenient: l.lenient,
        missed: l.missedCritical,
        cost: l.costUsd,
        lat: l.latencies ?? [],
        finished: !!l.finished,
        finishMs: l.finishedAt ? l.finishedAt - job.startedAt : 0,
        error: l.error ?? null,
      };
    });
  }

  function attachLive() {
    cancelAnimationFrame(raf);
    stopReplay?.();
    const job = bus.job;
    $("#rInfo").textContent = `${cfg.name} · split ${job.split} · live`;
    $("#clockLabel").textContent = "Elapsed";

    // Show every selected model right away; the server fills a lane once that model has warmed up
    const known = lanesFromJob();
    const names = [...ui.selected];
    mountLanes([
      ...names.map((n) => known.find((l) => l.model === n) ?? emptyLane(n, "warming up…")),
      ...known.filter((l) => !names.includes(l.model)),
    ]);

    const frame = () => {
      const current = lanesFromJob();
      for (const l of lanes) {
        const update = current.find((x) => x.model === l.model);
        if (update) Object.assign(l, update);
      }
      const end = job.running ? Date.now() : (job.endedAt ?? Date.now());
      const spent = lanes.reduce((a, l) => a + l.cost, 0);
      paint(end - job.startedAt, `${usd(spent, 4)} spent`, !job.running);
      if (lanes.some((l) => l.finished)) showSummary(!job.running);
      if (job.running) raf = requestAnimationFrame(frame);
      else updateButton();
    };
    raf = requestAnimationFrame(frame);
    updateButton();
  }

  const unsubscribe = bus.on((ev) => {
    if (ev.type === "race-result" && !ev.r.lenient) {
      addToFeed(ev.model, ev.message, ev.r.predicted, ev.r.expected, ev.r.missed);
    }
    if (ev.type === "job-start" && ev.kind === "race" && ev.project === cfg.project) {
      ui.mode = "live";
      syncControls();
      attachLive();
    }
  });

  // Controls

  function updateButton(replaying = false) {
    const button = $("#go");
    const liveRunning = bus.job?.kind === "race" && bus.job.running;
    if (ui.mode === "replay") {
      button.textContent = replaying ? "Restart" : "Start replay";
      button.disabled = !lanes.length;
    } else if (liveRunning) {
      button.textContent = "Stop";
      button.disabled = false;
    } else {
      const needsKey = cfg.models.some((m) => ui.selected.has(m.name) && !m.local) && !cfg.settings.openrouterKey;
      button.textContent = "Start live run";
      button.disabled = !ui.selected.size || needsKey;
    }
  }

  function syncControls() {
    const live = ui.mode === "live";
    main
      .querySelectorAll("#mode button")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === ui.mode)));
    $("#duration").classList.toggle("hidden", live);
    $("#toggles").classList.toggle("hidden", !live);
    $("#freshWrap").classList.toggle("hidden", !live || cfg.frozen);
    $("#clockLabel").textContent = live ? "Elapsed" : "Real time";
    if (!live) $("#hint").textContent = "Plays back saved results with their real latencies.";
    else if (cfg.settings.openrouterKey) $("#hint").textContent = "Uses your API key. Models run in parallel.";
    else $("#hint").innerHTML = `<a href="#" id="needKey">Add your OpenRouter key</a> to run live.`;
    $("#toggles").innerHTML = cfg.models
      .map(
        (m) => `
        <button class="model-toggle" data-name="${esc(m.name)}" aria-pressed="${ui.selected.has(m.name)}">
          <span class="dot" style="background: ${color(m.name)}"></span>${esc(m.name)}
        </button>`,
      )
      .join("");
    updateButton();
  }

  async function refresh() {
    syncControls();
    if (ui.mode === "replay") {
      replay = await setupReplay().catch((e) => {
        toast(e.message, true);
        return null;
      });
    } else if (bus.job?.kind === "race" && bus.job.project === cfg.project) {
      attachLive();
    } else {
      cancelAnimationFrame(raf);
      stopReplay?.();
      $("#rInfo").textContent = `${cfg.name} · split ${ui.split} · live`;
      const selected = cfg.models.filter((m) => ui.selected.has(m.name));
      mountLanes(selected.map((m) => emptyLane(m.name, m.local ? "local model" : "via OpenRouter")));
      $("#clock").textContent = "0:00";
      $("#speed").innerHTML = "&nbsp;";
    }
    updateButton();
  }

  $("#mode").addEventListener("click", (e) => {
    const button = e.target.closest("button[data-m]");
    if (!button || button.dataset.m === ui.mode) return;
    if (bus.job?.running && bus.job.kind === "race") return toast("A live run is in progress. Stop it first.");
    ui.mode = button.dataset.m;
    refresh();
  });

  $("#split").addEventListener("change", (e) => {
    ui.split = e.target.value;
    refresh();
  });

  $("#duration").addEventListener("change", async (e) => {
    ui.duration = Number(e.target.value);
    replay = await setupReplay();
  });

  $("#fresh").addEventListener("change", (e) => {
    ui.fresh = e.target.checked;
  });

  $("#toggles").addEventListener("click", (e) => {
    const button = e.target.closest("[data-name]");
    if (!button) return;
    const name = button.dataset.name;
    if (ui.selected.has(name)) ui.selected.delete(name);
    else ui.selected.add(name);
    refresh();
  });

  main.addEventListener("click", (e) => {
    if (e.target.id !== "needKey") return;
    e.preventDefault();
    $("#keyBtn").click();
  });

  $("#go").addEventListener("click", async () => {
    if (ui.mode === "replay") {
      replay ??= await setupReplay();
      playReplay(replay);
      return;
    }
    if (bus.job?.kind === "race" && bus.job.running) {
      await api("/api/jobs/stop", {});
      toast("Stopping after the current messages…");
      return;
    }
    try {
      await api("/api/race/start", {
        project: cfg.project,
        split: ui.split,
        models: [...ui.selected],
        fresh: ui.fresh,
      });
    } catch (e) {
      toast(e.message, true);
    }
  });

  await refresh();
  if (ui.mode === "replay" && params.get("autoplay") !== null && replay) playReplay(replay);

  return () => {
    cancelAnimationFrame(raf);
    stopReplay?.();
    unsubscribe();
  };
}
