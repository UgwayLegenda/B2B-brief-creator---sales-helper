import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../server/index.ts";

let base = "";
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
const realFetch = globalThis.fetch;

beforeEach(async () => {
  process.env.AI_API_KEY = "sk-pv-test-secret";
  process.env.AI_API_URL = "https://llm.invalid";
  process.env.AI_MODEL = "m";
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.close();
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

const llmReply = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const mockLlm = (impl: () => Response | Promise<Response>) => {
  globalThis.fetch = ((url: any, init?: any) =>
    String(url).startsWith("https://llm.invalid") ? Promise.resolve(impl()) : realFetch(url, init)) as typeof fetch;
};
const post = (clientId: string) =>
  realFetch(`${base}/api/briefing`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId }) });

const good = JSON.stringify({
  client_and_deal: { summary: "Сделка в статусе «Переговоры», сумма 2 500 000 руб.", refs: ["deal.status", "deal.amount_rub"] },
  communications: { summary: "Две коммуникации: 2026-12-04 и 2026-12-02.", refs: ["comm.0", "comm.1"] },
  agreements_and_questions: { summary: "КП в работе; два открытых вопроса.", refs: ["agr.0", "q.0", "q.1"] },
  key_points: [{ text: "Направить обновлённое КП.", refs: ["deal.next_step"] }],
});

describe("POST /api/briefing", () => {
  it("успех: фактические значения берутся из исходника", async () => {
    mockLlm(() => llmReply(good));
    const r = await post("C-001");
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b.header.amount.value).toBe("2 500 000 руб.");
    expect(b.communications.items).toHaveLength(2);
    expect(b.timing.attempts).toBe(1);
  });
  it("ошибка API (401): понятное сообщение, ключ не утекает", async () => {
    mockLlm(() => new Response("bad key sk-pv-test-secret", { status: 401 }));
    const r = await post("C-001");
    const text = await r.text();
    expect(r.status).toBe(502);
    expect(JSON.parse(text).error.code).toBe("auth");
    expect(text).not.toContain("sk-pv-test-secret");
  });
  it("невалидный JSON от модели: 1 повтор, затем ошибка, брифинг не отдаётся", async () => {
    let n = 0;
    mockLlm(() => (n++, llmReply("это не json")));
    const r = await post("C-001");
    expect(r.status).toBe(502);
    expect((await r.json()).error.code).toBe("invalid_output");
    expect(n).toBe(2);
  });
  it("галлюцинация суммы отклоняется", async () => {
    mockLlm(() => llmReply(good.replace("2 500 000", "9 900 000")));
    const r = await post("C-001");
    expect((await r.json()).error.code).toBe("invalid_output");
  });
  it("сбой соединения: 3 попытки, затем понятная ошибка", async () => {
    let n = 0;
    globalThis.fetch = ((url: any, init?: any) =>
      String(url).startsWith("https://llm.invalid")
        ? (n++, Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } })))
        : realFetch(url, init)) as typeof fetch;
    const r = await post("C-001");
    expect((await r.json()).error.code).toBe("network");
    expect(n).toBe(3);
  });
  it("неизвестный клиент — 404", async () => {
    expect((await post("C-999")).status).toBe(404);
  });
});
