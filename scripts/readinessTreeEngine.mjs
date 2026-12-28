const RUBRIC_KEYS = ['stabilitas', 'akurasiData', 'kelengkapanFitur', 'keamananDeploy', 'pengujianOtomatis'];
const TECHNICAL_LAYERS = ['frontend', 'backend', 'database', 'systemInfra', 'testing'];
const DEFAULT_STAGE_CAPS = { plan: 25, local_tested: 68, staging: 84, mvp_ready: 95, live: 100 };
const LAYER_RUBRIC = {
  frontend: 'kelengkapanFitur',
  backend: 'stabilitas',
  database: 'akurasiData',
  systemInfra: 'keamananDeploy',
  testing: 'pengujianOtomatis',
};

export function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

export function blockerCap(blockers = []) {
  const critical = blockers.filter((blocker) => blocker.severity === 'KRITIS' && blocker.closed !== true).length;
  if (critical >= 2) return { score: 52, reason: `${critical} blocker KRITIS terbuka` };
  if (critical === 1) return { score: 74, reason: '1 blocker KRITIS terbuka' };
  return { score: 100, reason: null };
}

function inheritedBlockers(node, inherited) {
  return [...new Map([...(inherited || []), ...(node.blockers || [])].map((item) => [item.id, item])).values()];
}

function effectiveStage(node, parentStage) {
  return node.stage || parentStage || null;
}

function capReason(blocker, stage, stageName) {
  return [blocker.reason, stageName && stage < 100 ? `Tahap ${stageName} membatasi skor maksimal ${stage}` : null].filter(Boolean).join('; ') || null;
}

function layerBlockerCap(node, layer) {
  const blockers = node.effectiveBlockers || [];
  const scoped = blockers.filter((item) => {
    const layers = item.layers || item.affectedLayers || item.layerIds;
    return !Array.isArray(layers) || layers.length === 0 || layers.includes(layer);
  });
  return scoped.length ? blockerCap(scoped) : { score: 100, reason: null };
}

function scoreNode(node, parentsBlockers = [], parentStage = null, stageCaps = DEFAULT_STAGE_CAPS) {
  node.effectiveBlockers = inheritedBlockers(node, parentsBlockers);
  const stageName = effectiveStage(node, parentStage);
  if (stageName && !Object.hasOwn(stageCaps, stageName)) throw new Error(`Stage tidak valid pada ${node.id}: ${stageName}`);
  const stageLimit = stageName ? Number(stageCaps[stageName]) : 100;
  const blocker = blockerCap(node.effectiveBlockers);

  if (!Array.isArray(node.children) || node.children.length === 0) {
    if (node.level !== 'L4') throw new Error(`Leaf ${node.id} harus berada di L4`);
    const scoreInput = Number.isFinite(node.scoreInput) ? node.scoreInput : node.score;
    node.scoreInput = clampScore(scoreInput);
    node.rawScore = clampScore(scoreInput);
    node.score = clampScore(Math.min(node.rawScore, blocker.score, stageLimit));
    node.capReason = capReason(blocker, stageLimit, stageName);
    node.mvpReady = node.mvpRequired === true && node.mvpStatus === 'live' && blocker.score === 100;
    return node.score;
  }
  if (node.level === 'L4') throw new Error(`L4 ${node.id} tidak boleh memiliki children`);
  const scores = node.children.map((child) => scoreNode(child, node.effectiveBlockers, stageName, stageCaps));
  node.rawScore = clampScore(node.children.reduce((sum, child) => sum + child.rawScore, 0) / node.children.length);
  node.score = clampScore(Math.min(node.rawScore, blocker.score, stageLimit));
  node.capReason = capReason(blocker, stageLimit, stageName);
  node.mvpReady = blocker.score === 100 && node.children.every((child) => child.mvpReady);
  return node.score;
}

function validateNode(node, ids, parentLevel = -1) {
  const levelIndex = Number(String(node.level || '').slice(1));
  if (!node.id || ids.has(node.id)) throw new Error(`ID feature tree duplikat/kosong: ${node.id}`);
  if (!Number.isInteger(levelIndex) || levelIndex < 0 || levelIndex > 4) throw new Error(`Level tidak valid: ${node.id}`);
  if (levelIndex !== parentLevel + 1) throw new Error(`Level tree tidak berurutan pada ${node.id}`);
  ids.add(node.id);
  if (node.level === 'L4') {
    if (!Array.isArray(node.evidence)) throw new Error(`L4 ${node.id} harus punya evidence[]`);
    if (node.mvpRequired !== true) throw new Error(`L4 ${node.id} harus memiliki mvpRequired: true`);
    if (node.mvpRequired && !['unverified', 'local_tested', 'staging', 'live'].includes(node.mvpStatus)) throw new Error(`MVP status tidak valid pada ${node.id}`);
  }
  for (const child of node.children || []) validateNode(child, ids, levelIndex);
  if (node.level !== 'L4' && (!Array.isArray(node.children) || node.children.length === 0)) throw new Error(`${node.level} ${node.id} harus memiliki children`);
}

