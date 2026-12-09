import React, { useLayoutEffect, useRef } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

export interface PromptFieldProps extends Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  'onChange' | 'onSubmit'
> {
  value: string;
  onChange: (value: string) => void;
  /** Enter submits (Shift+Enter = new line). Omit to keep Enter as a plain new line. */
  onSubmit?: (value: string) => void;
  /** Grows with the text between these heights (px). */
  minHeight?: number;
  maxHeight?: number;
  textareaRef?: React.RefObject<HTMLTextAreaElement>;
}

/**
 * The one auto-resizing prompt field of the canvas (DS Textarea). Replaces the
 * per-node `scrollHeight` effects. Stops wheel/drag from reaching the canvas.
 */
export const PromptField: React.FC<PromptFieldProps> = ({
  value,
  onChange,
  onSubmit,
  minHeight = 80,
  maxHeight = 300,
  textareaRef,
  className,
  disabled,
  ...props
}) => {
  const innerRef = useRef<HTMLTextAreaElement>(null);
  const ref = textareaRef ?? innerRef;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(maxHeight, Math.max(minHeight, el.scrollHeight))}px`;
  }, [value, minHeight, maxHeight, ref]);

  return (
    <Textarea
      ref={ref}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (onSubmit && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (value.trim() && !disabled) onSubmit(value.trim());
        }
      }}
      onWheel={(e) => e.stopPropagation()}
      rows={3}
      className={cn('nodrag nopan nowheel w-full resize-none overflow-y-auto', className)}
      style={{ resize: 'none', minHeight, maxHeight }}
      {...props}
    />
  );
};
