/**
 * The brandbook's one export door. Every format renders from the same
 * registry (`guidelineExportRegistry`), so CSS/Tailwind/Markdown never drift
 * from each other the way the page's old hand-rolled CSS exporter did.
 */
import type { BrandGuideline } from '@/lib/figma-types';
import {
  extractExportData,
  renderCSS,
  renderTailwind,
  renderMarkdown,
  renderDesignMd,
} from '@/lib/guidelineExportRegistry';
import { downloadBlob, safeFileName } from '@/components/brand/brand-shared-config';

export type ExportFormat = 'json' | 'css' | 'tailwind' | 'markdown' | 'design-md';

export function exportGuideline(g: BrandGuideline, format: ExportFormat): void {
  const name = safeFileName(g.identity?.name || g.name, 'brand');
  if (format === 'json') {
    downloadBlob(JSON.stringify(g, null, 2), `${name}-guidelines.json`, 'application/json');
    return;
  }
  const data = extractExportData(g);
  switch (format) {
    case 'css':
      downloadBlob(renderCSS(data), `${name}-variables.css`, 'text/css');
      return;
    case 'tailwind':
      downloadBlob(renderTailwind(data), `${name}.tailwind.config.js`, 'text/javascript');
      return;
    case 'markdown':
      downloadBlob(renderMarkdown(data), `${name}-guidelines.md`, 'text/markdown');
      return;
    case 'design-md':
      downloadBlob(renderDesignMd(data), 'DESIGN.md', 'text/markdown');
      return;
  }
}
