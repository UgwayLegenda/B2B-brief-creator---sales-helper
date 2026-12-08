import type { AiText } from "../shared/types.ts";
import type { Facts } from "./facts.ts";

export interface LlmOutput {
  client_and_deal: AiText;
  communications: AiText;
  agreements_and_questions: AiText;
  key_points: AiText[];
}

export class ValidationError extends Error {}

const norm = (s: string) => s.replace(/(\d)[\s\u00a0]+(?=\d)/g, "$1").toLowerCase();
const isoFromRu = (s: string) =>
  s.replace(/\b(\d{1,2})\.(\d{2})\.(\d{4})\b/g, (_, d, m, y) => `${y}-${m}-${d.padStart(2, "0")}`);

function asText(v: unknown, where: string): AiText {
  const o = v as { text?: unknown; summary?: unknown; refs?: unknown };
  const text = typeof o?.summary === "string" ? o.summary : o?.text;
  if (typeof text !== "string" || !text.trim()) throw new ValidationError(`${where}: пустой текст`);
  if (text.length > 900) throw new ValidationError(`${where}: слишком длинный текст`);
  if (!Array.isArray(o.refs) || !o.refs.length || o.refs.some((r) => typeof r !== "string"))
    throw new ValidationError(`${where}: нет refs`);
  return { text: text.trim(), refs: [...new Set(o.refs as string[])] };
}

export function parseLlm(raw: string): LlmOutput {
  let j: any;
  try {
    j = JSON.parse(raw);
  } catch {
    throw new ValidationError("ответ модели — не валидный JSON");
  }
  const kp = j?.key_points;
  if (!Array.isArray(kp) || kp.length < 1 || kp.length > 6) throw new ValidationError("key_points: ожидается 1–4 пункта");
  return {
    client_and_deal: asText(j.client_and_deal, "client_and_deal"),
    communications: asText(j.communications, "communications"),
    agreements_and_questions: asText(j.agreements_and_questions, "agreements_and_questions"),
    key_points: kp.map((p: unknown, i: number) => asText(p, `key_points[${i}]`)),
  };
}

/** Текст, которым подтверждаются утверждения по ref. */
function refText(f: Facts, ref: string): string | null {
  const x = f.all.get(ref);
  if (x) return [x.value, x.date, x.source, x.extra].filter(Boolean).join(" ");
  const k = f.conflicts.find((c) => c.id === ref);
  if (k) return k.values.map((v) => `${v.value} ${v.date} ${v.source}`).join(" ");
  const g = f.missing.find((m) => m.factId === ref);
  if (g) return g.label;
  return null;
}

/** Каждое число/дата в тексте должна найтись в цитируемых фактах; конфликт — только «все значения или ни одного». */
export function checkText(f: Facts, t: AiText, where: string): void {
  let cited = "";
  for (const r of t.refs) {
    const s = refText(f, r);
    if (s === null) throw new ValidationError(`${where}: неизвестный ref «${r}»`);
    cited += " " + s;
  }
  const citedN = norm(cited);
  const textN = norm(isoFromRu(t.text));
  const tokens = textN.match(/\d{4}-\d{2}-\d{2}|\d{3,}/g) ?? [];
  const bare = textN.replace(/\d{4}-\d{2}-\d{2}/g, " ");
  for (const tok of new Set([...tokens.filter((x) => x.includes("-")), ...(bare.match(/\d{3,}/g) ?? [])])) {
    if (!citedN.includes(tok)) throw new ValidationError(`${where}: «${tok}» не подтверждено цитируемыми фактами`);
  }
  for (const k of f.conflicts) {
    const hits = k.values.map((v) => textN.includes(norm(v.value.replace(/ руб\.$/, ""))));
    if (hits.some(Boolean) && !hits.every(Boolean))
      throw new ValidationError(`${where}: назван один из конфликтующих вариантов поля «${k.label}»`);
  }
}

export function validateAll(f: Facts, o: LlmOutput): void {
  checkText(f, o.client_and_deal, "client_and_deal");
  checkText(f, o.communications, "communications");
  checkText(f, o.agreements_and_questions, "agreements_and_questions");
  o.key_points.forEach((p, i) => checkText(f, p, `key_points[${i}]`));
}
