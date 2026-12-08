import { describe, expect, it } from "vitest";
import { buildFacts, getClient } from "../server/facts.ts";
import { checkText, parseLlm, ValidationError } from "../server/validate.ts";

const f5 = buildFacts(getClient("C-005")!);
const f1 = buildFacts(getClient("C-001")!);

describe("валидация ответа LLM", () => {
  it("невалидный JSON отклоняется", () => {
    expect(() => parseLlm("не json")).toThrow(ValidationError);
  });
  it("нет refs — отклоняется", () => {
    const o = { client_and_deal: { summary: "a", refs: [] }, communications: { summary: "a", refs: ["comm.0"] }, agreements_and_questions: { summary: "a", refs: ["q.0"] }, key_points: [{ text: "a", refs: ["q.0"] }] };
    expect(() => parseLlm(JSON.stringify(o))).toThrow(/refs/);
  });
  it("выдуманная сумма отклоняется", () => {
    expect(() => checkText(f1, { text: "Сумма 3 000 000 руб.", refs: ["deal.amount_rub"] }, "t")).toThrow(/не подтверждено/);
  });
  it("верная сумма и дата проходят", () => {
    expect(() => checkText(f1, { text: "Сумма 2 500 000 руб., решение 2026-12-18.", refs: ["deal.amount_rub", "deal.expected_decision_date"] }, "t")).not.toThrow();
    expect(() => checkText(f1, { text: "Решение 18.12.2026.", refs: ["deal.expected_decision_date"] }, "t")).not.toThrow();
  });
  it("неизвестный ref отклоняется", () => {
    expect(() => checkText(f1, { text: "x", refs: ["nope.1"] }, "t")).toThrow(/неизвестный ref/);
  });
  it("конфликт: назван только один вариант — отклоняется", () => {
    expect(() => checkText(f5, { text: "Сумма 5 600 000 руб.", refs: ["conf.0"] }, "t")).toThrow(/конфликтующих/);
  });
  it("конфликт: оба значения или ни одного — проходит", () => {
    expect(() => checkText(f5, { text: "Сумма: 5 600 000 руб. (CRM) и 6 100 000 руб. (почта).", refs: ["conf.0"] }, "t")).not.toThrow();
    expect(() => checkText(f5, { text: "Сумма расходится между источниками.", refs: ["conf.0"] }, "t")).not.toThrow();
  });
});
