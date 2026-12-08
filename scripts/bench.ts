// Замеры: npm run bench -- [кругов=2]   Сервер должен быть запущен (PORT, по умолчанию 3001).
// Пишет итог в logs/bench-<время>.json; сырые записи сервера — logs/metrics.jsonl.
import { mkdir, writeFile } from "node:fs/promises";

const base = `http://localhost:${process.env.PORT ?? 3001}`;
const rounds = Number(process.argv[2] ?? 2);
const ids = ["C-001", "C-002", "C-003", "C-004", "C-005", "C-006", "C-007"];
const runs: { clientId: string; ok: boolean; wallMs: number; error?: string; attempts?: number }[] = [];

for (let r = 0; r < rounds; r++) {
  for (const id of ids) {
    const t0 = performance.now();
    const res = await fetch(`${base}/api/briefing`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId: id }),
    });
    const body: any = await res.json();
    const wallMs = Math.round(performance.now() - t0);
    runs.push({ clientId: id, ok: res.ok, wallMs, error: res.ok ? undefined : body.error?.code, attempts: body.timing?.attempts });
    console.log(id, res.ok ? "ok " : "ERR", (wallMs / 1000).toFixed(1) + "s", res.ok ? `attempts=${body.timing.attempts}` : body.error?.code);
  }
}
const okMs = runs.filter((x) => x.ok).map((x) => x.wallMs).sort((a, b) => a - b);
const p = (q: number) => (okMs.length ? okMs[Math.min(okMs.length - 1, Math.ceil(q * okMs.length) - 1)] : null);
const within30 = runs.filter((x) => x.ok && x.wallMs <= 30000).length;
const summary = {
  total: runs.length, ok: okMs.length, errors: runs.length - okMs.length,
  p50Ms: p(0.5), p90Ms: p(0.9), maxMs: okMs.at(-1) ?? null,
  within30sOfAllRuns: `${within30}/${runs.length}`, // ошибки и таймауты считаются как невыполнение порога
  note: runs.length < 30 ? "Малая выборка: предварительная оценка, не доказательство порога 90%." : "",
};
console.log(summary);
await mkdir("logs", { recursive: true });
await writeFile(`logs/bench-${Date.now()}.json`, JSON.stringify({ summary, runs }, null, 1));
