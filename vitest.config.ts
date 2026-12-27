import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.join(root, 'apps/web');

export default defineConfig({
  root: webRoot,
  resolve: {
    alias: [
      { find: '@agent-core/realization', replacement: path.join(webRoot, 'vendor/agent-core/src/realization') },
      { find: /^@agent-core\/(.*)$/, replacement: `${path.join(webRoot, 'vendor/agent-core')}/$1` },
      { find: /^@domain\/(.*)$/, replacement: `${path.join(webRoot, 'vendor/packages/domain/src')}/$1` },
      { find: '@', replacement: path.join(webRoot, 'src') },
      { find: '@froyek-readiness', replacement: path.join(root, 'data/readiness/froyek-readiness.json') },
      { find: '@froyek-docs-bundle', replacement: path.join(root, 'data/readiness/froyek-docs-bundle.generated.json') },
      { find: 'react', replacement: path.join(webRoot, 'node_modules/react') },
      { find: 'react-dom', replacement: path.join(webRoot, 'node_modules/react-dom') },
    ],
  },
  test: {
    root: webRoot,
    environment: 'node',
    include: [path.join(webRoot, 'src/**/*.test.{ts,tsx}')],
    exclude: [path.join(root, '.kilo/**'), '**/node_modules/**'],
  },
});
