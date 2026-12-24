import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildIndex, expandedTree } from './index-system-graph.mjs';

test('maps deterministic route, declared relation, and evidence paths without generated inputs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'froyek-index-'));
  const write = (relative, contents = '') => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  };
  try {
    write('data/readiness/froyek-readiness.json', JSON.stringify({
      modules: [
        { id: '01-module', code: '01', name: 'One', repoPaths: ['apps/web/src'], docPath: 'docs/one.md', relatedDocs: [], contextualDocs: [] },
        { id: '02-module', code: '02', name: 'Two', repoPaths: ['apps/studio-3d/src'], docPath: 'docs/two.md', relatedDocs: [], contextualDocs: [] },
      ],
      relations: [
        { id: 'rel-01-02', from: '01-module', to: '02-module', kind: 'flow', label: 'Handoff', protocol: 'BridgeService.ts' },
        { id: 'rel-02-missing', from: '02-module', to: '01-module', kind: 'flow', label: 'Missing', protocol: 'not-present.ts' },
      ],
    }));
    write('data/readiness/froyek-feature-tree.json', JSON.stringify({ domains: [
      { id: '01-domain', children: [{ id: '01-leaf', level: 'L4', docPaths: ['docs/one.md'], evidence: [{ kind: 'source', path: 'apps/web/src/app/page.tsx', status: 'local' }, { kind: 'doc', path: 'docs/one.md', status: 'live' }] }] },
      { id: '02-domain', children: [{ id: '02-leaf', level: 'L4', evidence: [{ kind: 'source', path: 'apps/studio-3d/src/BridgeService.ts', status: 'local' }] }] },
    ] }));
    write('apps/web/src/app/page.tsx');
    write('apps/web/src/app/page.generated.json', '{}');
    write('apps/studio-3d/src/BridgeService.ts');
    write('BridgeService.ts');
    write('docs/one.md');
    write('docs/two.md');
    const index = buildIndex(root);
    assert.deepEqual(index.modules[0].paths.routeEntries, [{ path: '/', file: 'apps/web/src/app/page.tsx' }]);
    assert.equal(index.relations.find((relation) => relation.id === 'rel-01-02').status, 'PARSIAL');
    assert.equal(index.relations.find((relation) => relation.id === 'rel-01-02').verification, 'UNVERIFIED_DECLARED_RELATION');
    assert.deepEqual(index.relations.find((relation) => relation.id === 'rel-01-02').missingDeclaredPaths, []);
    assert.equal(index.relations.find((relation) => relation.id === 'rel-02-missing').status, 'BROKEN_MAPPING');
    assert.equal(index.brokenConnections[0].id, 'rel-02-missing');
    assert.deepEqual(index.evidenceMappings.filter((mapping) => !mapping.present), []);
    assert.deepEqual(index.documentMappings.find((mapping) => mapping.path === 'docs/one.md').featureNodeIds, ['01-leaf']);
    assert.equal(index.modules[0].paths.files.includes('apps/web/src/app/page.generated.json'), false);
    assert.equal(index.trackedRecommendations[0].id, 'rel-01-02');
    assert.ok(Array.isArray(index.routes));
    assert.ok(Array.isArray(index.edges));
    assert.ok(Array.isArray(index.documents));
    assert.ok(index.evidenceIndex.tests);
    assert.equal(index.edges.every((edge) => edge.runtimeClaim === false), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('expands all nine domains to named L4 atoms with deterministic source and doc evidence', () => {
  const tree = expandedTree(process.cwd());
  assert.equal(tree.domains.length, 9);
  for (const domain of tree.domains) {
    const l4 = domain.children[0].children[0].children[0].children;
    assert.ok(l4.length > 0, `${domain.id} must have L4 atoms`);
    assert.ok(l4.every((node) => node.level === 'L4' && node.mvpRequired === true));
    assert.ok(l4.every((node) => node.evidence.length >= 2 && node.evidence.every((item) => ['STUB', 'PARSIAL', 'LOKAL_TERUJI', 'TERHUBUNG_PENUH', 'LOKAL_BELUM_DEPLOY', 'BROKEN_MAPPING'].includes(item.status))));
    assert.ok(l4.every((node) => node.codePaths.length > 0 && node.docPaths.length > 0));
  }
});
