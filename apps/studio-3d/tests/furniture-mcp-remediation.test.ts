import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FURNITURE_KITCHEN_EXAMPLE } from '../src/mcp/furnitureSchema';
import {
  compileFroyekFurnitureToArchFurniture,
  compileFroyekFurnitureToProjectData,
} from '../src/mcp/froyekFurnitureCompiler';
import { MCP_EXAMPLE_DESIGNS } from '../src/mcp/designSchema';
import { validateDesignPayload } from '../src/mcp/designValidator';
import { createFroyek3dMcpServer } from '../src/mcp/mcpServer';
import { renderCapabilityReference } from '../src/mcp/capabilities';

function textResult(result: unknown): Record<string, unknown> {
  const content = (result as { content?: Array<{ text?: string }> }).content?.[0]?.text;
  if (!content) throw new Error('MCP tool did not return text');
  return JSON.parse(content) as Record<string, unknown>;
}

async function callTool(name: string, args: Record<string, unknown>) {
  const server = createFroyek3dMcpServer({
    user: { userId: 'test', scopes: ['design:read', 'design:write'] },
    baseUrl: 'https://3d.froyek.com',
  });
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (input: unknown) => Promise<unknown> }> })._registeredTools;
  return textResult(await tools[name].handler(args));
}

describe('Froyek furniture and HouseScene MCP remediation', () => {
  it('attaches kitchen units to I, L, and U walls and keeps countertop settings', () => {
    for (const walls of ['I', 'L', 'U'] as const) {
      const input = structuredClone(FURNITURE_KITCHEN_EXAMPLE);
      input.room.walls = walls;
      input.units = [
        { id: 'base-back', kind: 'kitchen_base', orientation: 'back', xM: 0.5, zM: 0, lengthM: 1, heightM: 0.86, depthM: 0.62 },
        { id: 'base-left', kind: 'kitchen_base', orientation: 'left', xM: 0, zM: 1, lengthM: 1, heightM: 0.86, depthM: 0.62 },
        { id: 'base-right', kind: 'kitchen_base', orientation: 'right', xM: 3.2, zM: 1, lengthM: 1, heightM: 0.86, depthM: 0.62 },
        { id: 'upper', kind: 'kitchen_wall', orientation: walls === 'I' ? 'back' : 'left', xM: 0.5, zM: 0, lengthM: 1, heightM: 0.75, depthM: 0.35, yM: 1.5 },
        { id: 'shelf', kind: 'floating_shelf', orientation: 'back', xM: 0.5, zM: 0, lengthM: 1, heightM: 0.038, depthM: 0.24, yM: 1.2 },
      ];
      const project = compileFroyekFurnitureToProjectData(input);
      const back = project.cabinets.find((item) => item.id === 'ff-base-back');
      const left = project.cabinets.find((item) => item.id === 'ff-base-left');
      expect(back?.position.z).toBe(2490);
      if (walls !== 'I') expect(left?.position.x).toBe(310);
      expect(project.walls.some((wall) => wall.id === 'w-back' && wall.start.z === 2800)).toBe(true);
      expect(project.settings.countertop.thickness).toBeGreaterThan(0);
      expect(project.cabinets.some((item) => item.id === 'ff-shelf')).toBe(true);
      expect(project.notices.some((notice) => notice.userMessage.includes('tabrakan'))).toBe(false);
    }
  });

  it('reports furniture collisions in notices without silently relocating units', () => {
    const input = structuredClone(FURNITURE_KITCHEN_EXAMPLE);
    input.room.walls = 'I';
    input.units = [
      { id: 'a', kind: 'kitchen_base', xM: 0.5, zM: 2.7, lengthM: 1, heightM: 0.86, depthM: 0.62 },
      { id: 'b', kind: 'kitchen_base', xM: 0.5, zM: 2.7, lengthM: 1, heightM: 0.86, depthM: 0.62 },
    ];
    const project = compileFroyekFurnitureToProjectData(input);
    expect(project.cabinets.map((item) => item.position.x)).toEqual([500, 500]);
    expect(project.notices.some((notice) => /tabrakan|bertumpuk/i.test(notice.userMessage))).toBe(true);
  });

  it('accepts HouseSceneV1 for diagnostics and working drawings', async () => {
    const house = validateDesignPayload(MCP_EXAMPLE_DESIGNS[0].json).compiledScene;
    expect(house).toBeTruthy();
    const diagnostics = await callTool('inspect_scene_diagnostics', { scene: house });
    const drawing = await callTool('generate_working_drawing', { scene: house, view: 'denah' });
    expect(diagnostics.ok).toBe(true);
    expect(diagnostics).toHaveProperty('furnitureCollisions');
    expect(diagnostics).toHaveProperty('openingCollisions');
    expect(typeof drawing.svg).toBe('string');
    expect(String(drawing.svg)).toContain('<svg');
    expect(String(drawing.svg)).not.toContain('<script');
    expect(Buffer.byteLength(JSON.stringify(drawing), 'utf8')).toBeLessThanOrEqual(256 * 1024);
  });

  it('keeps the generated skill capability reference synchronized', () => {
    const file = path.resolve(__dirname, '../skill/froyek-3d-design/references/capabilities.md');
    expect(fs.readFileSync(file, 'utf8')).toBe(renderCapabilityReference());
  });
});
