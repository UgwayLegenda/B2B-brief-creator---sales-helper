import { appendFile, mkdir } from "node:fs/promises";
import type { AiText, AiTextView, Briefing, FactView } from "../shared/types.ts";
import { buildFacts, getClient, type Facts } from "./facts.ts";
import { callLlm, LlmError } from "./llm.ts";
import { buildUserPrompt, SYSTEM_PROMPT } from "./prompt.ts";
import { parseLlm, validateAll, ValidationError } from "./validate.ts";

const MAX_ATTEMPTS = 2; // повтор только при невалидном/неподтверждённом ответе модели

function view(f: Facts, t: AiText): AiTextView {
  return {
    ...t,
    refViews: t.refs.map((id) => {
      const x = f.all.get(id);
      if (x) return { id, label: x.label, value: x.value, source: x.source, date: x.date };
      const k = f.conflicts.find((c) => c.id === id);
      if (k) return { id, label: `Противоречие: ${k.label}`, value: k.values.map((v) => v.value).join(" / "), source: null, date: null };
      return { id, label: f.missing.find((m) => m.factId === id)?.label ?? id, value: null, source: null, date: null };
    }),
  };
}

export class UnknownClient extends Error {}

export async function makeBriefing(clientId: string): Promise<Briefing> {
  const src = getClient(clientId);
  if (!src) throw new UnknownClient(clientId);
  const f = buildFacts(src);
  const prompt = buildUserPrompt(f);
  const t0 = performance.now();
  let llmMs = 0;
  let attempts = 0;
  let out;
  for (;;) {
    attempts++;
    const r = await callLlm(SYSTEM_PROMPT, prompt);
    llmMs += r.ms;
    try {
      out = parseLlm(r.content);
      validateAll(f, out);
      break;
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      console.error(`[briefing] ${clientId} попытка ${attempts}: ${e.message}`);
      if (attempts >= MAX_ATTEMPTS)
        throw new LlmError("invalid_output", "Модель вернула ответ, не прошедший проверку по исходным данным. Попробуйте ещё раз.", 502, e.message);
    }
  }
  const byId = (id: string): FactView => f.all.get(id)!;
  return {
    clientId,
    clientName: src.name,
    generatedAt: new Date().toISOString(),
    model: process.env.AI_MODEL ?? "",
    timing: { totalMs: Math.round(performance.now() - t0), llmMs, attempts },
    header: { dealName: src.deal.name, status: byId("deal.status"), amount: byId("deal.amount_rub") },
    quality: { level: f.level, label: f.levelLabel, missing: f.missing, conflicts: f.conflicts },
    clientAndDeal: { summary: view(f, out.client_and_deal), client: f.clientFields, deal: f.dealFields },
    communications: { summary: view(f, out.communications), items: f.comms },
    agreementsAndQuestions: { summary: view(f, out.agreements_and_questions), agreements: f.agreements, openQuestions: f.questions },
    keyPoints: out.key_points.map((p) => view(f, p)),
  };
}

export async function logMetric(m: Record<string, unknown>) {
  try {
    await mkdir("logs", { recursive: true });
    await appendFile("logs/metrics.jsonl", JSON.stringify({ ts: new Date().toISOString(), ...m }) + "\n");
  } catch (e) {
    console.error("[metrics] не записано:", (e as Error).message);
  }
}
