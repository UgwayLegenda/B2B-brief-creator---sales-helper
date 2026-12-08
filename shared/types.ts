export type QualityLevel = "complete" | "incomplete" | "conflicting" | "sparse";

export interface FactView {
  id: string;
  label: string;
  value: string | null; // null = нет данных (или значение в конфликте, см. conflictId)
  source: string | null;
  date: string | null; // дата фиксации; для коммуникаций — дата события
  dateKind: "recorded" | "event";
  extra?: string; // канал / статус выполнения
  conflictId?: string;
}

export interface ConflictValue {
  value: string;
  source: string;
  date: string;
}
export interface ConflictView {
  id: string;
  field: string;
  label: string;
  values: ConflictValue[];
  resolution: "unresolved";
}
export interface MissingItem {
  code: string;
  label: string;
  factId: string;
}

export interface AiText {
  text: string;
  refs: string[];
}
export interface RefView {
  id: string;
  label: string;
  value: string | null;
  source: string | null;
  date: string | null;
}
export interface AiTextView extends AiText {
  refViews: RefView[];
}

export interface Briefing {
  clientId: string;
  clientName: string;
  generatedAt: string;
  model: string;
  timing: { totalMs: number; llmMs: number; attempts: number };
  header: { dealName: string; status: FactView; amount: FactView };
  quality: {
    level: QualityLevel;
    label: string;
    missing: MissingItem[];
    conflicts: ConflictView[];
  };
  clientAndDeal: {
    summary: AiTextView;
    client: FactView[];
    deal: FactView[];
  };
  communications: { summary: AiTextView; items: FactView[] };
  agreementsAndQuestions: {
    summary: AiTextView;
    agreements: FactView[];
    openQuestions: FactView[];
  };
  keyPoints: AiTextView[];
}

export interface ClientCard {
  id: string;
  name: string;
  industry: string | null;
  description: string | null;
  contact: string | null;
  dealName: string;
  status: string | null;
  statusConflict: boolean;
  quality: { level: QualityLevel; label: string };
}

export interface ApiError {
  error: { code: string; message: string };
}
