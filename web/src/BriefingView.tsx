import { useState } from "react";
import type { AiTextView, Briefing, ConflictView, FactView } from "../../shared/types";
import { Icon } from "./Icon";
import { QualityBadge } from "./App";

const fmtDate = (d: string | null) => (d ? d.split("-").reverse().join(".") : null);
const fmtVal = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDate(v)! : v);
const fmtTs = (iso: string) => new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  return `${n} ${m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many}`;
};

function Meta({ f }: { f: FactView }) {
  return (
    <div className="meta">
      <span>Источник: <b>{f.source ?? "не указан"}</b></span>
      <span>{f.dateKind === "event" ? "Дата события" : "Зафиксировано"}: <b>{fmtDate(f.date) ?? "не указана"}</b></span>
      {f.dateKind === "event" && <span>Дата фиксации: <b>не указана</b></span>}
    </div>
  );
}

const Missing = ({ children }: { children: React.ReactNode }) => (
  <span className="missing"><Icon name="minus" size={14} />{children}</span>
);

function ConflictBox({ k }: { k: ConflictView }) {
  return (
    <div className="conflict-box">
      <div className="conflict-title"><Icon name="octagon" size={15} />Противоречие · не разрешено</div>
      <div className="conflict-vals">
        {k.values.map((v, i) => (
          <div className="conflict-val" key={i}>
            <div className="cv-value">{fmtVal(v.value)}</div>
            <div className="cv-src">{v.source} · {fmtDate(v.date)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Field({ f, conflicts }: { f: FactView; conflicts: ConflictView[] }) {
  const k = f.conflictId ? conflicts.find((c) => c.id === f.conflictId) : null;
  return (
    <div className="kv">
      <div className="kv-label">{f.label}</div>
      {k ? <ConflictBox k={k} /> : f.value === null ? <Missing>не указано</Missing> : (<><div className="kv-value">{fmtVal(f.value)}</div><Meta f={f} /></>)}
    </div>
  );
}

function Refs({ t }: { t: AiTextView }) {
  return (
    <details className="refs">
      <summary>Основания ({t.refViews.length})</summary>
      <ul>
        {t.refViews.map((r) => (
          <li key={r.id}><b>{r.label}</b>{r.value ? `: ${fmtVal(r.value)}` : ""}
            {(r.source || r.date) && <span className="meta-inline"> — {r.source ?? "источник не указан"}{r.date ? `, ${fmtDate(r.date)}` : ""}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function AiBlock({ t }: { t: AiTextView }) {
  return (
    <div className="ai">
      <div className="ai-tag"><Icon name="sparkles" size={13} />AI-резюме</div>
      <p>{t.text}</p>
      <Refs t={t} />
    </div>
  );
}

/* ---- приоритизация «Главного перед звонком»: тип определяется по refs (детерминированно), не моделью ---- */
type Kind = "conflict" | "gap" | "step" | "question" | "agreement" | "info";
const KIND: Record<Kind, { label: string; icon: string; rank: number }> = {
  conflict: { label: "Расхождение данных", icon: "octagon", rank: 0 },
  gap: { label: "Нет данных", icon: "minus", rank: 1 },
  step: { label: "Следующий шаг", icon: "flag", rank: 2 },
  question: { label: "Уточнить", icon: "help", rank: 3 },
  agreement: { label: "Обязательство", icon: "clip", rank: 4 },
  info: { label: "К сведению", icon: "sparkles", rank: 5 },
};
function kindOf(t: AiTextView): Kind {
  if (t.refs.some((r) => r.startsWith("conf."))) return "conflict";
  if (t.refViews.some((r) => r.value === null)) return "gap";
  if (t.refs.includes("deal.next_step")) return "step";
  if (t.refs.some((r) => r.startsWith("q."))) return "question";
  if (t.refs.some((r) => r.startsWith("agr."))) return "agreement";
  return "info";
}

function Section(p: {
  id: string; icon: string; title: string; open: boolean; onToggle: () => void;
  badges: React.ReactNode; tone?: "bad" | "warn"; children: React.ReactNode;
}) {
  return (
    <section className={`acc ${p.open ? "open" : ""} ${p.tone ? "tone-" + p.tone : ""}`} id={p.id}>
      <h2>
        <button className="acc-head" aria-expanded={p.open} aria-controls={`${p.id}-body`} onClick={p.onToggle}>
          <span className="acc-icon"><Icon name={p.icon} size={20} /></span>
          <span className="acc-title">{p.title}</span>
          <span className="acc-badges">{p.badges}</span>
          <span className="acc-chev"><Icon name="chevron" size={20} /></span>
        </button>
      </h2>
      <div className="acc-body" id={`${p.id}-body`} role="region" aria-label={p.title} inert={!p.open}>
        <div className="acc-inner"><div className="acc-content">{p.children}</div></div>
      </div>
    </section>
  );
}

const Pill = ({ tone, children }: { tone: "bad" | "warn" | "ok" | "muted" | "info"; children: React.ReactNode }) => (
  <span className={`pill pill-${tone}`}>{children}</span>
);

const statusTone = (s: string | null) => (!s ? "muted" : /работе/i.test(s) ? "info" : /ожида/i.test(s) ? "warn" : /выполн|закрыт/i.test(s) ? "ok" : "muted");

function Kpi({ icon, label, f, conflicts, missingText }: { icon: string; label: string; f: FactView; conflicts: ConflictView[]; missingText: string }) {
  const k = f.conflictId ? conflicts.find((c) => c.id === f.conflictId) : null;
  return (
    <div className={`kpi ${k ? "kpi-bad" : f.value === null ? "kpi-warn" : ""}`}>
      <div className="kpi-label"><Icon name={icon} size={15} />{label}</div>
      {k ? <div className="kpi-conf">{k.values.map((v, i) => <div key={i}><b>{fmtVal(v.value)}</b><span>{v.source}</span></div>)}</div>
        : f.value === null ? <div className="kpi-miss">{missingText}</div>
        : <div className="kpi-value">{fmtVal(f.value)}</div>}
    </div>
  );
}

export function BriefingView({ b, snapshot, onRegenerate, onBack }: { b: Briefing; snapshot?: boolean; onRegenerate: () => void; onBack: () => void }) {
  const cf = b.quality.conflicts;
  const miss = b.quality.missing;
  const missIn = (pred: (id: string) => boolean) => miss.filter((m) => pred(m.factId)).length;
  const mS1 = missIn((id) => id.startsWith("client.") || id.startsWith("deal."));
  const mS2 = missIn((id) => id === "gap.communications");
  const mS3 = missIn((id) => id === "gap.agreements" || id === "gap.questions");

  const [open, setOpen] = useState<Record<string, boolean>>({ s1: true, s2: false, s3: false, q: cf.length > 0 });
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const allOpen = Object.values(open).every(Boolean);
  const setAll = (v: boolean) => setOpen({ s1: v, s2: v, s3: v, q: v });
  const goQuality = () => {
    setOpen((o) => ({ ...o, q: true }));
    setTimeout(() => document.getElementById("q")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const points = b.keyPoints.map((t, i) => ({ t, kind: kindOf(t), i })).sort((a, c) => KIND[a.kind].rank - KIND[c.kind].rank || a.i - c.i);
  const dealF = (id: string) => b.clientAndDeal.deal.find((f) => f.id === id)!;
  const contact = b.clientAndDeal.client.find((f) => f.id === "client.contact")!;
  const { agreements, openQuestions } = b.agreementsAndQuestions;

  return (
    <div className="briefing">
      <header className="bhead">
        <div className="bhead-top">
          <div>
            <button className="link" onClick={onBack}><Icon name="back" size={15} />К списку клиентов</button>
            <h1>{b.clientName}</h1>
            <div className="deal-name">{b.header.dealName}</div>
          </div>
          <div className="bhead-right">
            <QualityBadge level={b.quality.level} label={b.quality.label} />
            <div className="gen"><Icon name="clock" size={14} />{snapshot ? "Снимок реального запуска: " : ""}{fmtTs(b.generatedAt)} · {(b.timing.totalMs / 1000).toFixed(1)} с · {b.model}</div>
            {!snapshot && <button className="btn" onClick={onRegenerate}><Icon name="refresh" size={16} />Сформировать заново</button>}
          </div>
        </div>
        <div className="kpis">
          <Kpi icon="activity" label="Статус" f={b.header.status} conflicts={cf} missingText="не указан" />
          <Kpi icon="money" label="Сумма" f={b.header.amount} conflicts={cf} missingText="не указана" />
          <Kpi icon="calendar" label="Решение" f={dealF("deal.expected_decision_date")} conflicts={cf} missingText="не указана" />
          <Kpi icon="user" label="Контакт" f={contact} conflicts={cf} missingText="не указан" />
        </div>
      </header>

      {cf.length > 0 && (
        <div className="banner" role="alert">
          <Icon name="octagon" size={20} />
          <div><b>Источники противоречат друг другу:</b> {cf.map((k) => k.label).join(", ")}. Значения не выбраны автоматически.</div>
          <button className="btn-light" onClick={goQuality}>Смотреть расхождения</button>
        </div>
      )}

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-head">
          <span className="hero-icon"><Icon name="zap" size={22} /></span>
          <div><h2 id="hero-title">Главное перед звонком</h2><p>Отсортировано по важности: сначала расхождения и пробелы, затем шаги и вопросы</p></div>
        </div>
        <ol className="points">
          {points.map(({ t, kind }, n) => (
            <li key={n} className={`point kind-${kind} ${n === 0 ? "first" : ""}`}>
              <div className="point-num">{n + 1}</div>
              <div className="point-main">
                <span className="kind-tag"><Icon name={KIND[kind].icon} size={13} />{KIND[kind].label}</span>
                <p>{t.text}</p>
                <Refs t={t} />
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="acc-tools">
        <button className="link" onClick={() => setAll(!allOpen)}>{allOpen ? "Свернуть все блоки" : "Развернуть все блоки"}</button>
      </div>

      <Section id="s1" icon="building" title="Клиент, контекст и статус сделки" open={open.s1} onToggle={() => toggle("s1")} badges={<>
        {cf.length > 0 && <Pill tone="bad">{plural(cf.length, "противоречие", "противоречия", "противоречий")}</Pill>}
        {mS1 > 0 && <Pill tone="warn">{plural(mS1, "пропуск", "пропуска", "пропусков")}</Pill>}
        {cf.length === 0 && mS1 === 0 && <Pill tone="ok">данные полные</Pill>}
      </>}>
        <AiBlock t={b.clientAndDeal.summary} />
        <div className="cols">
          <div className="col"><h3>Клиент</h3>
            <div className="kv"><div className="kv-label">Организация</div><div className="kv-value">{b.clientName}</div></div>
            {b.clientAndDeal.client.map((f) => <Field key={f.id} f={f} conflicts={cf} />)}
          </div>
          <div className="col"><h3>Сделка</h3>
            <div className="kv"><div className="kv-label">Название</div><div className="kv-value">{b.header.dealName}</div></div>
            {b.clientAndDeal.deal.map((f) => <Field key={f.id} f={f} conflicts={cf} />)}
          </div>
        </div>
      </Section>

      <Section id="s2" icon="chat" title="Последние коммуникации" open={open.s2} onToggle={() => toggle("s2")} badges={
        b.communications.items.length ? <Pill tone="muted">{plural(b.communications.items.length, "запись", "записи", "записей")}</Pill> : <Pill tone="warn">нет истории</Pill>
      }>
        <AiBlock t={b.communications.summary} />
        {mS2 > 0 ? <div className="empty"><Icon name="minus" size={16} />Истории коммуникаций нет — в исходных данных нет ни одной записи.</div> : (
          <ol className="timeline">
            {b.communications.items.map((m) => (
              <li key={m.id}>
                <span className="dot" />
                <div className="tl-top"><b>{fmtDate(m.date)}</b><Pill tone="muted">{m.extra}</Pill></div>
                <div>{m.value}</div>
                <Meta f={m} />
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section id="s3" icon="clip" title="Договорённости и открытые вопросы" open={open.s3} onToggle={() => toggle("s3")} badges={<>
        {agreements.length ? <Pill tone="muted">{plural(agreements.length, "договорённость", "договорённости", "договорённостей")}</Pill> : <Pill tone="warn">нет договорённостей</Pill>}
        {openQuestions.length ? <Pill tone="info">{plural(openQuestions.length, "вопрос", "вопроса", "вопросов")}</Pill> : <Pill tone="warn">нет вопросов</Pill>}
      </>}>
        <AiBlock t={b.agreementsAndQuestions.summary} />
        <div className="cols">
          <div className="col"><h3>Договорённости</h3>
            {agreements.length === 0 ? <div className="empty"><Icon name="minus" size={16} />Договорённостей в исходных данных нет.</div> :
              agreements.map((a) => (
                <div className="card-item" key={a.id}>
                  <Pill tone={statusTone(a.extra ?? null)}>{a.extra}</Pill>
                  <div>{a.value}</div><Meta f={a} />
                </div>))}
          </div>
          <div className="col"><h3>Открытые вопросы</h3>
            {openQuestions.length === 0 ? <div className="empty"><Icon name="minus" size={16} />Открытых вопросов в исходных данных нет.</div> :
              openQuestions.map((q) => (
                <div className="card-item" key={q.id}><div className="q-line"><Icon name="help" size={16} /><span>{q.value}</span></div><Meta f={q} /></div>))}
          </div>
        </div>
      </Section>

      <Section id="q" icon="shield" title="Качество данных" tone={cf.length ? "bad" : miss.length ? "warn" : undefined} open={open.q} onToggle={() => toggle("q")} badges={<>
        {cf.length > 0 && <Pill tone="bad">{plural(cf.length, "противоречие", "противоречия", "противоречий")}</Pill>}
        {miss.length > 0 && <Pill tone="warn">{plural(miss.length, "пропуск", "пропуска", "пропусков")}</Pill>}
        {cf.length === 0 && miss.length === 0 && <Pill tone="ok">всё в порядке</Pill>}
      </>}>
        <p className="small muted">Рассчитано по исходным данным, а не по тексту AI.</p>
        {cf.length === 0 && miss.length === 0 && <div className="note ok"><Icon name="check" size={16} />Пропусков и противоречий не обнаружено.</div>}
        {cf.map((k) => (
          <div className="conflict-card" key={k.id}>
            <div className="conflict-card-head"><Icon name="octagon" size={18} /><b>{k.label}</b><Pill tone="bad">не разрешено</Pill></div>
            <div className="conflict-pair">
              {k.values.map((v, i) => (
                <div className="cp" key={i}>
                  <div className="cp-n">Вариант {i + 1}</div>
                  <div className="cp-v">{fmtVal(v.value)}</div>
                  <div className="meta"><span>Источник: <b>{v.source}</b></span><span>Зафиксировано: <b>{fmtDate(v.date)}</b></span></div>
                </div>
              ))}
            </div>
            <div className="small">Значение не выбрано автоматически — уточните у клиента, какое верное.</div>
          </div>
        ))}
        {miss.length > 0 && (
          <div className="miss-box"><div className="miss-title"><Icon name="alert" size={16} />Отсутствующие сведения</div>
            <ul>{miss.map((m) => <li key={m.code}><Icon name="minus" size={14} />{m.label}</li>)}</ul></div>
        )}
      </Section>
    </div>
  );
}