function assignLeafLayers(node, ledgerModule, derivation) {
  if (!node.children?.length) {
    const scores = ledgerModule?.subScores || {};
    node.layerScores = Object.fromEntries(TECHNICAL_LAYERS.map((layer) => {
      const previous = node.layerScores?.[layer];
      if (Number.isFinite(previous)) return [layer, previous];
      if (Number.isFinite(previous?.rawScore)) return [layer, clampScore(previous.rawScore)];
      const keys = Array.isArray(derivation[layer]) ? derivation[layer] : [derivation[layer] || LAYER_RUBRIC[layer]];
      const values = keys.map((key) => Number(scores[key])).filter(Number.isFinite);
      return [layer, values.length ? clampScore(values.reduce((sum, value) => sum + value, 0) / values.length) : null];
    }));
    return;
  }
  node.children.forEach((child) => assignLeafLayers(child, ledgerModule, derivation));
}

function rollupLayers(node, parentStage = null, stageCaps = DEFAULT_STAGE_CAPS) {
  const stageName = effectiveStage(node, parentStage);
  const stageLimit = stageName ? Number(stageCaps[stageName]) : 100;
  if (!node.children?.length) {
    node.layerScores = Object.fromEntries(TECHNICAL_LAYERS.map((layer) => {
      const rawScore = Number.isFinite(node.layerScores?.[layer]) ? clampScore(node.layerScores[layer]) : null;
      const scopedBlocker = layerBlockerCap(node, layer);
      const layerLimit = Math.min(stageLimit, scopedBlocker.score);
      const score = rawScore === null ? null : clampScore(Math.min(rawScore, layerLimit));
      const reasons = [scopedBlocker.reason, rawScore !== null && rawScore > stageLimit ? capReason({}, stageLimit, stageName) : null];
      return [layer, { rawScore, score, capReason: reasons.filter(Boolean).join('; ') || null, criticalBlocker: Boolean(scopedBlocker.reason) }];
    }));
    return node.layerScores;
  }
  node.children.forEach((child) => rollupLayers(child, stageName, stageCaps));
  node.layerScores = Object.fromEntries(TECHNICAL_LAYERS.map((layer) => {
    const scores = node.children.map((child) => child.layerScores[layer].score).filter(Number.isFinite);
    const rawScores = node.children.map((child) => child.layerScores[layer].rawScore).filter(Number.isFinite);
    const rawScore = rawScores.length ? clampScore(rawScores.reduce((sum, value) => sum + value, 0) / rawScores.length) : null;
    const score = scores.length ? clampScore(scores.reduce((sum, value) => sum + value, 0) / scores.length) : null;
    const children = node.children.map((child) => child.layerScores[layer]);
    const reasons = [...new Set(children.map((child) => child.capReason).filter(Boolean))];
    return [layer, { rawScore, score, capReason: reasons.join('; ') || null, criticalBlocker: children.some((child) => child.criticalBlocker) }];
  }));
  return node.layerScores;
}

function mvpBlockers(node) {
  const own = [];
  if (node.level === 'L4' && node.mvpRequired && !node.mvpReady) own.push({ nodeId: node.id, status: node.mvpStatus, required: true });
  for (const blocker of node.blockers || []) {
    if (blocker.severity === 'KRITIS' && blocker.closed !== true) own.push({ nodeId: node.id, blockerId: blocker.id, status: 'critical_blocker', required: true });
  }
  return [...own, ...(node.children || []).flatMap(mvpBlockers)];
}

function rubricScore(subScores = {}, weights = {}) {
  return clampScore(RUBRIC_KEYS.reduce((sum, key) => sum + (Number(subScores[key]) || 0) * (Number(weights[key]) || 0), 0));
}

