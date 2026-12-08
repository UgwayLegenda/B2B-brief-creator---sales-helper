export class LlmError extends Error {
  constructor(public code: string, public userMessage: string, public status = 502, detail?: string) {
    super(detail ?? userMessage);
  }
}

const CONNECT_ATTEMPTS = 3;

export interface LlmResult {
  content: string;
  ms: number;
}

export async function callLlm(system: string, user: string): Promise<LlmResult> {
  const key = process.env.AI_API_KEY;
  const base = (process.env.AI_API_URL ?? "").replace(/\/+$/, "");
  const model = process.env.AI_MODEL;
  if (!key || !base || !model)
    throw new LlmError("config", "AI API не настроен на сервере (см. .env)", 500, "AI_API_KEY/AI_API_URL/AI_MODEL не заданы");
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS ?? 45000);
  const t0 = performance.now();
  let res: Response | undefined;
  // Ретрай только когда соединение не установилось (запрос на сервер не ушёл) — повтор безопасен.
  for (let attempt = 1; !res; attempt++) {
    try {
      res = await fetch(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          temperature: 0,
          response_format: { type: "json_object" },
        }),
        signal: AbortSignal.timeout(Math.max(1000, Math.round(timeoutMs - (performance.now() - t0)))),
      });
    } catch (e: any) {
      if (e?.name === "TimeoutError" || e?.name === "AbortError")
        throw new LlmError("timeout", `AI API не ответил за ${Math.round(timeoutMs / 1000)} с`, 504, `timeout after ${timeoutMs}ms`);
      const code = String(e?.cause?.code ?? e?.message);
      console.error(`[llm] сеть, попытка ${attempt}/${CONNECT_ATTEMPTS}: ${code}`);
      if (attempt >= CONNECT_ATTEMPTS || performance.now() - t0 > timeoutMs)
        throw new LlmError("network", "Не удалось связаться с AI API", 502, code);
    }
  }
  const body = await res.text();
  if (!res.ok) {
    const map: Record<number, [string, string]> = {
      401: ["auth", "AI API отклонил ключ авторизации"],
      402: ["payment", "На балансе AI API недостаточно средств"],
      429: ["rate_limit", "Превышен лимит запросов к AI API, попробуйте позже"],
    };
    const [code, msg] = map[res.status] ?? ["upstream", `AI API вернул ошибку ${res.status}`];
    throw new LlmError(code, msg, 502, `HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  let content: unknown;
  try {
    content = JSON.parse(body)?.choices?.[0]?.message?.content;
  } catch {
    /* ниже */
  }
  if (typeof content !== "string" || !content.trim())
    throw new LlmError("empty", "AI API вернул пустой ответ", 502, `no content in body: ${body.slice(0, 300)}`);
  return { content, ms: Math.round(performance.now() - t0) };
}
