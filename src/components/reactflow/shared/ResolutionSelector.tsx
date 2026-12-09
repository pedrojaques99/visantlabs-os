import React from 'react';
import type { Resolution, GeminiModel } from '@/types/types';
import { GEMINI_MODELS } from '@/constants/geminiModels';
import { isOpenAIImageModel, getOpenAIImageModelConfig } from '@/constants/openaiModels';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import { getCreditsRequired } from '@/utils/creditCalculator';
import { Select } from '@/components/ui/select';

const VIDEO_RESOLUTIONS: Resolution[] = ['720p', '1080p'];
const IMAGE_RESOLUTIONS: Resolution[] = ['512px', '1K', '2K', '4K'];

interface ResolutionSelectorProps {
  value: Resolution;
  onChange: (resolution: Resolution) => void;
  onModelChange?: (model: GeminiModel) => void;
  model: GeminiModel;
  disabled?: boolean;
  compact?: boolean; // Compact mode for nodes
  allowVideo?: boolean;
}

function renderResolutionButton(
  t: (key: string, params?: Record<string, unknown>) => string,
  res: Resolution,
  value: Resolution,
  model: GeminiModel,
  disabled: boolean,
  onChange: (r: Resolution) => void,
  onModelChange: ((m: GeminiModel) => void) | undefined,
  compact: boolean,
  onMouseDown?: (e: React.MouseEvent) => void
) {
  const isSelected = value === res;
  const credits = getCreditsRequired(model, res);

  const handleClick = () => {
    if (disabled) return;

    // Auto-switch model logic (Gemini only)
    if (!isOpenAIImageModel(model)) {
      if (res === '512px') {
        if (onModelChange) onModelChange(GEMINI_MODELS.FLASH);
      } else if (IMAGE_RESOLUTIONS.includes(res) && model === GEMINI_MODELS.FLASH) {
        if (onModelChange) onModelChange(GEMINI_MODELS.PRO);
      }
    }

    onChange(res);
  };

  return (
    <button
      type="button"
      key={res}
      aria-pressed={isSelected}
      onClick={handleClick}
      disabled={disabled}
      className={cn(
        compact
          ? 'nodrag nopan flex-1 flex items-center justify-center gap-1 h-9 min-w-[3rem] px-2 rounded-md border-node text-xs font-mono cursor-pointer transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]'
          : 'flex flex-col items-center justify-center gap-1 py-2 px-3 text-xs font-mono rounded-md transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)] border-node cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isSelected
          ? 'bg-accent text-foreground border-neutral-600'
          : 'bg-neutral-800/30 text-neutral-500 border-neutral-700/30 hover:border-neutral-700 hover:text-neutral-200',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
      title={`${res} (${t('canvasNodes.shared.creditsCount', { count: credits })})`}
      onMouseDown={onMouseDown}
    >
      <span className={compact ? 'text-2xs' : 'font-medium'}>{res}</span>
      {!compact && <span className="text-2xs text-neutral-500">{credits}c</span>}
    </button>
  );
}

export const ResolutionSelector: React.FC<ResolutionSelectorProps> = ({
  value,
  onChange,
  onModelChange,
  model,
  disabled = false,
  compact = false,
  allowVideo = false,
}) => {
  const { t } = useTranslation();
  const isVideo = String(model).startsWith('veo-');
  const openaiConfig = isOpenAIImageModel(model) ? getOpenAIImageModelConfig(model) : undefined;
  const resolutions =
    isVideo && allowVideo
      ? VIDEO_RESOLUTIONS
      : openaiConfig
        ? openaiConfig.supportedResolutions
        : IMAGE_RESOLUTIONS;

  if (compact) {
    return (
      <div className="flex min-w-0 flex-wrap gap-2">
        {resolutions.map((res) =>
          renderResolutionButton(t, res, value, model, disabled, onChange, onModelChange, true)
        )}
      </div>
    );
  }

  return (
    <>
      <div className="md:hidden">
        <Select
          value={value}
          onChange={(v) => onChange(v as Resolution)}
          options={resolutions.map((res) => ({
            value: res,
            label: `${res} (${t('canvasNodes.shared.creditsCount', { count: getCreditsRequired(model, res) })})`,
          }))}
          placeholder={t('canvasNodes.shared.selectResolution')}
          disabled={disabled}
        />
      </div>
      <div className="hidden md:grid grid-cols-4 gap-2">
        {resolutions.map((res) =>
          renderResolutionButton(t, res, value, model, disabled, onChange, onModelChange, false)
        )}
      </div>
    </>
  );
};
