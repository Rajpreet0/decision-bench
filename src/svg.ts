// Leaderboard image for the README: accuracy with 95 % CI as dot + whisker, plus latency, cost and automation.
// Self-contained SVG that follows the reader's light / dark setting.
import { loadModels } from "./config.js";
import { coverageAt } from "./metrics.js";
import type { RunResult } from "./runs.js";

// Categorical palette (validated for color-vision deficiencies), same order and values as web/index.html.
// Color follows the model's position in models.json, never its rank.
const LIGHT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const DARK = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];

export const colorSlot = (model: string, fallback: number) => {
  const i = loadModels().findIndex((m) => m.name === model);
  return (i >= 0 ? i : fallback) % LIGHT.length;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const f1 = (x: number) => x.toFixed(1);

export function leaderboardSvg(
  results: RunResult[],
  opts: { title: string; subtitle: string; footer: string; target: number },
) {
  const W = 880;
  const top = 112;
  const rowH = 44;
  const x0 = 220;
  const x1 = 536;
  const lo = Math.max(0, Math.min(90, Math.floor(Math.min(...results.map((r) => r.ciLow)) / 5) * 5));
  const step = 100 - lo > 30 ? 10 : 5;
  const x = (v: number) => x0 + ((v - lo) / (100 - lo)) * (x1 - x0);
  const bottom = top + results.length * rowH;
  const H = bottom + 64;

  const cols = [
    { x: 690, head: "p50 latency" },
    { x: 770, head: "$ / 1,000" },
    { x: 856, head: `Auto @ ${opts.target} %` },
  ];

  const styles = [
    `text{font-family:system-ui,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}`,
    `.num{font-variant-numeric:tabular-nums}`,
    `.bg{fill:#ffffff}.ink{fill:#191919}.ink2{fill:#666666}.grid{stroke:#e7e7e7}.axis{stroke:#c2c2c2}.border{fill:none;stroke:rgba(11,11,11,.10)}`,
    LIGHT.map((c, i) => `.f${i}{fill:${c}}.k${i}{stroke:${c}}`).join(""),
    `@media (prefers-color-scheme:dark){.bg{fill:#191919}.ink{fill:#efefef}.ink2{fill:#9c9c9c}.grid{stroke:#303030}.axis{stroke:#474747}.border{stroke:rgba(255,255,255,.10)}` +
      DARK.map((c, i) => `.f${i}{fill:${c}}.k${i}{stroke:${c}}`).join("") +
      `}`,
  ].join("\n");

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title)}">`,
  );
  out.push(`<style>\n${styles}\n</style>`);
  out.push(
    `<rect class="bg" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12"/><rect class="border" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12"/>`,
  );
  out.push(`<text class="ink" x="24" y="38" font-size="18" font-weight="600">${esc(opts.title)}</text>`);
  out.push(`<text class="ink2" x="24" y="62" font-size="13">${esc(opts.subtitle)}</text>`);

  // Column heads
  out.push(`<text class="ink2" x="24" y="96" font-size="12">Model</text>`);
  out.push(`<text class="ink2" x="${x0}" y="96" font-size="12">Strict accuracy, 95 % CI</text>`);
  for (const c of cols)
    out.push(`<text class="ink2" x="${c.x}" y="96" font-size="12" text-anchor="end">${c.head}</text>`);

  // Grid + axis labels
  for (let t = lo; t <= 100; t += step) {
    out.push(`<line class="grid" x1="${x(t)}" x2="${x(t)}" y1="${top}" y2="${bottom}" stroke-width="1"/>`);
    out.push(`<text class="ink2 num" x="${x(t)}" y="${bottom + 20}" font-size="11" text-anchor="middle">${t} %</text>`);
  }
  out.push(`<line class="axis" x1="${x0}" x2="${x1}" y1="${bottom}" y2="${bottom}" stroke-width="1"/>`);

  results.forEach((r, i) => {
    const cy = top + i * rowH + rowH / 2;
    const s = colorSlot(r.model, i);
    const flag =
      r.status.state === "stale" ? " (stale)" : r.status.state === "incomplete" ? ` (${r.status.reason})` : "";
    const auto = coverageAt(r, opts.target);
    const tip = `${r.model}: ${f1(r.strict)} % strict (95 % CI ${f1(r.ciLow)}–${f1(r.ciHigh)}), n = ${r.n}${flag}`;

    out.push(`<g><title>${esc(tip)}</title>`);
    if (i > 0)
      out.push(
        `<line class="grid" x1="24" x2="${W - 24}" y1="${cy - rowH / 2}" y2="${cy - rowH / 2}" stroke-width="1"/>`,
      );
    out.push(`<circle class="f${s}" cx="29" cy="${cy}" r="5"/>`);
    out.push(
      `<text class="ink" x="42" y="${cy + 5}" font-size="14" font-weight="500">${esc(r.model)}<tspan class="ink2" font-weight="400" font-size="12">${esc(flag)}</tspan></text>`,
    );
    // Whisker with end caps, then the dot with a 2px surface ring
    out.push(
      `<line class="k${s}" x1="${x(r.ciLow)}" x2="${x(r.ciHigh)}" y1="${cy}" y2="${cy}" stroke-width="2" stroke-linecap="round"/>`,
    );
    for (const v of [r.ciLow, r.ciHigh])
      out.push(
        `<line class="k${s}" x1="${x(v)}" x2="${x(v)}" y1="${cy - 5}" y2="${cy + 5}" stroke-width="2" stroke-linecap="round"/>`,
      );
    out.push(`<circle class="bg" cx="${x(r.strict)}" cy="${cy}" r="8"/>`);
    out.push(
      r.status.state === "stale"
        ? `<circle class="bg k${s}" cx="${x(r.strict)}" cy="${cy}" r="5" stroke-width="2"/>`
        : `<circle class="f${s}" cx="${x(r.strict)}" cy="${cy}" r="6"/>`,
    );
    out.push(
      `<text class="ink num" x="${x1 + 14}" y="${cy + 5}" font-size="14" font-weight="600">${f1(r.strict)} %</text>`,
    );
    const cells = [
      `${Math.round(r.p50)} ms`,
      r.usdPer1000 ? `$${r.usdPer1000.toFixed(3)}` : "$0",
      auto ? `${f1(auto.coverage)} %` : "–",
    ];
    cells.forEach((c, k) =>
      out.push(`<text class="ink num" x="${cols[k]!.x}" y="${cy + 5}" font-size="13" text-anchor="end">${c}</text>`),
    );
    out.push(`</g>`);
  });

  out.push(`<text class="ink2" x="24" y="${H - 18}" font-size="11">${esc(opts.footer)}</text>`);
  out.push(`</svg>`);
  return out.join("\n");
}
