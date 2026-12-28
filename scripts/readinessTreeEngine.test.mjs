import assert from 'node:assert/strict';
import test from 'node:test';
import { blockerCap, computeFeatureTree, layerScoresFromRubric, scoreFromRubric } from './readinessTreeEngine.mjs';

function fixture({ score = 90, stage = 'live', blockers = [], mvpStatus = 'live' } = {}) {
  return {
    schemaVersion: 1,
    scoring: { stageCaps: { plan: 25, local_tested: 68, staging: 84, mvp_ready: 95, live: 100 }, layerDerivation: {} },
    domains: [{
      id: '01-domain', level: 'L0', moduleCode: '01', stage, blockers,
      children: [{ id: '01-l1', level: 'L1', children: [{ id: '01-l2', level: 'L2', children: [{ id: '01-l3', level: 'L3', children: [{ id: '01-leaf', level: 'L4', score, scoreFromLedger: true, mvpRequired: true, mvpStatus, evidence: [] }] }] }] }],
    }],
  };
}

const ledger = {
  rubricWeights: { stabilitas: 0.25, akurasiData: 0.25, kelengkapanFitur: 0.2, keamananDeploy: 0.15, pengujianOtomatis: 0.15 },
  modules: [{ code: '01', weight: 1, subScores: { stabilitas: 90, akurasiData: 80, kelengkapanFitur: 70, keamananDeploy: 60, pengujianOtomatis: 50 } }],
};

test('applies the inherited stage cap independently to every technical layer', () => {
  const result = computeFeatureTree(fixture({ stage: 'local_tested', mvpStatus: 'local_tested' }), ledger);
  const leaf = result.domains[0].children[0].children[0].children[0].children[0];
  assert.equal(leaf.rawScore, 73);
  assert.equal(leaf.score, 68);
  assert.equal(result.domains[0].score, 68);
  assert.equal(result.layerScores.frontend.score, 68);
  assert.equal(result.layerScores.backend.score, 68);
  assert.equal(result.layerScores.database.score, 68);
  assert.equal(result.layerScores.systemInfra.score, 60);
  assert.equal(result.layerScores.testing.score, 50);
  assert.equal(result.mvpReady, false);
  assert.equal(result.mvpBlockers[0].status, 'local_tested');
});

test('applies critical blocker cap to descendant and global score', () => {
  const blockers = [{ id: '01-R1', severity: 'KRITIS', layers: ['frontend'] }];
  const result = computeFeatureTree(fixture({ stage: 'live', blockers }), { ...ledger, modules: [{ ...ledger.modules[0], subScores: { stabilitas: 100, akurasiData: 100, kelengkapanFitur: 100, keamananDeploy: 100, pengujianOtomatis: 100 } }] });
  assert.equal(result.score, 74);
  assert.equal(result.capReason, '1 blocker KRITIS terbuka');
  assert.equal(result.domains[0].score, 74);
  assert.equal(result.layerScores.frontend.score, 74);
  assert.equal(result.layerScores.frontend.capReason, '1 blocker KRITIS terbuka');
  assert.equal(result.layerScores.backend.score, 100);
  assert.equal(result.domains[0].children[0].children[0].children[0].children[0].score, 74);
  assert.equal(result.mvpReady, false);
  assert.equal(blockerCap([{ id: 'a', severity: 'KRITIS' }, { id: 'b', severity: 'KRITIS' }]).score, 52);
});

test('applies an unscoped critical blocker cap to every technical layer', () => {
  const blockers = [{ id: '01-R1', severity: 'KRITIS' }];
  const allScores = { stabilitas: 100, akurasiData: 100, kelengkapanFitur: 100, keamananDeploy: 100, pengujianOtomatis: 100 };
  const result = computeFeatureTree(fixture({ blockers }), { ...ledger, modules: [{ ...ledger.modules[0], subScores: allScores }] });
  for (const layer of Object.values(result.layerScores)) {
    assert.equal(layer.score, 74);
    assert.equal(layer.capReason, '1 blocker KRITIS terbuka');
  }
});

test('keeps raw score distinct and applies the ecosystem cap with two critical blockers', () => {
  const source = fixture({ score: 100, stage: 'live' });
  const secondDomain = structuredClone(source.domains[0]);
  const renameNodes = (node) => {
    node.id = node.id.replace(/^01-/, '02-');
    (node.children || []).forEach(renameNodes);
  };
  renameNodes(secondDomain);
  secondDomain.moduleCode = '02';
  secondDomain.blockers = [{ id: '02-R1', severity: 'KRITIS' }];
  source.domains.push(secondDomain);
  source.domains[0].blockers = [{ id: '01-R1', severity: 'KRITIS' }];
  const twoModuleLedger = { ...ledger, modules: [
    { ...ledger.modules[0], weight: 0.5, subScores: { stabilitas: 100, akurasiData: 100, kelengkapanFitur: 100, keamananDeploy: 100, pengujianOtomatis: 100 } },
    { code: '02', weight: 0.5, subScores: { stabilitas: 100, akurasiData: 100, kelengkapanFitur: 100, keamananDeploy: 100, pengujianOtomatis: 100 } },
  ] };
  const result = computeFeatureTree(source, twoModuleLedger);
  assert.equal(result.rawScore, 100);
  assert.equal(result.score, 52);
  assert.equal(result.capReason, '2 blocker KRITIS terbuka');
  assert.equal(result.layerScores.frontend.score, 52);
  assert.equal(result.layerScores.frontend.capReason, '2 blocker KRITIS terbuka');
});

test('uses the exact five weighted ledger dimensions and explicit layer mapping', () => {
  assert.equal(scoreFromRubric(ledger.modules[0].subScores, ledger.rubricWeights), 73);
  assert.deepEqual(layerScoresFromRubric(ledger.modules[0].subScores), {
    frontend: { rubricKey: 'kelengkapanFitur', rawScore: 70, score: 70 },
    backend: { rubricKey: 'stabilitas', rawScore: 90, score: 90 },
    database: { rubricKey: 'akurasiData', rawScore: 80, score: 80 },
    systemInfra: { rubricKey: 'keamananDeploy', rawScore: 60, score: 60 },
    testing: { rubricKey: 'pengujianOtomatis', rawScore: 50, score: 50 },
  });
});

test('rejects incomplete L0-L4 paths and leaves without MVP requirements', () => {
  const broken = fixture();
  broken.domains[0].children[0].children[0].children[0].children[0].mvpRequired = false;
  assert.throws(() => computeFeatureTree(broken, ledger), /mvpRequired/);
});
