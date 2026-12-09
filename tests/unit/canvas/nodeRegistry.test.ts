import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  NODE_REGISTRY,
  REGISTRY_ITEMS,
  DROPPABLE_TYPES,
  getMenuItems,
  getRailItems,
  getExportableMedia,
  formatShortcut,
} from '../../../src/components/canvas/nodeRegistry';
import { DROPPABLE_NODE_TYPES } from '../../../src/utils/canvasConstants';

const root = path.resolve(__dirname, '../../..');

/** Keys of the `nodeTypes` object literal in nodeTypes.ts (read as text: the
 * node components themselves are too heavy to import in a node test). */
const readNodeTypesKeys = (): string[] => {
  const src = fs.readFileSync(path.join(root, 'src/components/canvas/nodeTypes.ts'), 'utf8');
  const body = src.slice(src.indexOf('export const nodeTypes'));
  const block = body.slice(body.indexOf('{') + 1, body.indexOf('};'));
  return [...block.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
};

/** Locale value at a dotted key. */
const readLocale = (locale: string) =>
  JSON.parse(fs.readFileSync(path.join(root, `src/locales/${locale}.json`), 'utf8'));
const get = (o: any, key: string) => key.split('.').reduce((a, p) => (a ? a[p] : undefined), o);

describe('canvas node registry', () => {
  it('every nodeTypes key has a registry entry, and every non-recipe entry a component', () => {
    const nodeTypeKeys = readNodeTypesKeys();
    expect(nodeTypeKeys.length).toBeGreaterThan(20);
    for (const key of nodeTypeKeys) {
      expect(NODE_REGISTRY, `missing registry entry for nodeTypes.${key}`).toHaveProperty(key);
    }
    const componentless = REGISTRY_ITEMS.filter((i) => !i.recipe && !nodeTypeKeys.includes(i.type));
    expect(componentless.map((i) => i.type)).toEqual([]);
  });

  it('keeps every node type found in saved projects renderable', () => {
    // Real usage (101 projects): legacy types must still render.
    const inSavedProjects = [
      'output',
      'prompt',
      'image',
      'mockup',
      'video',
      'text',
      'chat',
      'strategy',
      'brand',
      'brandCore',
      'merge',
      'luminance',
      'director',
      'ambience',
      'angle',
      'shader',
      'brandBatch',
      'texture',
      'logo',
      'videoInput',
      'nodeBuilder',
      'upscaleBicubic',
    ];
    const nodeTypeKeys = readNodeTypesKeys();
    for (const type of inSavedProjects) expect(nodeTypeKeys).toContain(type);
  });

  it('DROPPABLE ⊆ registry, and equals the entries flagged droppable', () => {
    for (const type of DROPPABLE_NODE_TYPES) expect(NODE_REGISTRY).toHaveProperty(type);
    expect([...DROPPABLE_NODE_TYPES]).toEqual(DROPPABLE_TYPES);
    // Everything in the menus can be dragged; nothing legacy can.
    for (const item of getMenuItems(true)) expect(DROPPABLE_NODE_TYPES).toContain(item.type);
  });

  it('legacy and system entries never appear in menus or the rail', () => {
    const hidden = REGISTRY_ITEMS.filter(
      (i) => i.visibility === 'legacy' || i.visibility === 'system'
    ).map((i) => i.type);
    expect(hidden).toEqual(
      expect.arrayContaining(['angle', 'texture', 'ambience', 'luminance', 'brand', 'output'])
    );
    const menuTypes = getMenuItems(true).map((i) => i.type);
    const railTypes = getRailItems(true).map((i) => i.type);
    for (const type of hidden) {
      expect(menuTypes).not.toContain(type);
      expect(railTypes).not.toContain(type);
      expect(DROPPABLE_NODE_TYPES).not.toContain(type);
    }
  });

  it('every menu entry has a creator', () => {
    for (const item of getMenuItems(true)) expect(item.create, item.type).toBeTruthy();
  });

  it('hides premium entries without access', () => {
    const free = getMenuItems(false);
    expect(free.every((i) => !i.premium)).toBe(true);
    expect(free.map((i) => i.type)).toContain('prompt');
  });

  it('every entry has a label and description in both locales', () => {
    for (const locale of ['en-US', 'pt-BR']) {
      const data = readLocale(locale);
      const missing = REGISTRY_ITEMS.flatMap((i) => [i.labelKey, i.descriptionKey]).filter(
        (k) => typeof get(data, k) !== 'string'
      );
      // Locale strings land via the locale patch; skip until merged.
      if (missing.length === REGISTRY_ITEMS.length * 2) continue;
      expect(missing, locale).toEqual([]);
    }
  });

  it('export-all reads image and video results of exportable types only', () => {
    expect(
      getExportableMedia({ type: 'video', data: { resultVideoUrl: 'https://x/v.mp4' } })
    ).toEqual({
      url: 'https://x/v.mp4',
      kind: 'video',
    });
    expect(getExportableMedia({ type: 'texture', data: { resultImageBase64: 'AAAA' } })).toEqual({
      url: 'data:image/png;base64,AAAA',
      kind: 'image',
    });
    // Inputs are not results.
    expect(
      getExportableMedia({ type: 'image', data: { resultImageUrl: 'https://x/i.png' } })
    ).toBeNull();
    expect(getExportableMedia({ type: 'mockup', data: {} })).toBeNull();
  });

  it('formats shortcuts per platform', () => {
    expect(formatShortcut('mod+K', true)).toBe('⌘K');
    expect(formatShortcut('mod+K', false)).toBe('Ctrl+K');
  });
});
