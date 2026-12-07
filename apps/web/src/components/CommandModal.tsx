import { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Sparkles, Mic, MicOff, Send, CheckCircle, AlertCircle,
  Wallet, BarChart3, FileText, Clock, Plus,
  RotateCcw, MessageSquare, Wand2, Brain, PencilLine,
  Hash, Lightbulb, TrendingUp, ShoppingCart,
} from 'lucide-react';
import { aiParseCommand, type ParsedCommand, type ParseSource } from '../lib/commandParser';
import { runNeverFailPipeline, type PipelineStage } from '../lib/commandPipeline';
import { finalizeParams } from '../lib/commandNormalize';
import {
  resolveTags, tagSuggestions, applyTagSuggestion, tagTypeLabel,
  type TaggableEntity, type ResolvedTag,
} from '../lib/commandTags';
import {
  buildNextActions, historyRecommendations, type Recommendation,
} from '../lib/recommendations';
import { executeIntent } from '../lib/intentExecutor';
import type { ParsedCostLine } from '../lib/costParser';
import { looksLikeLeadForm } from '../lib/leadFormParser';
import { formatRupiah } from '../utils/projectUi';
import { logCommand, loadCommandLogs, getRecentProjectId } from '../services/commandService';
import { recordCorrection, reinforceMemory, loadMemoryExamples } from '../services/commandMemoryService';
import { loadAliases } from '../services/commandAliasService';
import { learnFromProjectResolution } from '../services/projectResolutionLearning';
import BatchConfirmationView, { type BatchConfirmationResult } from './batch/BatchConfirmationView';
import ManagerWorkspaceModal from './agent/ManagerWorkspaceModal';
import { loadWorkItems } from '../services/workItemService';
import { loadRapItems } from '../services/rapService';
import { aggregateCostByRapItem } from '../services/costService';
import { listMembers } from '../services/memberService';
import { useAppStore } from '../store/appStore';
import { showToast } from '../store/uiStore';
import { showWorkerShell } from '../utils/platformUi';

type Stage = 'idle' | 'listening' | 'processing' | 'confirm' | 'success' | 'error';

interface FormState {
  intent: string;
  data: Record<string, string | number>;
  projectName: string;
}

export const WORKER_ALLOWED_INTENTS = new Set<string>([
  'update_progress',
  'add_worker_log',
  'check_progress',
]);

export function isWorkerAllowedIntent(intent: string): boolean {
  return WORKER_ALLOWED_INTENTS.has(intent);
}

const quickCommands = [
  { icon: Wallet, label: 'Catat Biaya', intent: 'record_cost', color: 'bg-emerald-100 text-emerald-700', template: 'catat semen 10 sak 65000' },
  { icon: BarChart3, label: 'Update Progress', intent: 'update_progress', color: 'bg-emerald-100 text-emerald-700', template: 'update progress pondasi 75%' },
  { icon: FileText, label: 'Cek Budget', intent: 'check_budget', color: 'bg-blue-100 text-blue-700', template: 'cek budget project' },
  { icon: Clock, label: 'Log Pekerja', intent: 'add_worker_log', color: 'bg-amber-100 text-amber-700', template: 'hari ini hadir 8 orang' },
  { icon: Plus, label: 'Buka Proyek', intent: 'open_project', color: 'bg-rose-100 text-rose-700', template: 'buka project' },
];

export function getCommandQuickList(isWorker: boolean) {
  return isWorker
    ? quickCommands.filter(cmd => isWorkerAllowedIntent(cmd.intent))
    : quickCommands;
}

const INTENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'record_cost', label: 'Catat Biaya' },
  { value: 'record_cost_batch', label: 'Catat Biaya (Batch)' },
  { value: 'update_progress', label: 'Update Progress' },
  { value: 'check_budget', label: 'Cek Budget' },
  { value: 'check_progress', label: 'Cek Progress' },
  { value: 'add_worker_log', label: 'Log Pekerja' },
  { value: 'open_project', label: 'Buka Proyek' },
  { value: 'ask_recommendation', label: 'Rekomendasi' },
  { value: 'open_report', label: 'Buka Laporan' },
  { value: 'create_lead', label: 'Buat dari Lead' },
];

export function getIntentOptionsForRole(isWorker: boolean) {
  return isWorker
    ? INTENT_OPTIONS.filter(option => isWorkerAllowedIntent(option.value))
    : INTENT_OPTIONS;
}

const FIELD_LABELS: Record<string, string> = {
  item: 'Item / Material',
  qty: 'Jumlah',
  unitPrice: 'Harga Satuan',
  total: 'Total',
  progress: 'Progress (%)',
  workItem: 'Pekerjaan',
  workers: 'Jumlah Pekerja',
  amount: 'Nominal',
  source: 'Sumber',
  target: 'Tujuan',
  customer_name: 'Nama',
  customer_phone: 'WhatsApp',
  customer_address: 'Kota',
  need: 'Kebutuhan',
  size_text: 'Ukuran',
  budget: 'Budget',
  notes: 'Catatan',
  interest: 'Minat',
};

const NUMBER_FIELDS = new Set(['qty', 'unitPrice', 'total', 'progress', 'workers', 'amount']);

// Fields that are derived/handled elsewhere and should not be free-text inputs.
const HIDDEN_FIELDS = new Set(['projectName', 'products', 'prepareToken', 'idempotencyKey']);

