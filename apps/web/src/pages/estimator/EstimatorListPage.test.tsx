import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ManagerCommandBar } from '../../components/estimator/manager/ManagerWorkspace';
import { buildEstimatorManagerPath } from './EstimatorListPage';

describe('EstimatorListPage ManagerCommandBar responsive placements', () => {
  it('renders the full mobile header bar and compact desktop Hero bar with the same navigation', () => {
    const navigated: string[] = [];
    const onOpen = (command: string) => navigated.push(buildEstimatorManagerPath(command));
    const html = renderToStaticMarkup(createElement('main', null,
      createElement('div', { className: 'md:hidden', 'data-testid': 'estimator-mobile-header' },
        createElement(ManagerCommandBar, { onOpen }),
      ),
      createElement('div', { className: 'hidden md:block', 'data-testid': 'estimator-desktop-hero' },
        createElement(ManagerCommandBar, { compact: true, onOpen }),
      ),
    ));

    expect(html).toContain('data-testid="estimator-mobile-header"');
    expect(html).toContain('data-testid="estimator-desktop-hero"');
    expect(html).toContain('Tulis brief klien');
    expect(html).toContain('COMMAND FIRST');
    expect(html).toContain('Contoh: kitchen set 3 meter HPL sage, dua susun');
    expect([...html.matchAll(/<input id="([^"]+)"/g)]).toHaveLength(2);
    expect(new Set([...html.matchAll(/<input id="([^"]+)"/g)].map((match) => match[1])).size).toBe(2);

    onOpen('Kitchen set 3 m, dua susun, sink');
    expect(navigated).toEqual(['/app/estimator/manager?q=Kitchen%20set%203%20m%2C%20dua%20susun%2C%20sink']);
  });
});
