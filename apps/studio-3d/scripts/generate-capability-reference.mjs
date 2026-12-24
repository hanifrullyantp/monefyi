#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = `
  import { renderCapabilityReference } from './src/mcp/capabilities';
  export default renderCapabilityReference();
`;
const built = await esbuild.build({ stdin: { contents: source, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
const temp = path.join(root, `.capability-reference-${process.pid}.mjs`);
fs.writeFileSync(temp, built.outputFiles[0].text, 'utf8');
try {
  const mod = await import(pathToFileURL(temp).href);
  const output = path.join(root, 'skill', 'froyek-3d-design', 'references', 'capabilities.md');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, mod.default, 'utf8');
} finally {
  fs.rmSync(temp, { force: true });
}