export function computeFeatureTree(tree, ledger) {
  if (!tree || tree.schemaVersion !== 1 || !Array.isArray(tree.domains) || !tree.scoring) throw new Error('Feature tree schemaVersion/domains/scoring tidak valid');
  const ids = new Set();
  const stageCaps = { ...DEFAULT_STAGE_CAPS, ...(tree.scoring.stageCaps || {}) };
  const modules = new Map((ledger?.modules || []).map((module) => [module.code, module]));

  for (const domain of tree.domains) {
    if (domain.level !== 'L0') throw new Error(`Domain ${domain.id} harus L0`);
    validateNode(domain, ids);
    const module = modules.get(domain.moduleCode || domain.id.slice(0, 2));
    for (const leaf of leaves(domain)) {
      if (leaf.scoreFromLedger === true) {
        if (!module) throw new Error(`Ledger module ${domain.id.slice(0, 2)} tidak ditemukan`);
        leaf.score = rubricScore(module.subScores, ledger.rubricWeights);
        leaf.scoreBasis = `ledger:${module.code}:subScores`;
      }
    }
    assignLeafLayers(domain, module, tree.scoring.layerDerivation || {});
    scoreNode(domain, [], null, stageCaps);
    rollupLayers(domain, null, stageCaps);
    domain.moduleCode = module?.code || domain.id.slice(0, 2);
  }

  const weights = tree.domains.map((domain) => Number(modules.get(domain.moduleCode)?.weight));
  const weightedAverage = (field) => {
    const usable = tree.domains.map((domain, index) => ({ value: domain[field], weight: weights[index] })).filter((item) => Number.isFinite(item.weight) && item.weight > 0);
    const denominator = usable.reduce((sum, item) => sum + item.weight, 0);
    return denominator ? usable.reduce((sum, item) => sum + item.value * item.weight, 0) / denominator : tree.domains.reduce((sum, domain) => sum + domain[field], 0) / tree.domains.length;
  };
  tree.rawScore = clampScore(weightedAverage('rawScore'));
  const globalCap = blockerCap(tree.domains.flatMap((domain) => domain.effectiveBlockers));
  tree.score = clampScore(Math.min(tree.rawScore, globalCap.score));
  tree.capReason = tree.rawScore > globalCap.score ? globalCap.reason : null;
  tree.layerScores = Object.fromEntries(TECHNICAL_LAYERS.map((layer) => {
    const values = tree.domains.map((domain, index) => ({ ...domain.layerScores[layer], weight: weights[index] })).filter((item) => Number.isFinite(item.score));
    const denominator = values.reduce((sum, item) => sum + (Number.isFinite(item.weight) && item.weight > 0 ? item.weight : 0), 0);
    const average = values.length ? denominator ? values.reduce((sum, item) => sum + item.score * (item.weight > 0 ? item.weight : 0), 0) / denominator : values.reduce((sum, item) => sum + item.score, 0) / values.length : null;
    const rawAverage = values.length ? denominator ? values.reduce((sum, item) => sum + item.rawScore * (item.weight > 0 ? item.weight : 0), 0) / denominator : values.reduce((sum, item) => sum + item.rawScore, 0) / values.length : null;
    const rawScore = rawAverage === null ? null : clampScore(rawAverage);
    const applicableBlockers = [...new Map(tree.domains.flatMap((domain) => domain.effectiveBlockers || [])
      .filter((item) => {
        const layers = item.layers || item.affectedLayers || item.layerIds;
        return !Array.isArray(layers) || layers.length === 0 || layers.includes(layer);
      })
      .map((item) => [item.id, item])).values()];
    const cap = blockerCap(applicableBlockers);
    const score = average === null ? null : clampScore(Math.min(average, cap.score));
    return [layer, {
      rawScore,
      score,
      modulesWithEvidence: values.length,
      capReason: cap.reason || values.find((item) => item.capReason)?.capReason || null,
    }];
  }));
  tree.mvpReady = tree.domains.every((domain) => domain.mvpReady);
  tree.mvpBlockers = tree.domains.flatMap(mvpBlockers);
  return tree;
}

function* leaves(node) {
  if (!node.children?.length) { yield node; return; }
  for (const child of node.children) yield* leaves(child);
}

export function scoreFromRubric(subScores, weights) {
  return rubricScore(subScores, weights);
}

export function layerScoresFromRubric(subScores = {}, caps = {}) {
  return Object.fromEntries(Object.entries(LAYER_RUBRIC).map(([layer, key]) => {
    const rawScore = Number(subScores[key]);
    const cappedScore = Number.isFinite(rawScore) ? clampScore(Math.min(rawScore, Number(caps[layer] ?? 100))) : null;
    return [layer, { rubricKey: key, rawScore: Number.isFinite(rawScore) ? clampScore(rawScore) : null, score: cappedScore }];
  }));
}

export const rubricKeys = RUBRIC_KEYS;
export const technicalLayers = TECHNICAL_LAYERS;
