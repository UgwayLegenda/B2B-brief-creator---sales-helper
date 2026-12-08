import { existsSync } from "node:fs";
import { setDefaultAutoSelectFamily } from "node:net";
import express from "express";
import type { ClientCard } from "../shared/types.ts";
import { logMetric, makeBriefing, UnknownClient } from "./briefing.ts";
import { buildFacts, loadClients } from "./facts.ts";
import { LlmError } from "./llm.ts";

// без этого fetch к plusvibeapi.ru падает по UND_ERR_CONNECT_TIMEOUT (проверено на этой машине; у хоста один IPv4)
setDefaultAutoSelectFamily(false);

if (existsSync(".env")) process.loadEnvFile(".env");

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get("/api/clients", (_req, res) => {
    const cards: ClientCard[] = loadClients().map((c) => {
      const f = buildFacts(c);
      const status = f.all.get("deal.status")!;
      return {
        id: c.id, name: c.name,
        industry: c.client.industry.value, description: c.client.description.value,
        contact: c.client.contact.value, dealName: c.deal.name,
        status: status.value, statusConflict: !!status.conflictId,
        quality: { level: f.level, label: f.levelLabel },
      };
    });
    res.json(cards);
  });

  app.post("/api/briefing", async (req, res) => {
    const clientId = String(req.body?.clientId ?? "");
    const t0 = performance.now();
    try {
      const b = await makeBriefing(clientId);
      await logMetric({ clientId, ok: true, model: b.model, totalMs: b.timing.totalMs, llmMs: b.timing.llmMs, attempts: b.timing.attempts });
      res.json(b);
    } catch (e) {
      const totalMs = Math.round(performance.now() - t0);
      if (e instanceof UnknownClient) {
        res.status(404).json({ error: { code: "unknown_client", message: "Клиент не найден" } });
        return;
      }
      const err = e instanceof LlmError ? e : null;
      console.error(`[briefing] ${clientId} ошибка ${err?.code ?? "internal"}: ${(e as Error).message}`);
      await logMetric({ clientId, ok: false, errorCode: err?.code ?? "internal", totalMs });
      res.status(err?.status ?? 500).json({
        error: { code: err?.code ?? "internal", message: err?.userMessage ?? "Внутренняя ошибка сервера" },
      });
    }
  });

  if (existsSync("web/dist")) {
    app.use(express.static("web/dist"));
  }
  return app;
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 3001);
  createApp().listen(port, () => console.log(`API: http://localhost:${port}`));
}
