/**
 * Edit-mode cluster for the top bar — mounted only inside the editor room:
 * who else is here, the REAL save state (Salvando… / Salvo / Não salvou ·
 * Tentar de novo), the single "N pendências" meter, and undo/redo hotkeys.
 */
import React from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { AlertCircle, Check } from '@/lib/ui/icons';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { useBrandGuidelineEditor } from '@/contexts/BrandGuidelineEditorContext';
import { BrandCollaboratorAvatars } from '@/components/brand/guidelines/BrandCollaborators';
import { BrandCompletenessPill } from '@/components/brand/guidelines/BrandCompletenessPill';
import { FOCUS_RING } from './Chapter';

export const EditorStatus: React.FC<{
  guideline: BrandGuideline;
  onOpenGap: (ruleId: string) => void;
}> = ({ guideline, onOpenGap }) => {
  const { t } = useTranslation();
  const { saveStatus, retrySave, undo, redo } = useBrandGuidelineEditor();
  useHotkeys(
    'mod+z',
    (e) => {
      e.preventDefault();
      undo();
    },
    { enableOnFormTags: true }
  );
  useHotkeys(
    'mod+shift+z',
    (e) => {
      e.preventDefault();
      redo();
    },
    { enableOnFormTags: true }
  );

  return (
    <>
      <span className="hidden md:inline-flex">
        <BrandCollaboratorAvatars />
      </span>
      <span
        role="status"
        aria-live="polite"
        className="hidden items-center gap-1.5 text-xs text-[var(--brand-text)]/60 sm:inline-flex"
      >
        {saveStatus === 'saving' && t('common.saving')}
        {saveStatus === 'saved' && (
          <>
            <Check size={12} aria-hidden /> {t('guidelineExport.saved')}
          </>
        )}
        {saveStatus === 'error' && (
          <>
            <AlertCircle size={12} aria-hidden className="text-destructive" />
            <span className="text-destructive">{t('guidelineExport.saveFailed')}</span>
            <button
              type="button"
              onClick={retrySave}
              className={`cursor-pointer rounded-sm underline underline-offset-2 ${FOCUS_RING}`}
            >
              {t('common.retry')}
            </button>
          </>
        )}
      </span>
      <span className="hidden sm:inline-flex">
        <BrandCompletenessPill guideline={guideline} onOpenGap={onOpenGap} />
      </span>
    </>
  );
};
