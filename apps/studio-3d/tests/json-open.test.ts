import { describe, expect, it } from 'vitest';
import {
  isHouseSceneCandidate,
  parseHouseSceneV1,
  parseJsonLoose,
  stripJsonText,
} from '../src/architecture/contract';
import { MCP_EXAMPLE_DESIGNS } from '../src/mcp/designSchema';
import { validateDesignPayload } from '../src/mcp/designValidator';
import { parseStudioDocument } from '../src/lib/persistence';

const designJson = MCP_EXAMPLE_DESIGNS[0].json;
const compiled = validateDesignPayload(JSON.stringify(designJson)).compiledScene!;

describe('buka file via JSON', () => {
  it('mengenali JSON desain AI sebagai house_scene, bukan HouseSceneV1 mentah', () => {
    expect(isHouseSceneCandidate(designJson)).toBe(false);
    expect(isHouseSceneCandidate(compiled)).toBe(true);
    const opened = parseStudioDocument(JSON.stringify(designJson), 'desain-ai.json');
    expect(opened?.kind).toBe('house_scene');
    if (opened?.kind === 'house_scene') {
      expect(opened.scene.meta.projectName).toBe(compiled.meta.projectName);
    }
  });

  it('membuka JSON desain AI walau bernama .froyek3d.json', () => {
    const opened = parseStudioDocument(JSON.stringify(designJson), 'rumah.froyek3d.json');
    expect(opened?.kind).toBe('house_scene');
  });

  it('membuka HouseSceneV1 terkompilasi dengan BOM dan pagar markdown', () => {
    const raw = JSON.stringify(compiled);
    expect(parseHouseSceneV1('\uFEFF' + raw)?.meta.projectName).toBe(compiled.meta.projectName);
    expect(parseHouseSceneV1('```json\n' + raw + '\n```')?.meta.projectName).toBe(compiled.meta.projectName);
    expect(parseStudioDocument('\uFEFF' + raw, 'a.froyek3d.json')?.kind).toBe('house_scene');
    expect(parseStudioDocument('Berikut hasilnya:\n```json\n' + raw + '\n```', 'a.froyek3d.json')?.kind).toBe('house_scene');
  });

  it('validasi Impor JSON menerima BOM dan pagar markdown', () => {
    const raw = JSON.stringify(designJson);
    expect(validateDesignPayload('\uFEFF' + raw).valid).toBe(true);
    expect(validateDesignPayload('```json\n' + raw + '\n```').valid).toBe(true);
  });

  it('menolak teks yang bukan JSON', () => {
    expect(parseJsonLoose('halo dunia')).toBeUndefined();
    expect(stripJsonText('\uFEFF  {"a":1}  ')).toBe('{"a":1}');
    expect(validateDesignPayload('halo dunia').errors[0].code).toBe('INVALID_JSON');
    expect(parseStudioDocument('halo dunia', 'x.json')).toBeNull();
  });
});
