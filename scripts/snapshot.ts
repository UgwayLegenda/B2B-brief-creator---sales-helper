// Снимки для статического демо (GitHub Pages): npm run snapshot
// Сервер должен быть запущен с настоящим AI_API_KEY. Пишет web/public/snapshots/*.json из РЕАЛЬНЫХ ответов LLM.
import { mkdir, writeFile } from "node:fs/promises";

const base = `http://localhost:${process.env.PORT ?? 3001}`;
const out = "web/public/snapshots";
await mkdir(out, { recursive: true });

const clients = await (await fetch(`${base}/api/clients`)).json();
await writeFile(`${out}/clients.json`, JSON.stringify(clients, null, 1));

for (const c of clients) {
  let ok = false;
  for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
    const r = await fetch(`${base}/api/briefing`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId: c.id }),
    });
    const body: any = await r.json();
    if (r.ok) {
      await writeFile(`${out}/${c.id}.json`, JSON.stringify(body, null, 1));
      console.log(c.id, "ok", `${(body.timing.totalMs / 1000).toFixed(1)}s`, body.model);
      ok = true;
    } else console.log(c.id, `попытка ${attempt}:`, body.error?.code);
  }
  if (!ok) throw new Error(`${c.id}: снимок не получен`);
}
