import React from 'react';
import type { MultiInputConfig } from '@/types/customNode';
import { useTranslation } from '@/hooks/useTranslation';

// behavior → chave de placeholder em canvasNodes.customNode.placeholder.*
const PLACEHOLDER_KEYS: Record<string, string> = {
  'merge-creative': 'mergeCreative',
  'palette-generate': 'paletteGenerate',
  'conditional-branch': 'conditionalBranch',
};

interface Props {
  config: MultiInputConfig;
  description: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function MultiInputPanel({ config, description, onChange, disabled }: Props) {
  const { t } = useTranslation();
  const placeholderKey = PLACEHOLDER_KEYS[config.behavior] ?? 'default';
  return (
    <div className="space-y-1.5">
      <p className="text-2xs text-neutral-500">
        {config.inputCount > 1
          ? t('canvasNodes.customNode.imagesExpected', { n: config.inputCount })
          : t('canvasNodes.customNode.imageExpected')}
      </p>
      <textarea
        value={description}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={t(`canvasNodes.customNode.placeholder.${placeholderKey}`)}
        rows={2}
        className="nodrag nopan w-full resize-none rounded-md border-node border-neutral-800 bg-neutral-950 px-2.5 py-1.5 text-2xs text-neutral-200 placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none transition-colors disabled:opacity-40"
      />
    </div>
  );
}
