// Список моделей аккаунта: npm run models  (нужен AI_API_KEY в .env)
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
const r = await fetch(`${process.env.AI_API_URL}/v1/models?variants=1`, {
  headers: { authorization: `Bearer ${process.env.AI_API_KEY}` },
});
const j: any = await r.json();
if (!r.ok) throw new Error(`HTTP ${r.status}`);
for (const m of j.data) console.log(m.id);
