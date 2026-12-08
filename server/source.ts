export interface SrcFact<T = string> {
  value: T | null;
  source: string | null;
  date: string | null;
}
export interface SrcClient {
  id: string;
  name: string;
  type: string;
  client: { industry: SrcFact; description: SrcFact; contact: SrcFact };
  deal: {
    id: string;
    name: string;
    status: SrcFact;
    amount_rub: SrcFact<number>;
    expected_decision_date: SrcFact;
    next_step: SrcFact;
  };
  communications: { date: string; channel: string; summary: string; source: string }[];
  agreements: { text: string; status: string; source: string; date: string }[];
  open_questions: { text: string; source: string; date: string }[];
  conflicts: {
    field: string;
    values: { value: string | number; source: string; date: string }[];
    resolution: string;
  }[];
  flags: string[];
}
