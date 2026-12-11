/**
 * Fase J1–J6 — Model permintaan catat realisasi, aturan fleksibel, dan hasil pencocokan.
 * Modul murni (tanpa DOM/jaringan) sehingga aman dijalankan di browser maupun Edge Function.
 */

export type RealizationCategory = 'bahan' | 'upah' | 'bbm' | 'konsumsi' | 'alat' | 'operasional' | 'gaji_sdm';

export type RealizationMatchStatus =
  | 'cocok_pas'
  | 'cocok_selisih'
  | 'tanpa_rap'
  | 'non_proyek_sdm'
  | 'non_proyek_bisnis';

export type RealizationRuleType = 'category' | 'unit' | 'project_alias' | 'party_alias';

export interface RealizationRule {
  id?: string;
  ruleType: RealizationRuleType;
  pattern: string;
  targetValue: string;
  isActive?: boolean;
}

export interface ProjectRefItem {
  id: string;
  name: string;
  client_name?: string | null;
  location?: string | null;
  description?: string | null;
  status?: string | null;
  updated_at?: string | null;
}

export interface RapRefItem {
  id: string;
  project_id: string;
  name: string;
  description?: string | null;
  type: string;
  unit?: string | null;
  quantity: number;
  unit_price: number;
}

export interface ExistingRealizationRef {
  id: string;
  project_id: string;
  rap_item_id?: string | null;
  date: string;
  description: string;
  total_amount: number;
  party_id?: string | null;
  supplier?: string | null;
}

export interface PartyDebtRef {
  id: string;
  display_name: string;
  normalized_name?: string | null;
  payable_count?: number;
  outstanding_rupiah?: number;
}

export interface SubItemDetail {
  raw: string;
  name: string;
  quantity: number | null;
  unit: string | null;
}

export interface DayAllocationSplit {
  projectHint: string;
  days: number;
  nominal: number;
}

export interface ParsedRealizationRow {
  sourceRowId: string;
  lineNumber: number;
  rawLine: string;
  date: string | null;
  dateInherited: boolean;
  dateLabel?: string;
  nominal: number | null;
  nominalAmbiguous: boolean;
  nominalRaw: string;
  item: string;
  normalizedItem: string;
  subItems: SubItemDetail[];
  quantity: number | null;
  unit: string | null;
  projectHint: string | null;
  projectFromContext: boolean;
  splits: DayAllocationSplit[];
  fundingPartyHint: string | null;
  ambiguousParenthetical: string | null;
  parentheticalNote: string | null;
  category: RealizationCategory;
  categoryConfidence: number;
  isSalarySensitive: boolean;
  notes?: string;
  parseWarnings: string[];
}

export interface MatchedRealizationPreviewRow {
  rowId: string;
  sourceRowId: string;
  lineNumber: number;
  rawLine: string;
  date: string;
  dateMissing: boolean;
  dateInherited: boolean;
  item: string;
  normalizedItem: string;
  subItems: SubItemDetail[];
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  nominal: number;
  nominalAmbiguous: boolean;
  projectId: string | null;
  projectName: string | null;
  projectOwnerName?: string | null;
  projectMatchedVia?: 'name' | 'owner' | 'location' | 'alias' | 'fuzzy' | 'context' | null;
  projectHint: string | null;
  projectSplitRatioLabel?: string | null;
  category: RealizationCategory;
  isSalarySensitive: boolean;
  salaryRestricted: boolean;
  fundingType: 'kas' | 'hutang_pihak';
  fundingPartyId: string | null;
  fundingPartyName: string | null;
  offerCreatePayable: boolean;
  ambiguousParenthetical: string | null;
  rapItemId: string | null;
  rapItemName: string | null;
  rapPlannedTotal: number | null;
  rapDiff: number | null;
  matchStatus: RealizationMatchStatus;
  possibleDuplicate: boolean;
  duplicateReason?: string | null;
  needsCheck: boolean;
  needsCheckReasons: string[];
  readyToApprove: boolean;
  approved?: boolean;
  idempotencyKey: string;
}

export interface ClarificationOption {
  id: string;
  label: string;
  patch?: Partial<{
    projectId: string;
    projectName: string;
    rapItemId: string | null;
    rapItemName: string | null;
    date: string;
    category: RealizationCategory;
    ignoreAmbiguousParenthetical: boolean;
    treatAsSecondTransaction: boolean;
    splitIntoPartyAndCash: { partyAmount: number; cashAmount: number };
    createPayableParty: string;
    confirmDuplicate: boolean;
  }>;
  targetRowIds?: string[];
  prompt?: string;
}

export interface ClarificationQuestion {
  id: string;
  kind: 'missing_project' | 'missing_date' | 'ambiguous_parenthetical' | 'create_payable' | 'duplicate' | 'ambiguous_nominal' | 'salary_restricted';
  question: string;
  helperText?: string;
  projectHint?: string | null;
  targetRowIds: string[];
  options: ClarificationOption[];
}

export interface RuleSuggestion {
  id: string;
  ruleType: RealizationRuleType;
  pattern: string;
  targetValue: string;
  label: string;
}

export interface RealizationBatchPreview {
  batchId: string;
  idempotencyHash: string;
  sourceTextHash: string;
  inheritedContextSummary: string[];
  sourceLineCount: number;
  rows: MatchedRealizationPreviewRow[];
  totalNominal: number;
  readyCount: number;
  readyTotalNominal: number;
  needsCheckCount: number;
  rapMatchedCount: number;
  rapMatchRatePct: number;
  questions: ClarificationQuestion[];
  suppressedQuestionsCount: number;
  summaryQuestionNote: string | null;
  suggestedRules: RuleSuggestion[];
  blockedReasons: string[];
}
