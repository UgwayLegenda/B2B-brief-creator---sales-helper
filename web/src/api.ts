import type { ApiError, Briefing, ClientCard } from "../../shared/types";

/** VITE_STATIC=1 — сборка для GitHub Pages: данные берутся из сохранённых снимков реальных запусков. */
export const isStatic = import.meta.env.VITE_STATIC === "1";
const base = import.meta.env.BASE_URL;

export async function getClients(): Promise<ClientCard[]> {
  const r = await fetch(isStatic ? `${base}snapshots/clients.json` : "/api/clients");
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

export async function getBriefing(id: string, signal: AbortSignal): Promise<Briefing> {
  const r = isStatic
    ? await fetch(`${base}snapshots/${id}.json`, { signal })
    : await fetch("/api/briefing", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId: id }), signal,
      });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body as ApiError | null)?.error?.message ?? `Ошибка сервера (${r.status})`);
  return body as Briefing;
}
