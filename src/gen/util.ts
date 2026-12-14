import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { openRouterUrl } from "../config.js";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Seeded random numbers (mulberry32), so a run can be reproduced
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

export function shuffle<T>(r: () => number, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l: string) => JSON.parse(l) as T);
}

// Runs fn over items with a fixed number of parallel workers
export async function pool<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < items.length) await fn(items[next++]!);
    }),
  );
}

let spent = 0;
export const totalCost = () => spent; // USD spent on API calls in this process

export type Meter = { usd: number }; // per-task cost counter

// Chat call to OpenRouter that must return JSON; retries up to 6 times
export async function chatJSON(
  model: string,
  system: string,
  user: string,
  temperature: number,
  maxTokens = 8000,
  opts: { meter?: Meter; signal?: AbortSignal } = {},
): Promise<any> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is missing in .env");
  for (let attempt = 1; ; attempt++) {
    let retryable = true;
    let waitMs = 2000 * attempt;
    try {
      const res = await fetch(`${openRouterUrl()}/v1/chat/completions`, {
        ...(opts.signal ? { signal: opts.signal } : {}),
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          temperature,
          max_tokens: maxTokens,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
      if (!res.ok) {
        if (res.status === 429) {
          const retryAfter = Number(res.headers.get("retry-after"));
          waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 15000 * attempt;
        }
        retryable = res.status === 429 || res.status >= 500;
        throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      }
      const json: any = await res.json();
      spent += json.usage?.cost ?? 0;
      if (opts.meter) opts.meter.usd += json.usage?.cost ?? 0;
      const content: string = json.choices?.[0]?.message?.content ?? "";
      return JSON.parse(
        content
          .replace(/^\s*```(?:json)?/i, "")
          .replace(/```\s*$/, "")
          .trim(),
      );
    } catch (e) {
      if (!retryable || attempt >= 6 || opts.signal?.aborted) throw e;
      console.warn(`  retry ${attempt} in ${Math.round(waitMs / 1000)} s: ${(e as Error).message.slice(0, 80)}`);
      await sleep(waitMs);
    }
  }
}
