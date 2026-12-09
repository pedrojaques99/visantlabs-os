import React, { useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import { cn } from '@/lib/utils';
import { GlassPanel } from '@/components/ui/GlassPanel';
import { Button } from '@/components/ui/button';
import { Pencil, X, Save, Maximize2 } from '@/lib/ui/icons';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

import { GlitchLoader } from '@/components/ui/GlitchLoader';
// "Hide section" was removed: it couldn't be undone and the public view never
// honored it. Section visibility is not a feature until both sides respect it.

interface SectionBlockProps {
  id: string;
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  span?: '1' | '2' | '4' | '6' | '8' | '12' | 'full';
  rowSpan?: '1' | '2';
  isEditing?: boolean;
  isSaving?: boolean;
  onEdit?: () => void;
  onSave?: () => void;
  onCancel?: () => void;
  actions?: React.ReactNode;
  className?: string;
  expandedContent?: React.ReactNode;
}

export const SectionBlock: React.FC<SectionBlockProps> = ({
  id,
  title,
  icon,
  children,
  span = 'full',
  rowSpan = '1',
  isEditing,
  isSaving,
  onEdit,
  onSave,
  onCancel,
  actions,
  className,
  expandedContent,
}) => {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);

  const spanClasses = {
    '1': 'lg:col-span-4',
    '2': 'lg:col-span-6',
    '4': 'lg:col-span-4',
    '6': 'lg:col-span-6',
    '8': 'lg:col-span-8',
    '12': 'lg:col-span-12',
    full: 'lg:col-span-12',
  };

  return (
    <>
      <div
        id={id}
        className={cn(
          'group flex flex-col gap-2 p-1 transition-colors duration-300 col-span-full',
          spanClasses[span] || 'lg:col-span-12',
          rowSpan === '2' && 'lg:row-span-2',
          className
        )}
      >
        <div className="flex items-center justify-between px-1 mb-1.5">
          <div className="flex items-center gap-2">
            {icon && <div className="text-neutral-600">{icon}</div>}
            {title && <span className="text-xs text-neutral-500 font-medium">{title}</span>}
          </div>
          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex gap-1.5 items-center">
            {isSaving && <GlitchLoader size={12} className="mr-1" />}
            {isEditing ? (
              <div className="flex gap-1">
                <Button
                  variant="action"
                  size="icon-sm"
                  aria-label={t('common.cancel')}
                  onClick={onCancel}
                >
                  <X size={12} />
                </Button>
                <Button
                  variant="action"
                  size="icon-sm"
                  aria-label={t('common.save')}
                  onClick={onSave}
                >
                  <Save size={12} />
                </Button>
              </div>
            ) : onEdit ? (
              <Button
                variant="action"
                size="icon-sm"
                aria-label={t('common.edit')}
                onClick={onEdit}
              >
                <Pencil size={12} />
              </Button>
            ) : null}
            {expandedContent && (
              <Button
                variant="action"
                size="icon-sm"
                aria-label={t('brandbook.apps.expand')}
                onClick={() => setIsExpanded(true)}
              >
                <Maximize2 size={12} />
              </Button>
            )}
            {actions}
          </div>
        </div>

        <GlassPanel
          padding="sm"
          intensity="default"
          className="flex-1 flex flex-col transition-colors duration-200"
        >
          <div className="flex-1 flex flex-col h-full w-full">{children}</div>
        </GlassPanel>
      </div>

      {expandedContent && (
        <Dialog open={isExpanded} onOpenChange={setIsExpanded}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <div className="flex items-center gap-2.5">
                {icon && <div className="text-neutral-500">{icon}</div>}
                <DialogTitle className="text-sm font-medium text-neutral-200">{title}</DialogTitle>
              </div>
              <DialogDescription className="sr-only">{title} details</DialogDescription>
            </DialogHeader>
            <DialogBody>{expandedContent}</DialogBody>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};
