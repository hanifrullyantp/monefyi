// src/types/balance-sheet.types.ts

export interface BalanceComponent {
  key: string;
  label: string;
  labelFull: string;
  description: string;
  value: number;
  previousValue: number;
  icon: string;
  section: 'aktiva' | 'pasiva';
  subsection: 'aset' | 'kewajiban' | 'modal';
  color: string;
  clickable: boolean;
  trend: 'up' | 'down' | 'stable';
  trendPercent: number;
}

export interface BalanceSheetData {
  aktiva: {
    kas: number;
    piutang: number;
    stok: number;
    properti: number;
    praBayar: number;
    total: number;
  };
  pasiva: {
    kewajiban: {
      dagang: number;
      pajak: number;
      lainnya: number;
      totalKewajiban: number;
    };
    modal: {
      modal: number;
      simpanan: number;
      laba: number;
      totalModal: number;
    };
    total: number;
  };
  isBalanced: boolean;
  selisih: number;
  lastUpdated: Date;
  businessId: string;
}

export interface BalanceChange {
  component: string;
  section: 'aktiva' | 'pasiva';
  valueBefore: number;
  valueAfter: number;
  delta: number;
  reason: string;
}

export interface AutoCorrection {
  type: 'equity_adjustment' | 'rounding' | 'retained_earnings';
  description: string;
  componentAffected: string;
  amountAdjusted: number;
  reason: string;
}

export interface BalanceEngineConfig {
  toleranceAmount: number;
  autoCorrectComponent: 'laba' | 'simpanan' | 'none';
  maxAutoCorrectAmount: number;
  showWarningOnInput: boolean;
  blockOnMajorImbalance: boolean;
  majorImbalanceThreshold: number;
}

export interface BalanceWarning {
  severity: 'error' | 'warning' | 'info';
  title: string;
  message: string;
  detail: string;
  affectedComponents: {
    component: string;
    currentValue: number;
    projectedValue: number;
    delta: number;
  }[];
  suggestions: BalanceSuggestion[];
  canAutoFix: boolean;
  autoFixDescription?: string;
}

export interface BalanceSuggestion {
  action: string;
  component: string;
  amount: number;
  direction: 'increase' | 'decrease';
  priority: 'required' | 'recommended' | 'optional';
}

export interface UnbalanceIssue {
  id: string;
  detectedAt: Date;
  resolvedAt?: Date;
  status: 'open' | 'investigating' | 'resolved' | 'ignored';
  selisih: number;
  selisihDescription: string;
  relatedHistoryIds: string[];
  suspectedCulprits: any[];
  resolution?: string;
  resolvedBy?: string;
}
