import React from 'react';
import { useBrandGuidelines } from '@/hooks/queries/useBrandGuidelines';
import { Select, SelectOption } from '@/components/ui/select';
import { Palette, Plus } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { BrandAvatar } from '@/components/brand/BrandAvatar';
import { useTranslation } from '@/hooks/useTranslation';

interface BrandSelectorProps {
  value: string | null | undefined;
  onChange: (guidelineId: string | null) => void;
  onAddClick?: () => void;
  className?: string;
}

export const BrandSelector: React.FC<BrandSelectorProps> = ({
  value,
  onChange,
  onAddClick,
  className,
}) => {
  const { t } = useTranslation();
  const { data: guidelines = [], isLoading } = useBrandGuidelines(true);

  if (isLoading) {
    return (
      <div className={cn('px-4 py-2 text-xs text-muted-foreground', className)}>
        {t('canvasHeader.brandLoading')}
      </div>
    );
  }

  // if (guidelines.length === 0) {
  //   return null; // Don't show selector if no guidelines
  // }

  const options: SelectOption[] = [
    { value: 'none', label: t('canvasHeader.noBrand') },
    ...guidelines.map((g) => ({
      value: g.id!,
      label: g.identity?.name || g.name || 'Untitled',
      icon: <BrandAvatar brand={g} size={16} rounded="sm" />,
    })),
  ];

  if (onAddClick) {
    options.push({
      value: 'ADD_NEW',
      label: t('canvasHeader.newBrand'),
      icon: <Plus size={12} className="text-muted-foreground" />,
    });
  }

  const handleSelect = (v: string) => {
    if (v === 'ADD_NEW') {
      onAddClick?.();
    } else {
      onChange(v === 'none' ? null : v);
    }
  };

  return (
    <div
      className={cn(
        'flex items-center px-1.5 bg-card border border-border rounded-[10px] hover:bg-accent hover:border-border-hover transition-[color,background-color,border-color] duration-[var(--dur-fast)] ease-[var(--ease-out)] h-9',
        className
      )}
    >
      <Palette size={12} className="text-muted-foreground shrink-0 ml-1" />
      <Select
        options={options}
        value={value || 'none'}
        onChange={handleSelect}
        variant="node"
        className="h-full w-[130px] bg-transparent border-none text-xs text-foreground shadow-none focus:ring-0"
      />
    </div>
  );
};