function defaultFieldsForIntent(
  intent: string,
  existing: Record<string, string | number> = {},
): Record<string, string | number> {
  switch (intent) {
    case 'record_cost':
      return {
        item: existing.item ?? '',
        qty: existing.qty ?? 1,
        unit: existing.unit ?? 'pcs',
        unitPrice: existing.unitPrice ?? '',
        total: existing.total ?? '',
      };
    case 'record_income':
      return {
        amount: existing.amount ?? existing.total ?? '',
        category: existing.category ?? 'termin',
        description: existing.description ?? existing.item ?? '',
      };
    case 'update_progress':
      return {
        workItem: existing.workItem ?? '',
        progress: existing.progress ?? '',
        notes: existing.notes ?? '',
      };
    case 'add_project':
      return {
        name: existing.name ?? '',
        client: existing.client ?? '',
        budget: existing.budget ?? existing.total ?? '',
      };
    case 'record_transfer':
      return {
        amount: existing.amount ?? existing.total ?? '',
        source: existing.source ?? '',
        target: existing.target ?? '',
      };
    default:
      return Object.keys(existing).length > 0
        ? existing
        : { item: '', qty: 1, unit: 'pcs', unitPrice: '', total: '' };
  }
}

const STAGE_ORDER: Record<PipelineStage, number> = { memory: 1, rule: 2, fuzzy: 3, ai: 4 };

const SOURCE_LABELS: Record<ParseSource, string> = {
  memory: 'Memori Tim',
  rule: 'Aturan',
  fuzzy: 'Memori Fuzzy',
  ai: 'AI',
  fallback: 'Fallback',
};

function intentLabel(intent: string): string {
  return INTENT_OPTIONS.find(o => o.value === intent)?.label || intent.replace(/_/g, ' ');
}

export interface CommandModalProps {
  forceQuickMode?: boolean;
  onSwitchToChat?: () => void;
}

