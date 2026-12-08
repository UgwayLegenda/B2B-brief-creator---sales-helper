import { useEffect, useRef, useState } from "react";
import type { ApiError, Briefing, ClientCard, QualityLevel } from "../../shared/types";
import { BriefingView } from "./BriefingView";

const CLIENT_TIMEOUT_MS = 60_000;
export const QUALITY_CLASS: Record<QualityLevel, string> = {
  complete: "q-ok", incomplete: "q-warn", conflicting: "q-bad", sparse: "q-muted",
};
export const QualityBadge = ({ level, label }: { level: QualityLevel; label: string }) => (
  <span className={`badge ${QUALITY_CLASS[level]}`}>{label}</span>
);

type State =
  | { s: "list" }
  | { s: "loading"; id: string }
  | { s: "error"; id: string; message: string }
  | { s: "done"; id: string; briefing: Briefing };

export function App() {
  const [clients, setClients] = useState<ClientCard[]>([]);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [state, setState] = useState<State>({ s: "list" });
  const reqRef = useRef(0);

  useEffect(() => {
    fetch("/api/clients")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setClients)
      .catch(() => setLoadErr("Не удалось загрузить список клиентов. Проверьте, что сервер запущен."));
  }, []);

  async function generate(id: string) {
    const req = ++reqRef.current;
    setState({ s: "loading", id });
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), CLIENT_TIMEOUT_MS);
    try {
      const r = await fetch("/api/briefing", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId: id }), signal: ctl.signal,
      });
      const body = await r.json().catch(() => null);
      if (req !== reqRef.current) return; // устаревший ответ другого запроса
      if (!r.ok) throw new Error((body as ApiError | null)?.error?.message ?? `Ошибка сервера (${r.status})`);
      setState({ s: "done", id, briefing: body as Briefing });
    } catch (e: any) {
      if (req !== reqRef.current) return;
      const message = e?.name === "AbortError" ? "Превышено время ожидания (60 с)." : e?.message ?? "Неизвестная ошибка";
      setState({ s: "error", id, message });
    } finally {
      clearTimeout(timer);
    }
  }
  function back() {
    reqRef.current++; // отменяет обработку ответа
    setState({ s: "list" });
  }

  const sel = clients.find((c) => c.id === selected) ?? null;

  if (state.s === "done")
    return (
      <Shell>
        <BriefingView key={state.briefing.generatedAt} b={state.briefing} onRegenerate={() => generate(state.id)} onBack={back} />
      </Shell>
    );

  if (state.s === "loading" || state.s === "error") {
    const name = clients.find((c) => c.id === state.id)?.name;
    return (
      <Shell>
        <div className="card center">
          <div className="muted">{name}</div>
          {state.s === "loading" ? (
            <>
              <div className="spinner" aria-hidden />
              <h2>Анализируем информацию о клиенте</h2>
              <p className="muted">Обычно до 30 секунд.</p>
              <button className="btn secondary" onClick={back}>Отмена</button>
            </>
          ) : (
            <>
              <h2>Не удалось сформировать briefing</h2>
              <p className="err">{state.message}</p>
              <div className="row">
                <button className="btn" onClick={() => generate(state.id)}>Повторить</button>
                <button className="btn secondary" onClick={back}>К списку клиентов</button>
              </div>
            </>
          )}
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <section className="intro">
        <h2>Подготовка к звонку</h2>
        <p className="muted">Выберите клиента — AI соберёт сводку по клиенту, сделке, коммуникациям и договорённостям. Каждый факт указан с источником и датой.</p>
      </section>
      {loadErr && <div className="alert bad">{loadErr}</div>}
      <div className="layout">
        <ul className="list">
          {clients.map((c) => (
            <li key={c.id}>
              <button className={`client ${selected === c.id ? "active" : ""}`} onClick={() => setSelected(c.id)} aria-pressed={selected === c.id}>
                <div className="client-top">
                  <strong>{c.name}</strong>
                  <QualityBadge {...c.quality} />
                </div>
                <div className="muted small">{c.industry ?? "Отрасль не указана"}</div>
                <div className="small">{c.dealName} · <span className="muted">{c.statusConflict ? "статус: противоречие" : c.status ?? "статус не указан"}</span></div>
              </button>
            </li>
          ))}
        </ul>
        <aside className="card detail">
          {sel ? (
            <>
              <h3>{sel.name}</h3>
              <dl>
                <dt>Отрасль</dt><dd>{sel.industry ?? <i className="none">не указана</i>}</dd>
                <dt>Описание</dt><dd>{sel.description ?? <i className="none">не указано</i>}</dd>
                <dt>Контакт</dt><dd>{sel.contact ?? <i className="none">не указан</i>}</dd>
                <dt>Сделка</dt><dd>{sel.dealName}</dd>
              </dl>
              <button className="btn" onClick={() => generate(sel.id)}>Сформировать briefing</button>
            </>
          ) : (
            <p className="muted">Выберите клиента слева.</p>
          )}
        </aside>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app">
      <header className="top"><div className="logo">AI Briefing</div><span className="muted small">Сводка по клиенту перед звонком</span></header>
      <main>{children}</main>
    </div>
  );
}
