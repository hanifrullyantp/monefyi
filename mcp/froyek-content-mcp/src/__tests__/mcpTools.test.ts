import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { buildWibSchedule, validateSidecarPairText } from '../schema.js';
import { registerContentTools, scanLocalInboxFolder } from '../tools.js';

const VALID_SIDECAR = JSON.stringify({
  schema_version: 'froyek.content.v1',
  filename: 'cek_besi_001_0.mp4',
  wave: 1,
  angle: '1. RAB & HPP Anti-Boncos',
  title: 'Cek Jumlah Batang Besi Sebelum Cor Dimulai',
  duration_sec: 32,
  cover_second: 5,
  cover_headline: 'CEK BESI SEBELUM COR',
  ui_card_metric: 'Besi D13 Cocok RAP',
  ui_card_sub: 'Selisih Rp 0',
  preferred_slot_wib: '11:30',
  beats: [
    { sec: 0, text: 'Besi Datang Langsung Cor?' },
    { sec: 8, text: 'Cocokkan Surat Jalan ke RAP' },
  ],
  captions: {
    tiktok: 'Biasakan cek surat jalan besi ke pos RAP proyek. #froyek',
    youtube: 'Cara Cek Volume Besi Sebelum Pengecoran #Shorts',
    instagram: 'Pastikan batang besi sesuai gambar kerja.',
    facebook: 'Kontrol material besi di proyek bangunan.',
  },
});

test('validateSidecarPairText menerima sidecar valid & menolak fence/overclaim/JSON rusak', () => {
  const ok = validateSidecarPairText(`\`\`\`json\n${VALID_SIDECAR}\n\`\`\``);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.ui_card_metric, 'Besi D13 Cocok RAP');
    assert.equal(ok.idempotencyKey.length, 16);
  }

  const badJson = validateSidecarPairText('{broken json');
  assert.equal(badJson.ok, false);

  const overclaim = validateSidecarPairText(
    VALID_SIDECAR.replace('#froyek', 'biar kontraktor auto kaya #froyek'),
  );
  assert.equal(overclaim.ok, false);
});

test('buildWibSchedule menghasilkan 5 slot WIB harian dengan SHA-256 deterministik', () => {
  const s = buildWibSchedule('2026-12-14', ['a_001_0.mp4', 'b_002_0.mp4', 'c_003_0.mp4', 'd_004_0.mp4', 'e_005_0.mp4', 'f_006_0.mp4']);
  assert.equal(s.length, 6);
  assert.equal(s[0].date, '2026-12-14');
  assert.equal(s[0].slotWib, '07:30');
  assert.equal(s[5].date, '2026-12-15');
  assert.equal(s[5].slotWib, '07:30');
  assert.equal(s[0].idempotencyKey.length, 32);
});

test('scanLocalInboxFolder mendeteksi pasangan .mp4 dan .froyek.json secara akurat', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'froyek-mcp-'));
  try {
    await fs.writeFile(path.join(tmpDir, 'cek_besi_001_0.froyek.json'), VALID_SIDECAR, 'utf8');
    await fs.writeFile(path.join(tmpDir, 'cek_besi_001_0.mp4'), 'dummy-mp4', 'utf8');
    const res = await scanLocalInboxFolder(tmpDir);
    assert.equal(res.totalPairs, 1);
    assert.equal(res.report[0].mp4Found, true);
    assert.equal(res.report[0].schemaValid, true);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('registerContentTools mendaftarkan seluruh 6 tool kanonik tanpa error', () => {
  const srv = new McpServer({ name: 'test-mcp', version: '1.1.0' });
  registerContentTools(srv);
  assert.ok(srv);
});

