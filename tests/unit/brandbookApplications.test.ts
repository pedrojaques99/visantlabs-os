import { describe, it, expect } from 'vitest';
import {
  brandApplications,
  chapterHasData,
  sectionHasData,
} from '@/components/brand/brandbook/chapters';
import { BrandMediaSchema } from '@/lib/brandGuidelineSchema';
import type { BrandGuideline } from '@/lib/figma-types';

const g = (media: BrandGuideline['media']): BrandGuideline =>
  ({ id: 'b1', name: 'Marca', media }) as BrandGuideline;

describe('chapter 07 — curated applications', () => {
  it('keeps only images marked as application, in array order', () => {
    const brand = g([
      { id: 'a', url: 'https://x/a.png', type: 'image', role: 'application' },
      { id: 'p', url: 'https://x/p.png', type: 'image' },
      { id: 'd', url: 'https://x/d.pdf', type: 'pdf', role: 'application' },
      { id: 'b', url: 'https://x/b.png', type: 'image', role: 'application' },
      { id: 'e', url: '', type: 'image', role: 'application' },
    ]);
    expect(brandApplications(brand).map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('imagery (06) does not count applications as its own media', () => {
    const onlyApps = g([{ id: 'a', url: 'https://x/a.png', type: 'image', role: 'application' }]);
    expect(sectionHasData('media', onlyApps)).toBe(false);
    expect(chapterHasData('applications', onlyApps)).toBe(true);
    const photo = g([{ id: 'p', url: 'https://x/p.png', type: 'image' }]);
    expect(sectionHasData('media', photo)).toBe(true);
  });

  it('schema accepts the role and rejects unknown roles', () => {
    expect(BrandMediaSchema.safeParse({ url: 'u', role: 'application' }).success).toBe(true);
    expect(BrandMediaSchema.safeParse({ url: 'u', role: 'hero' }).success).toBe(false);
  });
});
