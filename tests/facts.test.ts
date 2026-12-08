import { describe, expect, it } from "vitest";
import { buildFacts, loadClients } from "../server/facts.ts";

const FLAG_BY_CODE: Record<string, string> = {
  missing_contact: "missing_contact", missing_amount: "missing_amount",
  missing_decision_date: "missing_decision_date", missing_next_step: "missing_next_step",
  no_communication_history: "no_communication_history", no_agreements: "no_agreements",
};
const LEVEL_BY_TYPE: Record<string, string> = {
  complete: "complete", incomplete: "incomplete", conflicting: "conflicting", sparse: "sparse",
};

describe("детерминированные факты и качество", () => {
  for (const c of loadClients()) {
    it(`${c.id}: пропуски совпадают с flags исходника, уровень совпадает с type`, () => {
      const f = buildFacts(c);
      const mine = f.missing.map((m) => FLAG_BY_CODE[m.code]).filter(Boolean).sort();
      const srcMissing = c.flags.filter((x) => x.startsWith("missing_") || x.startsWith("no_")).sort();
      // вычисленные пропуски ⊇ flags исходника; известное расхождение данных: у C-006 нет флага no_agreements при пустом agreements
      const extra = mine.filter((x) => !srcMissing.includes(x));
      expect(srcMissing.filter((x) => !mine.includes(x))).toEqual([]);
      expect(extra).toEqual(c.id === "C-006" ? ["no_agreements"] : []);
      expect(f.level).toBe(LEVEL_BY_TYPE[c.type]);
      expect(f.conflicts.length).toBe(c.conflicts.length);
    });
  }

  it("полные клиенты — без ложных предупреждений", () => {
    for (const id of ["C-001", "C-002", "C-003", "C-007"]) {
      const f = buildFacts(loadClients().find((c) => c.id === id)!);
      expect(f.missing).toEqual([]);
      expect(f.conflicts).toEqual([]);
    }
  });

  it("C-005: оба значения сохранены, ни одно не выбрано", () => {
    const f = buildFacts(loadClients().find((c) => c.id === "C-005")!);
    expect(f.conflicts.map((k) => k.field)).toEqual(["deal.amount_rub", "deal.status"]);
    expect(f.conflicts[0].values.map((v) => v.value)).toEqual(["5 600 000 руб.", "6 100 000 руб."]);
    expect(f.conflicts[1].values.map((v) => v.source)).toEqual(["CRM", "Протокол видеозвонка"]);
    expect(f.all.get("deal.amount_rub")!.value).toBeNull();
    expect(f.all.get("deal.status")!.value).toBeNull();
  });

  it("C-004: сумма не заменена нулём, контакта нет", () => {
    const f = buildFacts(loadClients().find((c) => c.id === "C-004")!);
    expect(f.all.get("deal.amount_rub")!.value).toBeNull();
    expect(f.all.get("client.contact")!.value).toBeNull();
  });

  it("коммуникации — от новых к старым", () => {
    const f = buildFacts(loadClients().find((c) => c.id === "C-001")!);
    expect(f.comms.map((m) => m.date)).toEqual(["2026-12-04", "2026-12-02"]);
  });
});
