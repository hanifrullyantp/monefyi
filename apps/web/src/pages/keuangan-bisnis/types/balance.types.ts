// src/types/balance.types.ts

export type BalanceSide = 'aktiva' | 'pasiva'
export type AktivaKey = 'kasUtama' | 'kasProyek' | 'piutang' | 'stok' | 'properti' | 'praBayar'
export type PasivaKey = 'dagang' | 'pajak' | 'lainnya' | 'modal' | 'simpanan' | 'laba'
export type BalanceKey = AktivaKey | PasivaKey
export type TransactionCategory =
  | 'income_project' | 'income_service' | 'income_other'
  | 'expense_material' | 'expense_labor' | 'expense_operational'
  | 'expense_salary' | 'expense_rent' | 'expense_tax'
  | 'purchase_credit' | 'pay_supplier' | 'pay_loan'
  | 'borrow_money' | 'investor_capital' | 'pay_dividend'
  | 'buy_asset' | 'sell_asset' | 'use_stock' | 'stock_in'
  | 'create_receivable' | 'settle_receivable'
  | 'create_payable' | 'settle_payable'
  | 'depreciation' | 'transfer' | 'tax_payable' | 'pay_tax'
  | 'retained_earnings' | 'adjustment'

export interface BalanceEntry {
  key: BalanceKey
  side: BalanceSide
  label: string
  labelFull: string
  description: string
  value: number
  icon: string
  color: string
  isLiability: boolean
  isEquity: boolean
}

export interface BalanceData {
  aktiva: Record<AktivaKey, number>
  pasiva: Record<PasivaKey, number>
  totalAktiva: number
  totalPasiva: number
  isBalanced: boolean
  selisih: number
  lastUpdated: string;
  businessId?: string;
}

export interface DoubleEntry {
  debit: { key: BalanceKey; side: BalanceSide; amount: number; reason: string }
  credit: { key: BalanceKey; side: BalanceSide; amount: number; reason: string }
  description: string
  category: TransactionCategory
  isBalanced: boolean
}

export interface BalanceChange {
  key: BalanceKey
  side: BalanceSide
  delta: number
  reason: string
}

export interface ValidationResult {
  isValid: boolean
  willBalance: boolean
  projectedSelisih: number
  warnings: BalanceWarning[]
  canAutoFix: boolean
  autoFixDescription: string
  projectedData?: BalanceData
}

export interface BalanceWarning {
  level: 'block' | 'warn' | 'info'
  title: string
  message: string
  detail: string
  affectedEntries: { key: string; before: number; after: number; delta: number }[]
  suggestions: string[]
  canAutoFix: boolean
  autoFixComponent: BalanceKey | 'none'
  autoFixAmount: number
}

export interface HistoryEntry {
  id: string
  timestamp: string
  triggeredBy: 'transaction' | 'manual' | 'system' | 'auto_correction'
  sourceId: string
  sourceType: string
  description: string
  changesBefore: Record<string, number>
  changesAfter: Record<string, number>
  deltas: BalanceChange[]
  wasBalanced: boolean
  isBalanced: boolean
  selisihBefore: number
  selisihAfter: number
  autoCorrection?: AutoCorrection
  userId: string
}

export interface AutoCorrection {
  applied: boolean
  component: BalanceKey
  amount: number;
  description: string
  reason: string
}

export interface UnbalanceIssue {
  id: string
  detectedAt: string
  resolvedAt?: string
  status: 'open' | 'resolved' | 'ignored'
  selisih: number
  description: string
  culprits: Culprit[]
  resolution?: string
}

export interface Culprit {
  historyId: string
  timestamp: string
  description: string
  impact: number
  confidence: 'high' | 'medium' | 'low'
}

export interface EngineConfig {
  toleranceRp: number
  autoFixComponent: 'laba' | 'simpanan' | 'none'
  maxAutoFixRp: number
  blockOnMajor: boolean
  majorThresholdRp: number
  warnOnMinor: boolean
  saveHistory: boolean
}
