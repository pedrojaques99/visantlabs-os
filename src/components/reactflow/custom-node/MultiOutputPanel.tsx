import React from 'react';
import type { MultiOutputConfig } from '@/types/customNode';
import { useTranslation } from '@/hooks/useTranslation';

interface Props {
  config: MultiOutputConfig;
  prompts: string[];
  onChange: (index: number, value: string) => void;
  disabled?: boolean;
}

export function MultiOutputPanel({ config, prompts, onChange, disabled }: Props) {
  const { t } = useTranslation();
  const isSinglePrompt =
    config.behavior === 'model-comparison' || config.behavior === 'prompt-expander';

  return (
    <div className="space-y-2">
      <p className="text-2xs font-medium text-neutral-500">
        {isSinglePrompt
          ? t('canvasNodes.customNode.prompt')
          : t('canvasNodes.customNode.promptsCount', { n: config.outputCount })}
      </p>
      {(isSinglePrompt ? [prompts[0] ?? ''] : prompts).map((prompt, i) => (
        <div key={i} className="space-y-0.5">
          {config.behavior === 'model-comparison' && config.models?.[i] && (
            <p className="text-2xs font-mono text-neutral-500 pl-0.5">{config.models[i]}</p>
          )}
          <textarea
            value={prompt}
            onChange={(e) => onChange(i, e.target.value)}
            disabled={disabled}
            placeholder={
              isSinglePrompt
                ? t('canvasNodes.customNode.promptPlaceholder')
                : t('canvasNodes.customNode.promptNPlaceholder', { n: i + 1 })
            }
            rows={2}
            className="nodrag nopan w-full resize-none rounded-md border-node border-neutral-800 bg-neutral-950 px-2.5 py-1.5 text-2xs text-neutral-200 placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none transition-colors disabled:opacity-40"
          />
        </div>
      ))}
    </div>
  );
}