export default function CommandModal({
  forceQuickMode = false,
  onSwitchToChat,
}: CommandModalProps = {}) {
  const navigate = useNavigate();
  const {
    setCommandModalOpen,
    projects,
    user,
    tenant,
    platformRole,
    uiViewMode,
    isDemoMode,
    selectedProjectId,
    commandPrefill,
    setCommandPrefill,
    refreshData,
    setCommandLogs,
    addProject,
  } = useAppStore();
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);
  const isDemo = isDemoMode || tenant?.id === 'demo';
  const visibleQuickCommands = useMemo(() => getCommandQuickList(isWorker), [isWorker]);
  const visibleIntentOptions = useMemo(() => getIntentOptionsForRole(isWorker), [isWorker]);
  const [input, setInput] = useState('');
  const [managerMode, setManagerMode] = useState<boolean>(() => {
    if (forceQuickMode || isWorker) return false;
    try {
      const mode = localStorage.getItem('froyek_ai_mode') ?? localStorage.getItem('monefyi_ai_mode');
      return mode !== 'quick';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    if ((forceQuickMode || isWorker) && managerMode) {
      setManagerMode(false);
    }
  }, [forceQuickMode, isWorker, managerMode]);
  const [stage, setStage] = useState<Stage>('idle');
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>('memory');
  const [resultMessage, setResultMessage] = useState('');
  const [resultDetails, setResultDetails] = useState('');
  const [history, setHistory] = useState<string[]>([]);

  const [form, setForm] = useState<FormState>({ intent: '', data: {}, projectName: '' });
  const [origParse, setOrigParse] = useState<ParsedCommand | null>(null);
  const [edited, setEdited] = useState(false);
  const [workItemOptions, setWorkItemOptions] = useState<string[]>([]);
  const [rapOptions, setRapOptions] = useState<string[]>([]);

  // Phase 2: tagging, recommendations, writing autocomplete.
  const [taggables, setTaggables] = useState<TaggableEntity[]>([]);
  const [nextActions, setNextActions] = useState<Recommendation[]>([]);
  const [histRecs, setHistRecs] = useState<Recommendation[]>([]);
  const [writeHints, setWriteHints] = useState<string[]>([]);
  const [tagOpen, setTagOpen] = useState<{ fragment: string; matches: TaggableEntity[] } | null>(null);
  const [resolvedTags, setResolvedTags] = useState<ResolvedTag[]>([]);
  const [writeSuggest, setWriteSuggest] = useState<string[]>([]);
  // Tag-free text used for learning so memory signatures stay clean.
  const [learnText, setLearnText] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const [batchLines, setBatchLines] = useState<ParsedCostLine[]>([]);
  const [batchCanSave, setBatchCanSave] = useState(false);
  const [batchResult, setBatchResult] = useState<BatchConfirmationResult | null>(null);
  const [recentProjectId, setRecentProjectId] = useState<string | null>(null);
  const [aliasEntities, setAliasEntities] = useState<TaggableEntity[]>([]);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const leadTargetHintRef = useRef<'estimation' | 'project' | undefined>(undefined);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const activeProject =
    projects.find(p => p.id === selectedProjectId) ||
    projects.find(p => p.status === 'active') ||
    projects[0];

  const batchDetectionContext = useMemo(
    () => ({
      orgId: tenant?.id ?? '',
      currentProjectId: activeProject?.id,
      recentProjectId,
    }),
    [tenant?.id, activeProject?.id, recentProjectId],
  );

  useEffect(() => {
    if (commandPrefill) {
      setInput(commandPrefill);
      setCommandPrefill('');
      setStage('idle');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [commandPrefill, setCommandPrefill]);

  useEffect(() => {
    if (user?.id && !isDemo) {
      loadCommandLogs(user.id).then(logs => {
        setCommandLogs(logs);
        setHistory(logs.map(l => l.input));
        setHistRecs(isWorker ? [] : historyRecommendations(logs));
        setWriteHints(prev => Array.from(new Set([...logs.map(l => l.input), ...prev])));
      }).catch(console.error);
    }
  }, [user?.id, isDemo, isWorker, setCommandLogs]);

  useEffect(() => {
    if (stage === 'idle' && (isWorker || !managerMode)) inputRef.current?.focus();
  }, [stage, isWorker, managerMode]);

  // Load taggable entities (projects + workers + RAP + work items + aliases) and memory hints.
  useEffect(() => {
    const orgId = tenant?.id;
    if (!orgId) return;
    if (isDemo) {
      setTaggables(projects.map(p => ({ type: 'project' as const, id: p.id, name: p.name })));
      return;
    }
    let cancelled = false;

    (async () => {
      const base: TaggableEntity[] = projects.map(p => ({ type: 'project', id: p.id, name: p.name }));

      const [members, aliases, memEx] = await Promise.all([
        listMembers(orgId).catch(() => []),
        isWorker ? Promise.resolve([]) : loadAliases(orgId).catch(() => []),
        isWorker ? Promise.resolve([]) : loadMemoryExamples(orgId, 12).catch(() => []),
      ]);

      const workerTags: TaggableEntity[] = members
        .map(m => m.profile?.name)
        .filter((n): n is string => Boolean(n))
        .map(name => ({ type: 'worker' as const, name }));

      let rapTags: TaggableEntity[] = [];
      let workItemTags: TaggableEntity[] = [];
      if (activeProject) {
        const [rap, workItems] = await Promise.all([
          isWorker ? Promise.resolve([]) : loadRapItems(activeProject.id).catch(() => []),
          loadWorkItems(activeProject.id).catch(() => []),
        ]);
        rapTags = rap.map(r => ({ type: 'rap' as const, id: r.id, name: r.name }));
        workItemTags = workItems
          .filter(wi => (Number(wi.progress_pct) || 0) < 100 && wi.status !== 'completed')
          .map(wi => ({
            type: 'work_item' as const,
            id: wi.id,
            name: wi.name,
            progressPct: Number(wi.progress_pct) || 0,
          }));
      }

      if (cancelled) return;
      setTaggables([...base, ...workItemTags, ...workerTags, ...rapTags, ...aliases]);
      setAliasEntities(aliases);
      setWriteHints(prev => Array.from(new Set([...prev, ...memEx.map(e => e.input)])));
    })();

    return () => { cancelled = true; };
  }, [tenant?.id, isDemo, isWorker, projects, activeProject?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Build next-action recommendations for the active project (Owner/Admin only).
  useEffect(() => {
    if (!activeProject || isDemo || isWorker) { setNextActions([]); return; }
    let cancelled = false;

    (async () => {
      const [rap, costByRap, workItems] = await Promise.all([
        loadRapItems(activeProject.id).catch(() => []),
        aggregateCostByRapItem(activeProject.id).catch(() => ({})),
        loadWorkItems(activeProject.id).catch(() => []),
      ]);
      if (cancelled) return;
      setNextActions(buildNextActions({ rapItems: rap, costByRap, workItems }));
    })();

    return () => { cancelled = true; };
  }, [activeProject?.id, isDemo, isWorker]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load work item / RAP suggestions for the chosen target project.
  useEffect(() => {
    if (stage !== 'confirm' || isDemo) return;
    const target = projects.find(p => p.name === form.projectName) || activeProject;
    if (!target) return;
    loadWorkItems(target.id).then(items => setWorkItemOptions(items.map(i => i.name))).catch(() => setWorkItemOptions([]));
    if (!isWorker) {
      loadRapItems(target.id).then(items => setRapOptions(items.map(i => i.name))).catch(() => setRapOptions([]));
    } else {
      setRapOptions([]);
    }
  }, [stage, form.projectName, isDemo, isWorker]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (stage !== 'confirm' || !batchMode || !tenant?.id || isDemo || isWorker) return;
    getRecentProjectId(tenant.id).then(setRecentProjectId).catch(() => setRecentProjectId(null));
  }, [stage, batchMode, tenant?.id, isDemo, isWorker]);

  // React to typing: tag autocomplete + writing suggestions.
  const handleInputChange = (value: string) => {
    setInput(value);

    const sugg = tagSuggestions(value, taggables);
    setTagOpen(sugg && sugg.matches.length ? sugg : null);

    setResolvedTags(value.includes('#') ? resolveTags(value, taggables).tags : []);

    if (!sugg && value.trim().length >= 2) {
      const frag = value.toLowerCase();
      const matches = writeHints
        .filter(h => h && h.toLowerCase() !== frag && h.toLowerCase().includes(frag))
        .slice(0, 4);
      setWriteSuggest(matches);
    } else {
      setWriteSuggest([]);
    }
  };

  const chooseTag = (entity: TaggableEntity) => {
    const next = applyTagSuggestion(input, entity);
    setInput(next);
    setTagOpen(null);
    setResolvedTags(resolveTags(next, taggables).tags);
    inputRef.current?.focus();
  };

  const pipelineContext = () => ({
    orgId: isDemo ? undefined : tenant?.id,
    projects: projects.map(p => ({ name: p.name, id: p.id, status: p.status })),
    work_items: [],
    current_project: activeProject?.name || null,
    leadTargetHint: leadTargetHintRef.current,
  });

  const populateForm = (parsed: ParsedCommand) => {
    if (parsed.intent === 'record_cost_batch' && Array.isArray(parsed.params.items)) {
      setBatchMode(true);
      setBatchLines(parsed.params.items as ParsedCostLine[]);
      setForm({
        intent: 'record_cost_batch',
        data: {},
        projectName: activeProject?.name || '',
      });
      setOrigParse(parsed);
      setEdited(false);
      return;
    }

    setBatchMode(false);
    setBatchLines([]);
    const data: Record<string, string | number> = {};
    let projectName = '';
    for (const [k, v] of Object.entries(parsed.params || {})) {
      if (k === 'projectName') {
        projectName = v != null ? String(v) : '';
        continue;
      }
      if (k === 'items') continue;
      if (v == null) continue;
      data[k] = typeof v === 'number' ? v : String(v);
    }
    setForm({
      intent: parsed.intent,
      data,
      projectName: projectName || activeProject?.name || '',
    });
    setOrigParse(parsed);
    setEdited(false);
  };

  const startListening = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      showToast('Browser kamu tidak mendukung voice input. Coba Chrome.', 'info');
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition: any = new SR();
    recognition.lang = 'id-ID';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      setIsListening(true);
      setStage('listening');
    };
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t = Array.from(event.results).map((r: any) => r[0].transcript).join('');
      setTranscript(t);
      if (event.results[event.results.length - 1].isFinal) {
        setInput(t);
        setStage('idle');
        setIsListening(false);
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
      setStage('idle');
    };
    recognition.onend = () => {
      setIsListening(false);
      if (stage === 'listening') setStage('idle');
    };
    recognition.start();
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setIsListening(false);
    setStage('idle');
  };

  const handleProcess = async (text = input) => {
    if (!text.trim() || !user || !tenant) return;

    if (isWorker && looksLikeLeadForm(text)) {
      setResultMessage('Perintah dibatasi untuk peran Pekerja');
      setResultDetails('Asisten lapangan hanya melayani update progress, absensi pekerja, dan cek progress proyek.');
      setStage('error');
      return;
    }

    if (!isWorker && !looksLikeLeadForm(text)) {
      if (/\b(buat|buatkan)\s+estimasi\b/i.test(text)) {
        leadTargetHintRef.current = 'estimation';
        setResultMessage('Siap — tempel form lead konsultasi untuk buat estimasi baru.');
        setResultDetails('Contoh: Nama, WhatsApp, Kota, Kebutuhan, Ukuran, Budget, Catatan.');
        setStage('success');
        return;
      }
      if (/\b(buat|buatkan)\s+(proyek|project)\b/i.test(text)) {
        leadTargetHintRef.current = 'project';
        setResultMessage('Siap — tempel form lead konsultasi untuk buat proyek baru.');
        setResultDetails('Contoh: Nama, WhatsApp, Kota, Kebutuhan, Ukuran, Budget, Catatan.');
        setStage('success');
        return;
      }
    }

    setStage('processing');
    setInput(text);
    setTagOpen(null);
    setWriteSuggest([]);
    setPipelineStage('memory');

    const result = await runNeverFailPipeline(
      text,
      pipelineContext(),
      taggables,
      s => setPipelineStage(s),
    );
    setLearnText(result.preprocessed.parseText);

    if (result.intent === 'unknown') {
      setBatchMode(false);
      setBatchLines([]);
      setOrigParse({
        intent: 'unknown',
        params: result.params,
        confidence: result.confidence,
        raw: result.raw,
        source: result.source,
        reasoning: result.reasoning,
        layer: result.layer,
      });
      setResultMessage('Perintah tidak dipahami atau AI sedang tidak tersedia');
      setResultDetails(
        result.reasoning ||
          'Perintah belum dikenali sebagai transaksi proyek. Silakan ubah perintah atau pilih jenis pencatatan manual di bawah.',
      );
      setStage('error');
      return;
    }

    if (isWorker && !isWorkerAllowedIntent(result.intent)) {
      setOrigParse(null);
      setResultMessage('Perintah dibatasi untuk peran Pekerja');
      setResultDetails('Asisten lapangan hanya melayani update progress, absensi pekerja, dan cek progress proyek.');
      setStage('error');
      return;
    }

    populateForm({
      intent: result.intent,
      params: result.params,
      confidence: result.confidence,
      raw: result.raw,
      source: result.source,
      memoryId: result.memoryId,
      memoryHitCount: result.memoryHitCount,
      provider: result.provider,
      reasoning: result.reasoning,
      layer: result.layer,
    });
    setStage('confirm');
  };

  const handleFixWithAI = async () => {
    if (!input.trim()) return;
    setStage('processing');
    setPipelineStage('ai');
    const aiResult = await aiParseCommand(input, pipelineContext());
    if (aiResult.intent === 'unknown') {
      setBatchMode(false);
      setBatchLines([]);
      setOrigParse(aiResult);
      setResultMessage('Perintah tidak dipahami atau AI sedang tidak tersedia');
      setResultDetails(
        aiResult.reasoning ||
          'AI belum dapat mengenali perintah ini. Silakan ubah perintah atau pilih pencatatan manual di bawah.',
      );
      setStage('error');
      return;
    }
    if (isWorker && !isWorkerAllowedIntent(aiResult.intent)) {
      setOrigParse(null);
      setResultMessage('Perintah dibatasi untuk peran Pekerja');
      setResultDetails('Asisten lapangan hanya melayani update progress, absensi pekerja, dan cek progress proyek.');
      setStage('error');
      return;
    }
    populateForm(aiResult);
    setEdited(false);
    setStage('confirm');
  };

  const openManualForm = (intentOverride?: string) => {
    const defaultIntent =
      intentOverride && (!isWorker || isWorkerAllowedIntent(intentOverride))
        ? intentOverride
        : isWorker
          ? 'update_progress'
          : 'record_cost';
    setBatchMode(false);
    setBatchLines([]);
    setForm({
      intent: defaultIntent,
      data: defaultFieldsForIntent(defaultIntent),
      projectName: activeProject?.name || '',
    });
    setOrigParse({ intent: defaultIntent, params: {}, confidence: 1, raw: input, source: 'fallback' });
    setEdited(true);
    setStage('confirm');
  };

  const handleEditCommand = () => {
    setStage('idle');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const updateField = (key: string, value: string) => {
    setForm(prev => {
      const data = { ...prev.data, [key]: value };
      // Keep total in sync when editing qty / unit price for cost entries.
      if ((key === 'qty' || key === 'unitPrice') && prev.intent === 'record_cost') {
        const qty = Number(key === 'qty' ? value : data.qty);
        const unitPrice = Number(key === 'unitPrice' ? value : data.unitPrice);
        if (!Number.isNaN(qty) && !Number.isNaN(unitPrice) && qty && unitPrice) {
          data.total = qty * unitPrice;
        }
      }
      return { ...prev, data };
    });
    setEdited(true);
  };

  const formToParams = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form.data)) {
      if (v === '' || v == null) continue;
      out[k] = NUMBER_FIELDS.has(k) ? Number(v) : v;
    }
    if (form.projectName) out.projectName = form.projectName;
    return finalizeParams(out);
  };

  const handleExecute = async () => {
    if (!user || !tenant || !form.intent || form.intent === 'unknown') return;
    if (isWorker && !isWorkerAllowedIntent(form.intent)) {
      setResultMessage('Perintah dibatasi untuk peran Pekerja');
      setResultDetails('Asisten lapangan hanya melayani update progress, absensi pekerja, dan cek progress proyek.');
      setStage('error');
      return;
    }
    if (isDemo) {
      setResultMessage(`Simulasi Mode Demo: ${intentLabel(form.intent)}`);
      setResultDetails('Mode demo tidak menyimpan perubahan ke database.');
      setStage('success');
      return;
    }
    setStage('processing');

    const finalParams = batchMode && form.intent === 'record_cost_batch'
      ? (batchResult?.groups?.length || batchResult?.orgGroups?.length
        ? {
          groups: batchResult?.groups || [],
          orgGroups: batchResult?.orgGroups || [],
        }
        : { items: batchLines })
      : formToParams();
    const parsed = {
      intent: form.intent,
      params: finalParams,
      confidence: 0.95,
      raw: input,
    };

    const target =
      projects.find(p => p.name === form.projectName) || activeProject || null;

    try {
      const workItems = target ? await loadWorkItems(target.id) : [];

      const result = await executeIntent(parsed, {
        userId: user.id,
        orgId: tenant.id,
        projects,
        currentProject: target,
        workItems,
        onNavigate: path => navigate(path),
        onRefreshProjects: refreshData,
        loadWorkItemsForProject: loadWorkItems,
      });

      const wasCorrected = edited;
      const executionMeta = {
        source: origParse?.source,
        layer: origParse?.layer,
        reasoning: origParse?.reasoning,
        wasEdited: wasCorrected,
      };

      // Learning: persist corrections / reinforce so the parser improves over time.
      if (result.success && form.intent !== 'unknown') {
        if (wasCorrected || origParse?.source === 'ai' || origParse?.source === 'fallback') {
          await recordCorrection({
            orgId: tenant.id,
            userId: user.id,
            rawInput: learnText || input,
            intent: form.intent,
            params: finalParams,
            source: wasCorrected ? 'user' : 'ai',
          }).catch(() => {});
        } else if (
          origParse?.source === 'memory' &&
          origParse.memoryId &&
          !wasCorrected
        ) {
          await reinforceMemory(origParse.memoryId, origParse.memoryHitCount ?? 0).catch(() => {});
        }
        if (form.intent === 'record_cost_batch' && batchResult?.resolutions?.length) {
          for (const { mentionedName, resolution } of batchResult.resolutions) {
            await learnFromProjectResolution(
              mentionedName,
              resolution,
              tenant.id,
              user.id,
            ).catch(() => {});
          }
        }
      }

      await logCommand({
        userId: user.id,
        orgId: tenant.id,
        inputType: isListening ? 'voice' : 'text',
        rawInput: input,
        parsedIntent: parsed.intent,
        parsedParams: finalParams,
        confidence: origParse?.confidence ?? parsed.confidence,
        executionStatus: result.success ? 'executed' : 'failed',
        errorMessage: result.success ? undefined : result.message,
        executionResult: executionMeta,
        wasCorrected,
        correctionData: wasCorrected
          ? { before: origParse?.params, after: finalParams }
          : undefined,
      });

      if (result.navigateTo) navigate(result.navigateTo);
      if (result.refreshProjects) await refreshData();
      if (result.success && form.intent === 'create_lead') {
        leadTargetHintRef.current = undefined;
      }

      setResultMessage(result.message);
      setResultDetails(result.details || '');
      setStage(result.success ? 'success' : 'error');
    } catch (e) {
      setResultMessage('Gagal mengeksekusi perintah');
      setResultDetails(e instanceof Error ? e.message : String(e));
      setStage('error');
    }
  };

  const handleReset = () => {
    setStage('idle');
    setInput('');
    setForm({ intent: '', data: {}, projectName: '' });
    setOrigParse(null);
    setEdited(false);
    setTranscript('');
    setTagOpen(null);
    setResolvedTags([]);
    setWriteSuggest([]);
    setLearnText('');
    setBatchMode(false);
    setBatchLines([]);
    setBatchCanSave(false);
    setBatchResult(null);
    setRecentProjectId(null);
    leadTargetHintRef.current = undefined;
  };

  const sourceBadge = (() => {
    if (!origParse?.source) return 'Aturan';
    const label = SOURCE_LABELS[origParse.source] || 'Aturan';
    if (origParse.source === 'ai' && origParse.provider) return `${label} · ${origParse.provider}`;
    return label;
  })();

  const confidencePct = origParse ? Math.round(origParse.confidence * 100) : null;
  const lowConfidence = origParse != null && origParse.confidence < 0.7;

  const renderFieldInput = (key: string, value: string | number) => {
    const strVal = value === 0 ? '0' : String(value ?? '');

    if (key === 'workItem' && workItemOptions.length > 0) {
      return (
        <select
          value={strVal}
          onChange={e => updateField(key, e.target.value)}
          className="text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1 max-w-[60%] focus:border-emerald-400 outline-none"
        >
          <option value="">— pilih —</option>
          {!workItemOptions.includes(strVal) && strVal && <option value={strVal}>{strVal}</option>}
          {workItemOptions.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }

    return (
      <input
        type={NUMBER_FIELDS.has(key) ? 'number' : 'text'}
        value={strVal}
        list={key === 'item' && rapOptions.length ? 'rap-options' : undefined}
        onChange={e => updateField(key, e.target.value)}
        className="text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1 text-right max-w-[60%] focus:border-emerald-400 outline-none"
      />
    );
  };

  return (
    <>
      {!isWorker && !forceQuickMode && (
        <div className={managerMode ? 'contents' : 'hidden'} aria-hidden={!managerMode}>
          <ManagerWorkspaceModal
            onClose={() => setCommandModalOpen(false)}
            onSwitchToQuick={() => {
              try {
                localStorage.setItem('froyek_ai_mode', 'quick');
                localStorage.setItem('monefyi_ai_mode', 'quick');
              } catch { /* ignore */ }
              setManagerMode(false);
            }}
          />
        </div>
      )}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        aria-hidden={!isWorker && !forceQuickMode && managerMode}
        className={`${!isWorker && !forceQuickMode && managerMode ? 'hidden' : 'flex'} fixed inset-0 bg-black/50 backdrop-blur-sm z-[95] items-end sm:items-center justify-center p-0 sm:p-4`}
        onClick={(e) => { if (e.target === e.currentTarget) setCommandModalOpen(false); }}
      >
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 300 }}
        className={`bg-white w-full rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col ${
          stage === 'confirm' && batchMode ? 'sm:max-w-5xl' : 'sm:max-w-lg'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center shadow-md">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="font-black text-slate-900 text-sm">Froyek Assistant (Input Cepat)</div>
              <div className="text-xs text-slate-600">
                Konteks: <span className="text-emerald-600 font-medium">{activeProject?.name || 'Umum'}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!isWorker && (
              <button
                type="button"
                onClick={() => {
                  if (onSwitchToChat) {
                    onSwitchToChat();
                    return;
                  }
                  try {
                    localStorage.setItem('froyek_ai_mode', 'manager');
                    localStorage.setItem('monefyi_ai_mode', 'manager');
                  } catch { /* ignore */ }
                  setManagerMode(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-100 transition-colors"
              >
                Chat AI
              </button>
            )}
            <button
              onClick={() => setCommandModalOpen(false)}
              className="p-2 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 min-h-0">
          <AnimatePresence mode="wait">
            {/* IDLE / INPUT */}
            {stage === 'idle' && (
              <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <div className="relative mb-2">
                  <div className="flex items-start gap-2 bg-slate-50 border-2 border-slate-200 focus-within:border-emerald-400 rounded-2xl px-4 py-3 transition-colors">
                    <MessageSquare className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                    <textarea
                      ref={inputRef}
                      value={input}
                      rows={input.includes('\n') ? 6 : 2}
                      onChange={e => handleInputChange(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                          setTagOpen(null);
                          handleProcess();
                        }
                      }}
                      placeholder="Ketik perintah atau paste WhatsApp (Duit keluar)… #proyek #rap"
                      className="flex-1 bg-transparent outline-none text-sm text-slate-800 placeholder-slate-400 resize-y min-h-[2.5rem]"
                    />
                    <button
                      onClick={isListening ? stopListening : startListening}
                      className={`p-1.5 rounded-xl transition-colors ${isListening ? 'bg-rose-100 text-rose-600' : 'hover:bg-emerald-100 text-slate-600 hover:text-emerald-600'}`}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                    {input && (
                      <button
                        onClick={() => handleProcess()}
                        className="p-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Tag autocomplete dropdown */}
                  {tagOpen && (
                    <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                      {tagOpen.matches.map((m, i) => (
                        <button
                          key={`${m.type}-${m.name}-${i}`}
                          onClick={() => chooseTag(m)}
                          className="w-full flex items-center gap-2 px-3 py-2 hover:bg-emerald-50 text-left"
                        >
                          <Hash className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="text-sm text-slate-700 truncate">
                            {m.name}
                            {m.type === 'work_item' && m.progressPct != null && (
                              <span className="text-slate-600 font-normal"> · {m.progressPct}%</span>
                            )}
                          </span>
                          <span className="ml-auto text-[10px] uppercase tracking-wide text-slate-600">{tagTypeLabel(m.type)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Resolved tag chips */}
                {resolvedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {resolvedTags.map((t, i) => (
                      <span
                        key={i}
                        className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${t.matched ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}
                      >
                        <Hash className="w-3 h-3" />{t.name || t.key}
                      </span>
                    ))}
                  </div>
                )}

                {/* Writing suggestions */}
                {writeSuggest.length > 0 && (
                  <div className="mb-4 space-y-1">
                    {writeSuggest.map((s, i) => (
                      <button
                        key={i}
                        onClick={() => { handleInputChange(s); inputRef.current?.focus(); }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 transition-colors text-left"
                      >
                        <PencilLine className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="text-xs text-emerald-700 truncate">{s}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Next-action recommendations */}
                {nextActions.length > 0 && (
                  <div className="mb-5">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-500" /> Rekomendasi Berikutnya
                    </p>
                    <div className="space-y-2">
                      {nextActions.map(rec => (
                        <button
                          key={rec.id}
                          onClick={() => handleProcess(rec.command)}
                          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-gradient-to-r from-emerald-50 to-emerald-50 hover:from-emerald-100 hover:to-emerald-100 transition-colors text-left group"
                        >
                          {rec.type === 'cost'
                            ? <ShoppingCart className="w-4 h-4 text-emerald-500 shrink-0" />
                            : <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />}
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-slate-700 truncate">{rec.label}</div>
                            {rec.detail && <div className="text-[11px] text-slate-600 truncate">{rec.detail}</div>}
                          </div>
                          <Send className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-500 shrink-0 transition-colors" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quick Commands */}
                <div className="mb-5">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Perintah Cepat</p>
                  <div className={`grid ${isWorker ? 'grid-cols-2' : 'grid-cols-3'} gap-2`}>
                    {visibleQuickCommands.map((cmd, i) => (
                      <button
                        key={i}
                        onClick={() => handleProcess(cmd.template)}
                        className={`flex flex-col items-center gap-1.5 p-3 rounded-xl ${cmd.color} hover:opacity-80 transition-opacity`}
                      >
                        <cmd.icon className="w-5 h-5" />
                        <span className="text-xs font-semibold">{cmd.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Frequently used (from history signatures) */}
                {histRecs.length > 0 && (
                  <div className="mb-5">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Sering Dilakukan</p>
                    <div className="flex flex-wrap gap-2">
                      {histRecs.map(rec => (
                        <button
                          key={rec.id}
                          onClick={() => handleProcess(rec.command)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-700 text-xs font-medium transition-colors"
                          title={rec.detail}
                        >
                          {rec.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* History */}
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Riwayat</p>
                  <div className="space-y-2">
                    {history.slice(0, 5).map((h, i) => (
                      <button
                        key={i}
                        onClick={() => { handleInputChange(h); inputRef.current?.focus(); }}
                        className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors text-left group"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        <span className="text-sm text-slate-600 truncate">{h}</span>
                        <Send className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-500 ml-auto shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* LISTENING */}
            {stage === 'listening' && (
              <motion.div key="listening" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-center py-8">
                <div className="flex justify-center items-end gap-1.5 h-12 mb-6">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="waveform-bar" style={{ animationDelay: `${i * 0.1}s` }} />
                  ))}
                </div>
                <p className="text-lg font-bold text-slate-800 mb-2">Mendengarkan...</p>
                {transcript && <p className="text-sm text-slate-500 italic">"{transcript}"</p>}
                <button onClick={stopListening} className="mt-6 px-6 py-2.5 bg-rose-100 text-rose-700 rounded-xl text-sm font-medium hover:bg-rose-200 transition-colors">
                  Stop
                </button>
              </motion.div>
            )}

            {/* PROCESSING */}
            {stage === 'processing' && (
              <motion.div key="processing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-10 text-center">
                <div className="w-12 h-12 border-3 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mb-4" />
                <p className="font-bold text-slate-800 mb-2">Memproses perintah...</p>
                <div className="space-y-1.5">
                  {[
                    { key: 'memory' as PipelineStage, label: 'Memori Tim' },
                    { key: 'rule' as PipelineStage, label: 'Aturan Parser' },
                    { key: 'fuzzy' as PipelineStage, label: 'Memori Fuzzy' },
                    { key: 'ai' as PipelineStage, label: 'AI Multi-Provider' },
                  ].map(l => {
                    const done = STAGE_ORDER[pipelineStage] >= STAGE_ORDER[l.key];
                    return (
                      <div key={l.key} className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg ${done ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-50 text-slate-600'}`}>
                        <div className={`w-1.5 h-1.5 rounded-full ${done ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                        {l.label}
                        {done && pipelineStage === l.key && <span className="ml-auto animate-pulse">...</span>}
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* CONFIRM (editable) */}
            {stage === 'confirm' && (
              <motion.div key="confirm" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div className="flex items-center gap-2 mb-4 flex-wrap">
                  <div className="w-6 h-6 rounded-full bg-emerald-100 flex items-center justify-center">
                    <PencilLine className="w-3 h-3 text-emerald-600" />
                  </div>
                  <span className="text-sm font-bold text-slate-800">Konfirmasi &amp; Koreksi</span>
                  <div className="ml-auto flex items-center gap-1.5 flex-wrap">
                    {confidencePct != null && (
                      <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${lowConfidence ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                        {confidencePct}% yakin
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full font-medium">
                      <Brain className="w-3 h-3" /> {sourceBadge}
                    </span>
                  </div>
                </div>

                {lowConfidence && (
                  <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-xl mb-4 text-xs text-amber-800">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Sistem kurang yakin dengan interpretasi ini. Periksa field di bawah sebelum mencatat.</span>
                  </div>
                )}

                {origParse?.reasoning && (
                  <div className="px-3 py-2.5 bg-blue-50 border border-blue-100 rounded-xl mb-4 text-xs text-blue-800">
                    <span className="font-semibold block mb-0.5">Penjelasan AI</span>
                    {origParse.reasoning}
                  </div>
                )}

                <datalist id="rap-options">
                  {rapOptions.map(o => <option key={o} value={o} />)}
                </datalist>

                <div className="bg-slate-50 rounded-2xl p-4 mb-4 border border-slate-200 space-y-3">
                  {/* Intent selector */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">Jenis Perintah</span>
                    <select
                      value={form.intent}
                      onChange={e => {
                        const nextIntent = e.target.value;
                        setForm(p => ({
                          ...p,
                          intent: nextIntent,
                          data: defaultFieldsForIntent(nextIntent, p.data),
                        }));
                        setEdited(true);
                      }}
                      className="text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1 focus:border-emerald-400 outline-none"
                    >
                      {!visibleIntentOptions.some(o => o.value === form.intent) && form.intent && (!isWorker || isWorkerAllowedIntent(form.intent)) && (
                        <option value={form.intent}>{intentLabel(form.intent)}</option>
                      )}
                      {visibleIntentOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>

                  {/* Target project selector (non-batch only) */}
                  {!batchMode && (
                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="text-xs text-slate-500">Proyek Tujuan</span>
                      <select
                        value={form.projectName}
                        onChange={e => { setForm(p => ({ ...p, projectName: e.target.value })); setEdited(true); }}
                        className="text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2 py-1 max-w-[60%] focus:border-emerald-400 outline-none"
                      >
                        <option value="">— umum —</option>
                        {projects.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                      </select>
                    </div>
                  )}

                  {/* Editable params */}
                  {!batchMode && Object.entries(form.data)
                    .filter(([key]) => !HIDDEN_FIELDS.has(key))
                    .map(([key, val]) => (
                      <div key={key} className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <span className="text-xs text-slate-500 capitalize">{FIELD_LABELS[key] || key.replace(/_/g, ' ')}</span>
                        {renderFieldInput(key, val)}
                      </div>
                    ))}
                </div>

                {batchMode && batchLines.length > 0 && user && tenant && (
                  <BatchConfirmationView
                    initialItems={batchLines}
                    projects={projects}
                    aliases={aliasEntities}
                    context={batchDetectionContext}
                    orgId={tenant.id}
                    userId={user.id}
                    onItemsChange={lines => {
                      setBatchLines(lines);
                      setEdited(true);
                    }}
                    onReadyChange={setBatchCanSave}
                    onBuildResult={setBatchResult}
                    onProjectCreated={addProject}
                  />
                )}

              </motion.div>
            )}

            {/* SUCCESS */}
            {stage === 'success' && (
              <motion.div key="success" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="text-center py-6">
                <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle className="w-8 h-8 text-emerald-600" />
                </div>
                <p className="text-lg font-black text-slate-900 mb-1">Berhasil!</p>
                <p className="text-sm text-slate-500 mb-2">{resultMessage}</p>
                {resultDetails && <p className="text-xs text-slate-600 mb-6">{resultDetails}</p>}

                <div className="flex gap-3">
                  <button onClick={handleReset} className="flex-1 py-3 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors">
                    Catat Lagi
                  </button>
                  <button onClick={() => setCommandModalOpen(false)} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors">
                    Selesai
                  </button>
                </div>
              </motion.div>
            )}

            {/* ERROR / CLARIFICATION */}
            {stage === 'error' && (
              <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-center py-6">
                <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-4">
                  <AlertCircle className="w-8 h-8 text-amber-600" />
                </div>
                <p className="text-lg font-bold text-slate-800 mb-2">{resultMessage || 'Perintah tidak dipahami'}</p>
                <p className="text-sm text-slate-600 mb-4">{resultDetails || 'Coba ulangi dengan lebih spesifik.'}</p>
                {origParse?.intent === 'unknown' ? (
                  <>
                    <p className="text-xs text-slate-500 mb-5">
                      {isWorker
                        ? 'Contoh: "update progress pondasi 75%" atau "hari ini hadir 8 orang"'
                        : 'Pilih aksi manual yang ingin dicatat atau perbaiki kalimat perintah Anda:'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {isWorker ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openManualForm('update_progress')}
                            className="py-3 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5"
                          >
                            <BarChart3 className="w-4 h-4" /> Update Progress
                          </button>
                          <button
                            type="button"
                            onClick={() => openManualForm('add_worker_log')}
                            className="py-3 px-3 border border-emerald-200 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-100 flex items-center justify-center gap-1.5"
                          >
                            <Clock className="w-4 h-4" /> Log Pekerja
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openManualForm('record_cost')}
                            className="py-3 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5"
                          >
                            <Wallet className="w-4 h-4" /> Catat Biaya
                          </button>
                          <button
                            type="button"
                            onClick={() => openManualForm('record_income')}
                            className="py-3 px-3 border border-emerald-200 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-100 flex items-center justify-center gap-1.5"
                          >
                            <TrendingUp className="w-4 h-4" /> Catat Pemasukan
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={handleEditCommand}
                        className="py-3 px-3 border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
                      >
                        <PencilLine className="w-4 h-4" /> Ubah Perintah
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <button onClick={handleReset} className="py-3 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50">
                      Coba Lagi
                    </button>
                    <button onClick={handleEditCommand} className="py-3 border border-emerald-200 bg-emerald-50 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-100 flex items-center justify-center gap-1">
                      <PencilLine className="w-3.5 h-3.5" /> Ubah
                    </button>
                    <button onClick={() => openManualForm()} className="py-3 bg-slate-900 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1">
                      <PencilLine className="w-3.5 h-3.5" /> Manual
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {stage === 'confirm' && form.intent !== 'unknown' && (
          <div className="shrink-0 border-t border-slate-100 bg-white px-5 py-3 space-y-3">
            {batchMode && !batchCanSave && batchResult?.blockers && batchResult.blockers.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                <p className="font-bold mb-1">Tombol Catat belum aktif — selesaikan:</p>
                <ul className="space-y-0.5">
                  {batchResult.blockers.map(b => (
                    <li key={b.id}>• {b.message}</li>
                  ))}
                </ul>
              </div>
            )}
            {edited && (
              <div className="flex items-center gap-2 px-3 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700">
                <Brain className="w-4 h-4 shrink-0" />
                Koreksi ini akan dipelajari agar perintah serupa lebih akurat untuk tim.
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={handleFixWithAI} className="flex-1 py-2.5 border border-emerald-200 bg-emerald-50 rounded-xl text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center justify-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5" /> Perbaiki dgn AI
              </button>
            </div>
            <div className="flex gap-3">
              <button onClick={handleReset} className="flex-1 py-3 border border-slate-200 rounded-xl text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2">
                <X className="w-4 h-4" /> Batal
              </button>
              <button
                onClick={handleExecute}
                disabled={batchMode && !batchCanSave}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle className="w-4 h-4" />
                {batchMode ? `Catat ${batchLines.length} biaya` : 'Benar, Catat!'}
              </button>
            </div>
          </div>
        )}

        <div className="px-5 py-3 border-t border-slate-100 text-center shrink-0">
          <span className="text-xs text-slate-600">Powered by <span className="font-semibold text-emerald-500">Froyek AI</span> · Memori → Aturan → Fuzzy → AI</span>
        </div>
      </motion.div>
    </motion.div>
    </>
  );
}
