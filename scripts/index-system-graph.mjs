#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeFeatureTree } from './readinessTreeEngine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXCLUDED = /(?:^|\/)(?:node_modules|\.git|dist|\.next|coverage|\.turbo)(?:\/|$)|\.generated\.json$|(?:^|\/)(?:froyek-feature-tree|froyek-kanban-snapshot|dev-admin-report)\.json$|(?:^|\/)workflowDiagramUri\.ts$/;
const ROOTS = ['apps', 'agent-core', 'intero', 'modul-rab-arena', 'packages', 'my-supabase-project', 'docs', 'data', 'scripts', '.github'];
const SOURCE = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.sql', '.yaml', '.yml']);
const DOCS = new Set(['.md', '.mdx']);
const TEST = /(?:^|[./_-])(?:test|spec)(?:[./_-]|$)|(?:^|\/)tests?\//i;
const ROUTE = /(?:^|\/)(?:route|page|layout)\.(?:js|jsx|ts|tsx|mjs)$/;
const ATOMS = {
  '01': ['Hero scrollytelling', 'CRM/Lead + HMAC webhook', 'Auth/reset/join-by-code', 'OwnerWizard langkah 1–4', 'Entitlement Free vs Pro', 'Checkout Midtrans/Mayar/Lynk'],
  '02': ['Wizard Rumah, denah & dinding', 'Atap poligonal limasan/pelana/sandar/datar', 'Struktur sipil 3D', 'Kamera/dollhouse/cycle-pick', 'Tools Dock & ekspor', 'AI Co-Pilot Rumah', 'Kitchen layout/backsplash/kabinet', 'Mode produksi cutlist/nesting/HPP/explode', 'Compiler Furniture V1/V2/V3 + kernel CAD', 'Remote & Stdio MCP 14 tools', 'Render AI & drift lock'],
  '03': ['Solver denah Kotak/L/U/Courtyard/Hook', 'Editor Plan 2D & validasi bukaan', 'Taman/KDH & lajur udara bioklimatik', 'Tools denah zoom/layer/candidate/undo', 'Titik lampu/lux/saklar/stopkontak/MCB', 'Pipa bersih/kotor/bekas/grease trap/hujan', 'Anti double-count + baseLevel', 'Takeoff struktur pondasi sampai atap', 'Kalibrasi AHSP SE 47/2026 + IKK BPS', 'Backtest realisasi lapangan 03-R4', 'Upload RAB & korpus 03-R5'],
  '04': ['BOQ + pricelist', 'Margin/diskon/termin', 'Template PDF/kwitansi/kontrak', 'Ringkasan WhatsApp', 'Jembatan RAB↔Estimator↔3D', 'Estimator Satu Pintu/ManagerWorkspace'],
  '05': ['CRUD proyek', 'RAP vs realisasi', 'Engine CPM Gantt', 'Sub-task & log harian', 'Absensi manual/geofence/Wi-Fi', 'Matriks payroll', 'Portal pekerja', 'Push notification FCM'],
  '06': ['Buku besar double-entry', 'Kas & rekonsiliasi CSV bank', 'Pendapatan termin/PPh', 'Opex/stok/aset/prepaid', 'Tutup bulan', 'RLS Finance v2', 'Kesehatan kas'],
  '07': ['Audit RLS multi-tenant', 'Legacy JWT gate 07-R2', 'Sinkronisasi migrasi lokal vs Supabase', 'CI gates agent-eval/rab-gate/docs-gate/readiness-drift', 'Edge Function inventory'],
  '08': ['Chat Pusat /app/chat', 'Mesin jawab S0–S3 planner-ai-answer', 'Catat realisasi WA/suara', 'Mesin waktu & backup SHA-256', 'DealMemoryEnvelope & handoff lintas-domain', 'Planner agent migration/function'],
  '09': ['Koneksi Google Drive', 'Sync 150 Video Final', 'Penjadwalan 5 slot WIB', 'Vault AES-256-GCM', 'OAuth/Playwright 4 platform', 'Cron Tick', 'Env produksi & onboarding owner'],
};
const ATOM_PATHS = {
  '01': ['apps/landing/src/app/page.tsx', 'apps/landing/src/app/api/crm/lead/route.ts', 'apps/web/src/router.tsx', 'apps/web/src/pages/onboarding/OwnerWizard.tsx', 'apps/web/src/services/productEntitlements.ts', 'apps/landing/src/app/api/webhook/midtrans/route.ts'],
  '02': ['apps/studio-3d/src/components/architecture/HouseWizardModal.tsx', 'apps/studio-3d/src/architecture/roofGeometry.ts', 'apps/studio-3d/src/architecture/structuralMeshes3d.ts', 'apps/studio-3d/src/three/archPicking.ts', 'apps/studio-3d/src/components/editor/UnifiedToolDock.tsx', 'apps/studio-3d/src/components/editor/AiAssistant.tsx', 'apps/studio-3d/src/components/editor/GlobalCabinet.tsx', 'apps/studio-3d/src/production/cutlist.ts', 'apps/studio-3d/src/mcp/froyekFurnitureCompiler.ts', 'apps/studio-3d/api/mcp.ts', 'apps/studio-3d/src/render/drift.ts'],
  '03': ['modul-rab-arena/src/architecture/massingTypologies.ts', 'modul-rab-arena/src/ui/plan/PlanEditor.tsx', 'modul-rab-arena/src/architecture/openingsAndBioclimatic.ts', 'modul-rab-arena/src/ui/plan/usePlanEditor.ts', 'modul-rab-arena/src/mep/lightingAndSwitches.ts', 'modul-rab-arena/src/mep/plumbingAndHvac.ts', 'modul-rab-arena/src/engine/antiDoubleCount.test.ts', 'modul-rab-arena/src/geometry/structuralTakeoff.ts', 'modul-rab-arena/src/engine/calibration.ts', 'modul-rab-arena/scripts/backtest.ts', 'modul-rab-arena/src/ui/screens/UploadRab.tsx'],
  '04': ['apps/web/src/components/estimator/PricelistTableView.tsx', 'apps/web/src/components/estimator/detail/EstimationBillingScheduleEditor.tsx', 'apps/web/src/components/estimator/PdfPreviewModal.tsx', 'apps/web/src/components/estimator/ShareWhatsAppModal.tsx', 'apps/web/src/services/froyek3dBridge.ts', 'apps/web/src/components/estimator/manager/ManagerWorkspace.tsx'],
  '05': ['apps/web/src/pages/Projects.tsx', 'apps/web/src/services/workItemsService.ts', 'apps/web/src/components/projects/gantt/ProjectScheduleGantt.tsx', 'apps/web/src/components/projects/gantt/GanttTodoSection.tsx', 'apps/web/src/hooks/useAttendanceAutomation.ts', 'packages/domain/src/hrdPayroll.ts', 'apps/web/src/pages/WorkerDashboard.tsx', 'my-supabase-project/supabase/functions/planner-push-notify/index.ts'],
  '06': ['apps/web/src/services/financeV2/journalService.ts', 'apps/web/src/services/financeV2/bankReconciliationService.ts', 'apps/web/src/services/financeV2/revenueRecognitionService.ts', 'apps/web/src/services/financeV2/inventoryService.ts', 'apps/web/src/services/financeV2/periodCloseService.ts', 'my-supabase-project/supabase/migrations/20261220100000_p_finance_rls_hardening.sql', 'apps/web/src/services/financeV2/orphanDetectorService.ts'],
  '07': ['docs/readiness/modules/07-fondasi-data-infrastruktur.md', 'docs/migration/orch/FINAL.md', 'my-supabase-project/supabase/migrations', '.github/workflows', 'my-supabase-project/supabase/functions'],
  '08': ['apps/web/src/pages/ChatPage.tsx', 'my-supabase-project/supabase/functions/planner-ai-answer/index.ts', 'docs/readiness/modules/08-agen-manajer-otonom.md', 'apps/web/src/services/backupAuditService.ts', 'apps/web/src/services/manager/dealMemoryService.ts', 'my-supabase-project/supabase/functions/planner-agent-run/index.ts'],
  '09': ['apps/landing/src/app/admin/konten-sosmed/page.tsx', 'apps/landing/src/lib/content-hub/googleDriveClient.ts', 'apps/landing/src/lib/content-hub/jakartaTime.ts', 'apps/landing/src/lib/content-hub/vaultCrypto.ts', 'mcp/froyek-content-mcp/src/playwrightStudio.ts', 'apps/landing/src/app/api/cron/content-tick/route.ts', 'docs/readiness/modules/09-konten-admin-mcp.md'],
};
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const unique = (values) => [...new Set(values)].filter(Boolean).sort(cmp);
const rel = (root, file) => path.relative(root, file).split(path.sep).join('/');
function excluded(file) { return EXCLUDED.test(file); }
function walk(root, dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const stat = fs.statSync(dir);
  if (stat.isFile()) { const file = rel(root, dir); if (!excluded(file)) out.push(file); return out; }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => cmp(a.name, b.name))) {
    const file = path.join(dir, entry.name); if (!excluded(rel(root, file))) entry.isDirectory() ? walk(root, file, out) : out.push(rel(root, file));
  }
  return out;
}
const exists = (root, file) => fs.existsSync(path.join(root, file)) && !excluded(file);
const filesFor = (root, paths) => unique(paths.flatMap((item) => walk(root, path.join(root, item))));
function routePath(file) {
  const app = file.match(/(?:^|\/)src\/app\/(.*)$/) || file.match(/(?:^|\/)app\/(.*)$/);
  const pages = file.match(/(?:^|\/)src\/pages\/(.*)$/) || file.match(/(?:^|\/)pages\/(.*)$/);
  if (app) return `/${app[1].replace(/\/(?:page|route|layout)\..*$/, '').replace(/^(?:page|route|layout)\..*$/, '').split('/').filter(Boolean).filter((x) => !/^\(.*\)$/.test(x)).map((x) => x.startsWith('[') ? `:${x.slice(1, -1)}` : x).join('/')}` || '/';
  return pages ? `/${pages[1].replace(/\.[^.]+$/, '').replace(/\/index$/, '')}` : null;
}
function visit(node, moduleCode, map) { map.set(node.id, { ...node, moduleCode }); for (const child of node.children || []) visit(child, moduleCode, map); }
function treeWithScore(root) { return JSON.parse(fs.readFileSync(path.join(root, 'data/readiness/froyek-feature-tree.json'), 'utf8')); }
export function expandedTree(root) {
  const tree = treeWithScore(root);
  if (tree.title !== 'Froyek Feature Tree Track A') return tree;
  for (const domain of tree.domains || []) {
    const code = domain.moduleCode || domain.id.slice(0, 2); const old = domain.children?.[0]?.children?.[0]?.children?.[0]?.children || [];
    const prior = new Map(old.map((node) => [node.name, node]));
    const atoms = (ATOMS[code] || []).map((name, i) => {
      const sourcePath = ATOM_PATHS[code]?.[i] || domain.codePaths?.[0] || 'MISSING';
      const docPath = domain.docPaths?.[0] || 'MISSING';
      const sourceStatus = exists(root, sourcePath) ? 'LOKAL_BELUM_DEPLOY' : 'BROKEN_MAPPING';
      const docStatus = exists(root, docPath) ? 'TERHUBUNG_PENUH' : 'BROKEN_MAPPING';
      return { ...(prior.get(name) || {}), id: `${code}.mvp.${String(i + 1).padStart(2, '0')}`, level: 'L4', name, scoreFromLedger: true, mvpRequired: true, mvpStatus: domain.stage === 'live' ? 'live' : 'local_tested', evidence: [{ kind: 'source', path: sourcePath, status: sourceStatus }, { kind: 'doc', path: docPath, status: docStatus }], docPaths: [docPath], codePaths: [sourcePath] };
    });
    domain.children = [{ id: `${code}.capability`, level: 'L1', name: `${domain.name} MVP capabilities`, children: [{ id: `${code}.workflow`, level: 'L2', name: `${domain.name} MVP workflow`, children: [{ id: `${code}.surface`, level: 'L3', name: 'Named implementation surfaces', children: atoms }] }] }];
  }
  return tree;
}
export function buildIndex(root = ROOT) {
  const ledger = JSON.parse(fs.readFileSync(path.join(root, 'data/readiness/froyek-readiness.json'), 'utf8'));
  const tree = expandedTree(root); const all = filesFor(root, ROOTS); const nodeMap = new Map();
  for (const domain of tree.domains || []) visit(domain, domain.moduleCode || domain.id.slice(0, 2), nodeMap);
  const evidenceMappings = []; const documentMappings = [];
  const modules = (ledger.modules || []).map((module) => {
    const roots = unique(module.repoPaths || []); const files = filesFor(root, roots); const source = files.filter((f) => SOURCE.has(path.extname(f).toLowerCase()));
    const routes = source.filter((f) => ROUTE.test(f) || /(?:^|\/)pages\//.test(f)); const tests = files.filter((f) => TEST.test(f));
    const connections = source.filter((f) => /(?:bridge|service|adapter|integration|contract|router|repository|client|sync|event|rpc)/i.test(path.basename(f)));
    const migrations = files.filter((f) => /(?:migrations?|\.sql$)/i.test(f)); const functions = files.filter((f) => /supabase\/functions\//.test(f));
    const routeEntries = routes.map((file) => ({ path: routePath(file), file })).filter((x) => x.path).sort((a, b) => cmp(`${a.path}:${a.file}`, `${b.path}:${b.file}`));
    const declaredDocs = unique([module.docPath, ...(module.relatedDocs || []), ...(module.contextualDocs || []).map((d) => d.path)]);
    const atoms = [...nodeMap.values()].filter((n) => n.moduleCode === module.code && n.level === 'L4');
    for (const atom of atoms) for (const evidence of atom.evidence || []) if (evidence.path) evidenceMappings.push({ moduleId: module.id, nodeId: atom.id, kind: evidence.kind, path: evidence.path, declaredStatus: evidence.status, present: exists(root, evidence.path), matchedFiles: exists(root, evidence.path) ? filesFor(root, [evidence.path]) : [] });
    const moduleEvidence = evidenceMappings.filter((x) => x.moduleId === module.id);
    for (const doc of declaredDocs) documentMappings.push({ path: doc, moduleId: module.id, featureNodeIds: unique([...atoms.filter((n) => (n.docPaths || []).includes(doc)).map((n) => n.id), ...moduleEvidence.filter((x) => x.kind === 'doc' && x.path === doc).map((x) => x.nodeId)]), present: exists(root, doc), includedInIndex: exists(root, doc) });
    const domain = tree.domains?.find((x) => (x.moduleCode || x.id.slice(0, 2)) === module.code);
    return { id: module.id, code: module.code, name: module.name, treeNodeId: domain?.id || null, roots, counts: { files: files.length, source: source.length, routes: routes.length, connections: connections.length, documents: declaredDocs.filter((x) => exists(root, x)).length, tests: tests.length, migrations: migrations.length, edgeFunctions: functions.length }, mappings: { evidenceCount: moduleEvidence.length, missingEvidencePaths: unique(moduleEvidence.filter((x) => !x.present).map((x) => x.path)), missingDocumentPaths: declaredDocs.filter((x) => !exists(root, x)) }, paths: { files, source, routes, routeEntries, connections, documents: declaredDocs.filter((x) => exists(root, x)), edgeFunctions: functions, tests, migrations } };
  });
  const byId = new Map(modules.map((x) => [x.id, x]));
  const routes = modules.flatMap((m) => m.paths.routeEntries.map((r) => ({ ...r, moduleId: m.id, guard: /(?:ProtectedRoute|AuthOnlyRoute|AdminRoute|RabGuard|PlannerModuleGuard)/i.test(fs.readFileSync(path.join(root, r.file), 'utf8')) ? 'source-visible' : 'none-detected', status: m.paths.tests.length ? 'LOKAL_BELUM_DEPLOY' : 'PARSIAL' }))).sort((a, b) => cmp(`${a.path}:${a.file}`, `${b.path}:${b.file}`));
  const tableDefinitions = new Map();
  for (const file of all.filter(f => /\/migrations\/[^/]+\.sql$/i.test(f))) {
    const sql = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [, name] of sql.matchAll(/^\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\s*\.\s*)?"?((?:planner|admin)_[a-z0-9_]+)"?(?=\s|\()/gim)) {
      const table = name.toLowerCase();
      if (!tableDefinitions.has(table)) tableDefinitions.set(table, new Set());
      tableDefinitions.get(table).add(file);
    }
  }
  const relations = (ledger.relations || []).map((r) => {
    const from = byId.get(r.from); const to = byId.get(r.to);
    const paths = unique([...(from?.paths.connections || []), ...(to?.paths.connections || [])]);
    const missing = [!from && r.from, !to && r.to].filter(Boolean);
    const tokens = unique(`${r.protocol || ''} ${r.label || ''}`.match(/[A-Za-z][A-Za-z0-9_./-]*\.(?:tsx?|jsx?|mjs|sql|json)\b/g) || []);
    const missingPaths = tokens.filter(x => !exists(root, x) && (x.includes('/') || !all.some(f => path.basename(f) === x)));
    const tables = unique(r.protocol?.match(/\b(?:planner|admin)_[a-z0-9_]+\b/g) || []);
    const definitions = tables.flatMap(table => [...(tableDefinitions.get(table) || [])].map(path => ({ table, path })));
    const status = missing.length || missingPaths.length || !paths.length ? 'BROKEN_MAPPING' : 'PARSIAL';
    return { id: r.id, from: r.from, to: r.to, kind: r.kind, label: r.label, protocol: r.protocol, status,
      verification: 'UNVERIFIED_DECLARED_RELATION', runtimeClaim: false, codePaths: paths,
      missingEndpoints: missing, missingDeclaredPaths: missingPaths, tableDefinitions: definitions };
  }).sort((a, b) => cmp(a.id, b.id));
  const docs = all.filter((x) => DOCS.has(path.extname(x).toLowerCase())); const tests = all.filter((x) => TEST.test(x)); const migrations = all.filter((x) => /(?:migrations?|\.sql$)/i.test(x)); const functions = all.filter((x) => /supabase\/functions\//.test(x));
  return { schemaVersion: 1, generatedBy: 'scripts/index-system-graph.mjs', evidencePolicy: { local: 'filesystem presence only', live: 'not re-probed', unverified: 'runtime/deploy not claimed' }, exclusions: ['**/*.generated.json', '**/workflowDiagramUri.ts'], roots: ROOTS, counts: { files: all.length, documents: docs.length, tests: tests.length, migrations: migrations.length, edgeFunctions: functions.length }, paths: { documents: docs, tests, migrations, edgeFunctions: functions }, routes, edges: relations.map((r) => ({ id: `declared:${r.id}`, from: r.from, to: r.to, kind: r.kind, status: r.status, evidencePaths: r.codePaths, runtimeClaim: false })), documents: docs.map((p) => ({ path: p, moduleIds: unique(documentMappings.filter((x) => x.path === p).map((x) => x.moduleId)), featureNodeIds: unique(documentMappings.filter((x) => x.path === p).flatMap((x) => x.featureNodeIds)), status: documentMappings.some((x) => x.path === p) ? 'MAPPED' : 'UNMAPPED' })), evidenceIndex: { tests: tests.map((path) => ({ path, kind: 'test' })), migrations: migrations.map((path) => ({ path, kind: 'migration' })), functions: functions.map((path) => ({ path, kind: 'edge-function' })) }, relations, brokenConnections: relations.filter((x) => x.status === 'BROKEN_MAPPING'), trackedRecommendations: relations.filter((x) => x.status === 'PARSIAL'), evidenceMappings, documentMappings, modules };
}
function canonical(x) { return `${JSON.stringify(x, null, 2)}\n`; }
export function generate(root = ROOT, check = false) { const indexFile = path.join(root, 'data/readiness/froyek-system-index.generated.json'); const treeFile = path.join(root, 'data/readiness/froyek-feature-tree.json'); const index = buildIndex(root); const tree = expandedTree(root); computeFeatureTree(tree, JSON.parse(fs.readFileSync(path.join(root, 'data/readiness/froyek-readiness.json'), 'utf8'))); if (check) { if (fs.readFileSync(indexFile, 'utf8') !== canonical(index) || fs.readFileSync(treeFile, 'utf8') !== canonical(tree)) throw new Error('CHECK_FAILED: generated artifacts are not canonical'); } else { fs.writeFileSync(indexFile, canonical(index)); fs.writeFileSync(treeFile, canonical(tree)); } return { index, tree }; }
if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) { const check = process.argv.includes('--check'); const result = generate(ROOT, check); console.log(check ? 'SYSTEM_GRAPH_CHECK_OK' : `SYSTEM_GRAPH_WRITE_OK: ${result.index.counts.files} files`); }
