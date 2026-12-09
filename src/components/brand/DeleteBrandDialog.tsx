import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { useQueryClient } from '@tanstack/react-query';
import { BRAND_GUIDELINE_KEYS, useDeleteGuideline } from '@/hooks/queries/useBrandGuidelines';
import { useTranslation } from '@/hooks/useTranslation';

interface DeleteBrandDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  guidelineId: string;
  brandName: string;
  /** Runs after the server confirmed the delete (e.g. navigate back to the list). */
  onDeleted: () => void;
}

/**
 * Deleting a whole brand is irreversible (logos, media, versions, knowledge):
 * the owner types the brand's name to arm the button, failures toast, and the
 * caller navigates away on success so the screen never shows a dead brand.
 */
export const DeleteBrandDialog: React.FC<DeleteBrandDialogProps> = ({
  open,
  onOpenChange,
  guidelineId,
  brandName,
  onDeleted,
}) => {
  const { t } = useTranslation();
  const del = useDeleteGuideline();
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  // Unnamed brand: type a fixed word instead (the button must stay reachable).
  const expected = brandName.trim() || t('brandDelete.fallbackWord');
  const armed = expected.length > 0 && typed.trim() === expected;

  const close = (o: boolean) => {
    if (del.isPending) return;
    if (!o) setTyped('');
    onOpenChange(o);
  };

  const confirm = async () => {
    if (!armed || del.isPending) return;
    try {
      await del.mutateAsync(guidelineId);
      toast.success(t('brandDelete.deleted', { name: expected }));
      onOpenChange(false);
      onDeleted();
      // After the caller navigated away: drop the dead brand from the cache.
      setTimeout(() => {
        qc.removeQueries({ queryKey: BRAND_GUIDELINE_KEYS.detail(guidelineId), exact: true });
      }, 0);
    } catch {
      toast.error(t('brandDelete.failed'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('brandDelete.title', { name: expected })}</DialogTitle>
          <DialogDescription>{t('brandDelete.body')}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-2">
          <label htmlFor="delete-brand-confirm" className="text-xs text-muted-foreground">
            {t('brandDelete.typeToConfirm', { name: expected })}
          </label>
          <Input
            id="delete-brand-confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') confirm();
            }}
            autoComplete="off"
            autoFocus
            placeholder={expected}
          />
        </DialogBody>
        <DialogFooter className="flex-row justify-end gap-2">
          <Button variant="surface" size="sm" onClick={() => close(false)} disabled={del.isPending}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={confirm}
            disabled={!armed || del.isPending}
          >
            {del.isPending && <GlitchLoader size={14} />}
            {t('brandEditor.deleteGuideline')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
