import { readFileSync } from "node:fs";
import type {
  ConflictView, FactView, MissingItem, QualityLevel,
} from "../shared/types.ts";
import type { SrcClient, SrcFact } from "./source.ts";

const DATA_PATH = new URL("../data/synthetic_b2b_clients_7.json", import.meta.url);
let cache: SrcClient[] | null = null;

export function loadClients(): SrcClient[] {
  if (!cache) cache = JSON.parse(readFileSync(DATA_PATH, "utf8")).clients as SrcClient[];
  return cache;
}
export function getClient(id: string): SrcClient | undefined {
  return loadClients().find((c) => c.id === id);
}

export const fmtRub = (n: number) =>
  String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " руб.";

const FIELD_LABELS: Record<string, string> = {
  "client.industry": "Отрасль",
  "client.description": "Описание деятельности",
  "client.contact": "Контактное лицо",
  "deal.status": "Статус сделки",
  "deal.amount_rub": "Сумма сделки",
  "deal.expected_decision_date": "Ожидаемая дата решения",
  "deal.next_step": "Следующий шаг",
};
const MISSING: Record<string, { code: string; label: string }> = {
  "client.industry": { code: "missing_industry", label: "Не указана отрасль" },
  "client.description": { code: "missing_description", label: "Не указано описание деятельности" },
  "client.contact": { code: "missing_contact", label: "Не указано контактное лицо" },
  "deal.amount_rub": { code: "missing_amount", label: "Не указана сумма сделки" },
  "deal.expected_decision_date": { code: "missing_decision_date", label: "Не указана ожидаемая дата решения" },
  "deal.next_step": { code: "missing_next_step", label: "Не указан следующий шаг" },
  "deal.status": { code: "missing_status", label: "Не указан статус сделки" },
};

export interface Facts {
  client: SrcClient;
  all: Map<string, FactView>;
  clientFields: FactView[];
  dealFields: FactView[];
  comms: FactView[]; // от новых к старым
  agreements: FactView[];
  questions: FactView[];
  conflicts: ConflictView[];
  missing: MissingItem[];
  level: QualityLevel;
  levelLabel: string;
}

export const LEVEL_LABELS: Record<QualityLevel, string> = {
  complete: "Данные полные",
  incomplete: "Данные неполные",
  conflicting: "Есть противоречия",
  sparse: "Недостаточно данных",
};

export function buildFacts(c: SrcClient): Facts {
  const all = new Map<string, FactView>();
  const add = (f: FactView) => (all.set(f.id, f), f);

  const conflicts: ConflictView[] = c.conflicts.map((k, i) => ({
    id: `conf.${i}`,
    field: k.field,
    label: FIELD_LABELS[k.field] ?? k.field,
    values: k.values.map((v) => ({
      value: k.field === "deal.amount_rub" ? fmtRub(Number(v.value)) : String(v.value),
      source: v.source,
      date: v.date,
    })),
    resolution: "unresolved",
  }));
  const conflictOf = (field: string) => conflicts.find((k) => k.field === field);

  const field = (id: string, s: SrcFact<string | number>, isAmount = false): FactView => {
    const conf = conflictOf(id);
    return add({
      id,
      label: FIELD_LABELS[id],
      // при конфликте значение намеренно не выбирается
      value: conf || s.value === null ? null : isAmount ? fmtRub(Number(s.value)) : String(s.value),
      source: conf ? null : s.source,
      date: conf ? null : s.date,
      dateKind: "recorded",
      conflictId: conf?.id,
    });
  };

  const clientFields = [
    field("client.industry", c.client.industry),
    field("client.description", c.client.description),
    field("client.contact", c.client.contact),
  ];
  const dealFields = [
    field("deal.status", c.deal.status),
    field("deal.amount_rub", c.deal.amount_rub, true),
    field("deal.expected_decision_date", c.deal.expected_decision_date),
    field("deal.next_step", c.deal.next_step),
  ];
  // название клиента и сделки в исходнике без source/date — не приписываем их
  add({ id: "client.name", label: "Организация", value: c.name, source: null, date: null, dateKind: "recorded" });
  add({ id: "deal.name", label: "Сделка", value: c.deal.name, source: null, date: null, dateKind: "recorded" });

  const comms = c.communications
    .map((m, i) =>
      add({
        id: `comm.${i}`, label: "Коммуникация", value: m.summary, source: m.source,
        date: m.date, dateKind: "event", extra: m.channel,
      }),
    )
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const agreements = c.agreements.map((a, i) =>
    add({ id: `agr.${i}`, label: "Договорённость", value: a.text, source: a.source, date: a.date, dateKind: "recorded", extra: a.status }),
  );
  const questions = c.open_questions.map((q, i) =>
    add({ id: `q.${i}`, label: "Открытый вопрос", value: q.text, source: q.source, date: q.date, dateKind: "recorded" }),
  );

  const missing: MissingItem[] = [];
  for (const f of [...clientFields, ...dealFields]) {
    if (f.value === null && !f.conflictId) missing.push({ ...MISSING[f.id], factId: f.id });
  }
  if (!comms.length) missing.push({ code: "no_communication_history", label: "Нет истории коммуникаций", factId: "gap.communications" });
  if (!agreements.length) missing.push({ code: "no_agreements", label: "Нет договорённостей", factId: "gap.agreements" });
  if (!questions.length) missing.push({ code: "no_open_questions", label: "Нет открытых вопросов", factId: "gap.questions" });

  let level: QualityLevel = "complete";
  if (conflicts.length) level = "conflicting";
  else if (!comms.length) level = "sparse";
  else if (missing.length) level = "incomplete";

  return { client: c, all, clientFields, dealFields, comms, agreements, questions, conflicts, missing, level, levelLabel: LEVEL_LABELS[level] };
}
