import React, { useState, useRef, useCallback, memo, useEffect } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Position, type NodeProps } from '@xyflow/react';
import { LabeledHandle } from './shared/LabeledHandle';
import { UploadCloud, FileText, Palette, Plus, Trash2, Edit2, Check, Copy } from '@/lib/ui/icons';
import type { BrandNodeData, BrandIdentity } from '@/types/reactFlow';
import { fileToBase64, validateFile } from '@/utils/fileUtils';
import { pdfToBase64, validatePdfFile } from '@/utils/pdfUtils';
import { toast } from 'sonner';
import { normalizeImageToBase64 } from '@/services/reactFlowService';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { NodeHeaderIconButton } from './shared/node-header';
import { NodeLabel } from './shared/node-label';
import { NodeSection } from './shared/NodeSection';
import { MediaSlot } from './shared/MediaSlot';
import { RunButton } from './shared/RunButton';
import { Input } from '@/components/ui/input';
import { useTranslation } from '@/hooks/useTranslation';
import { NodeButton } from './shared/node-button';
import { extractColors } from '@/utils/colorExtraction';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';

// Component for editing a single color row
const ColorEditRow = ({
  color,
  onChange,
  onDelete,
}: {
  color: string;
  onChange: (newColor: string) => void;
  onDelete: () => void;
}) => {
  const { t } = useTranslation();
  const [hexValue, setHexValue] = useState(color);

  useEffect(() => {
    setHexValue(color);
  }, [color]);

  const handleHexChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setHexValue(val);
    if (val.match(/^#[0-9A-Fa-f]{6}$/) || val.match(/^#[0-9A-Fa-f]{3}$/)) {
      onChange(val);
    }
  };

  const handleBlur = () => {
    if (!hexValue.match(/^#[0-9A-Fa-f]{6}$/) && !hexValue.match(/^#[0-9A-Fa-f]{3}$/)) {
      setHexValue(color);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <div className="relative w-6 h-6 rounded border-node border-neutral-700/50 overflow-hidden shrink-0">
        <div className="absolute inset-0" style={{ backgroundColor: color }} />
        <input
          type="color"
          value={color.length === 7 ? color : '#000000'}
          onChange={(e) => {
            onChange(e.target.value);
            setHexValue(e.target.value);
          }}
          aria-label={t('canvasNodes.brandNode.pickColor')}
          className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
        />
      </div>
      <Input
        value={hexValue}
        onChange={handleHexChange}
        onBlur={handleBlur}
        className="h-6 text-2xs flex-1"
        placeholder="#000000"
      />
      <NodeHeaderIconButton
        className="h-6 w-6 hover:text-destructive"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        aria-label={t('canvasNodes.brandNode.removeColor')}
        title={t('canvasNodes.brandNode.removeColor')}
      >
        <Trash2 size={12} />
      </NodeHeaderIconButton>
    </div>
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BrandNode = memo(({ data, selected, id, dragging, width }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const nodeData = data as BrandNodeData;
  const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();

  // Prioritize connected data over direct uploads
  const connectedLogo = nodeData.connectedLogo;
  const connectedIdentity = nodeData.connectedIdentity;
  const connectedIdentityType = nodeData.connectedIdentityType;

  const logoBase64 = connectedLogo || nodeData.logoBase64;
  const identityBase64 =
    connectedIdentity || nodeData.identityPdfBase64 || nodeData.identityImageBase64;
  const identityFileType =
    connectedIdentityType ||
    nodeData.identityFileType ||
    (nodeData.identityPdfBase64 ? 'pdf' : nodeData.identityImageBase64 ? 'png' : undefined);
  const brandIdentity = nodeData.brandIdentity;

  // Start expanded if brandIdentity already exists
  const [isExpanded, setIsExpanded] = useState(!!brandIdentity);
  const isAnalyzing = nodeData.isAnalyzing || false;

  // Independent editing states for each color category
  const [editingCategory, setEditingCategory] = useState<string | null>(null);

  // Open the result once, when the analysis first arrives. Depending on the open state
  // here re-opened it on every collapse, so it could never be closed.
  const hadIdentityRef = useRef(!!brandIdentity);
  useEffect(() => {
    if (brandIdentity && !hadIdentityRef.current) setIsExpanded(true);
    hadIdentityRef.current = !!brandIdentity;
  }, [brandIdentity]);

  // Manual resize sets the width only; content defines the height (no auto-fit
  // observer overwriting what the user chose).
  const handleResize = useCallback(
    (nextWidth: number) => {
      handleResizeWithDebounce(id, nextWidth, 'auto');
    },
    [id, handleResizeWithDebounce]
  );

  const handleFitToContent = useCallback(() => {
    fitToContent(id, 'auto', 'auto');
  }, [id, fitToContent]);

  // Format logo URL - handle both base64 strings and data URLs
  const logoImageUrl = logoBase64
    ? logoBase64.startsWith('http') || logoBase64.startsWith('data:')
      ? logoBase64
      : `data:image/png;base64,${logoBase64}`
    : nodeData.logoImage;

  // Format identity image URL - handle both base64 strings and data URLs
  const identityImageUrl =
    identityFileType === 'png' && identityBase64
      ? identityBase64.startsWith('http') || identityBase64.startsWith('data:')
        ? identityBase64
        : `data:image/png;base64,${identityBase64}`
      : undefined;

  const handleLogoFile = async (file: File | undefined) => {
    if (!file || !actions.brand.uploadLogo) return;

    const error = validateFile(file, 'image');
    if (error) {
      toast.error(error, { duration: 3000 });
      return;
    }

    try {
      const imageData = await fileToBase64(file);
      actions.brand.uploadLogo(id, imageData.base64);
      toast.success(t('canvasNodes.brandNode.logoUploadedSuccessfully'), { duration: 2000 });
    } catch (err: any) {
      toast.error(err?.message || t('canvasNodes.logoNode.failedToProcessLogo'), {
        duration: 5000,
      });
    }
  };

  const handleIdentityFile = async (file: File | undefined) => {
    if (!file || !actions.brand.updateData) return;

    const error = validateFile(file, ['image', 'pdf']);
    if (error) {
      toast.error(error, { duration: 3000 });
      return;
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    try {
      let base64: string;
      let fileType: 'pdf' | 'png';

      if (isPdf) {
        const validation = validatePdfFile(file);
        if (!validation.isValid) {
          toast.error(validation.error || t('canvasNodes.shared.invalidPdf'), { duration: 3000 });
          return;
        }
        base64 = await pdfToBase64(file);
        fileType = 'pdf';
      } else {
        const imageData = await fileToBase64(file);
        base64 = imageData.base64;
        fileType = 'png';
      }
      // Update node with the uploaded file
      if (actions.brand.updateData) {
        if (fileType === 'pdf') {
          actions.brand.updateData(id, {
            identityPdfBase64: base64,
            identityImageBase64: undefined,
            identityFileType: 'pdf',
          });
        } else {
          actions.brand.updateData(id, {
            identityImageBase64: base64,
            identityPdfBase64: undefined,
            identityFileType: 'png',
          });
        }
      }
      toast.success(t('common.success'), { duration: 2000 });
    } catch (error: any) {
      toast.error(error?.message || t('canvas.failedToProcessImage'), { duration: 5000 });
      console.error('Failed to process identity file:', error);
    }
  };

  const updateColors = useCallback(
    (newColors: BrandIdentity['colors']) => {
      if (!actions.brand.updateData || !brandIdentity) return;

      actions.brand.updateData(id, {
        brandIdentity: {
          ...brandIdentity,
          colors: newColors,
        },
      });
    },
    [nodeData, id, brandIdentity]
  );

  const handleColorChange = (
    category: keyof BrandIdentity['colors'],
    index: number,
    newColor: string
  ) => {
    if (!brandIdentity) return;

    const currentCategory = [...brandIdentity.colors[category]];
    currentCategory[index] = newColor;

    updateColors({
      ...brandIdentity.colors,
      [category]: currentCategory,
    });
  };

  const handleColorDelete = (category: keyof BrandIdentity['colors'], index: number) => {
    if (!brandIdentity) return;

    const currentCategory = [...brandIdentity.colors[category]];
    currentCategory.splice(index, 1);

    updateColors({
      ...brandIdentity.colors,
      [category]: currentCategory,
    });
  };

  const handleColorAdd = (category: keyof BrandIdentity['colors']) => {
    if (!brandIdentity) return;

    const currentCategory = [...brandIdentity.colors[category]];
    currentCategory.push('#000000');

    updateColors({
      ...brandIdentity.colors,
      [category]: currentCategory,
    });
  };

  const manuallyExtractColors = async () => {
    if (!logoBase64) return;

    try {
      const normalizedLogo = await normalizeImageToBase64(logoBase64);
      const extracted = await extractColors(normalizedLogo, 'image/png', 10, false);

      if (extracted && extracted.colors && extracted.colors.length > 0 && brandIdentity) {
        const colors = extracted.colors;
        const primary = colors.slice(0, 3);
        const secondary = colors.slice(3, 7);
        const accent = colors.slice(7);

        updateColors({
          primary,
          secondary,
          accent,
        });
        toast.success(t('canvasNodes.brandNode.colorsExtractedSuccessfully'));
      }
    } catch (e) {
      console.error(e);
      toast.error(t('canvasNodes.brandNode.failedToExtractColors'));
    }
  };

  const handleAnalyze = useCallback(async () => {
    if (!actions.brand.analyze || !logoBase64 || !identityBase64 || !identityFileType) {
      if (!logoBase64) {
        toast.error(t('canvasNodes.brandNode.pleaseUploadLogoFirst'), { duration: 3000 });
      }
      if (!identityBase64) {
        toast.error(t('canvasNodes.brandNode.pleaseUploadPdfOrPngFirst'), { duration: 3000 });
      }
      return;
    }

    try {
      const normalizedLogo = await normalizeImageToBase64(logoBase64);
      const normalizedIdentity = await normalizeImageToBase64(identityBase64);

      if (!normalizedLogo || !normalizedIdentity) {
        throw new Error(t('canvas.failedToProcessImage'));
      }

      await actions.brand.analyze(id, normalizedLogo, normalizedIdentity, identityFileType);

      // We don't automatically override colors here to avoid race conditions with standard analysis,
      // but we provide the "Extract from Logo" button for users to upgrade/fix the color palette manually.
    } catch (error) {
      console.error('Analysis failed:', error);
      toast.error(t('canvasNodes.brandNode.analysisFailed'), { duration: 3000 });
    }
  }, [nodeData, id, logoBase64, identityBase64, identityFileType, t]);

  const handleRemoveLogo = () => {
    if (actions.brand.updateData) {
      actions.brand.updateData(id, { logoBase64: undefined, logoImage: undefined });
    }
  };

  const handleRemoveIdentity = () => {
    if (actions.brand.updateData) {
      actions.brand.updateData(id, {
        identityPdfBase64: undefined,
        identityPdfUrl: undefined,
        identityImageBase64: undefined,
        identityImageUrl: undefined,
        identityFileType: undefined,
      });
    }
  };

  const canAnalyze = !!(logoBase64 && identityBase64 && identityFileType && !isAnalyzing);

  const renderColorCategory = (
    title: string,
    category: keyof BrandIdentity['colors'],
    colors: string[]
  ) => {
    const isEditing = editingCategory === category;

    return (
      <div className="mb-3 last:mb-0">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-neutral-500 text-2xs">{title}</span>
          {isEditing ? (
            <NodeHeaderIconButton
              className="h-6 w-6"
              onClick={(e) => {
                e.stopPropagation();
                setEditingCategory(null);
              }}
              aria-label={t('common.done')}
              title={t('common.done')}
            >
              <Check size={12} />
            </NodeHeaderIconButton>
          ) : (
            <NodeHeaderIconButton
              className="h-6 w-6"
              onClick={(e) => {
                e.stopPropagation();
                setEditingCategory(category);
              }}
              aria-label={t('common.edit')}
              title={t('common.edit')}
            >
              <Edit2 size={12} />
            </NodeHeaderIconButton>
          )}
        </div>

        {isEditing ? (
          <div className="space-y-1.5">
            {colors.map((color, idx) => (
              <ColorEditRow
                key={`${category}-${idx}`}
                color={color}
                onChange={(newColor) => handleColorChange(category, idx, newColor)}
                onDelete={() => handleColorDelete(category, idx)}
              />
            ))}
            <NodeButton
              variant="ghost"
              size="xs"
              className="w-full h-6 text-2xs text-neutral-500 hover:text-neutral-300"
              onClick={() => handleColorAdd(category)}
            >
              <Plus size={10} className="mr-1" /> {t('common.addColor')}
            </NodeButton>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {colors.map((color, idx) => (
              <button
                type="button"
                key={idx}
                className="nodrag nopan flex items-center gap-1 px-1.5 py-0.5 bg-neutral-950/50 rounded border-node border-neutral-700/30 cursor-pointer hover:border-neutral-500 transition-colors duration-[var(--dur-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={t('canvas.clickToEdit')}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingCategory(category);
                }}
              >
                <div
                  className="w-2.5 h-2.5 rounded-md border-node border-neutral-700/50"
                  style={{ backgroundColor: color }}
                />
                <span className="text-neutral-400 font-mono text-2xs">{color}</span>
              </button>
            ))}
            {colors.length === 0 && (
              <span className="text-2xs text-neutral-600">{t('common.noResults')}</span>
            )}
          </div>
        )}
      </div>
    );
  };

  const hasIdentity = !!(identityBase64 || nodeData.identityPdfUrl || nodeData.identityImageUrl);
  const analyzeBlockedReason = isAnalyzing
    ? undefined
    : !logoBase64
      ? hasIdentity
        ? t('canvasNodes.brandCore.analyzeNeedsLogo')
        : t('canvasNodes.brandCore.analyzeNeedsBoth')
      : !hasIdentity
        ? t('canvasNodes.brandCore.analyzeNeedsIdentity')
        : undefined;

  const menu: NodeMenuItem[] = [
    ...(actions.node.duplicate
      ? [
          {
            label: t('canvasNodes.shared.duplicate'),
            icon: Copy,
            onSelect: () => actions.node.duplicate?.(id),
          },
        ]
      : []),
    ...(actions.node.remove
      ? [
          {
            label: t('canvasNodes.shared.delete'),
            icon: Trash2,
            destructive: true,
            separated: true,
            onSelect: () => actions.node.remove?.(id),
          },
        ]
      : []),
  ];

  return (
    <NodeShell
      type="brand"
      selected={selected}
      dragging={dragging}
      width={width}
      icon={Palette}
      title={t('canvasNodes.brandNode.title')}
      menu={menu}
      onResize={(w) => handleResize(w)}
      onFitToContent={handleFitToContent}
      resizer={{ maxWidth: 2000, maxHeight: 4000 }}
      footer={
        <RunButton
          label={t('canvasNodes.brandNode.analyze')}
          loadingLabel={t('canvasNodes.brandCore.analyzing')}
          icon={Palette}
          onClick={handleAnalyze}
          isLoading={isAnalyzing}
          disabled={!canAnalyze}
          disabledReason={analyzeBlockedReason}
        />
      }
    >
      {/* Input Handles */}
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="logo-input"
        label={t('canvasNodes.brandNode.logo')}
        style={{ top: '90px' }}
      />
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="identity-input"
        label={t('canvasNodes.brandNode.identity')}
        style={{ top: '180px' }}
      />

      {/* Output Handles */}
      <LabeledHandle
        type="source"
        position={Position.Right}
        id="logo-output"
        // label removed to reduce clutter
        style={{ top: '90px' }}
      />
      <LabeledHandle
        type="source"
        position={Position.Right}
        id="identity-output"
        // label removed to reduce clutter
        style={{ top: '180px' }}
      />
      <LabeledHandle
        type="source"
        position={Position.Right}
        label={t('canvasNodes.brandNode.output')}
        style={{ top: '270px' }} // Keep label for main context output? Or remove? User said "hide image output handles".
        // The specific image handles are the ones creating clutter.
      />

      <div className="flex flex-col gap-[var(--node-gap)]">
        {/* Logo: the mark itself */}
        <div>
          <NodeLabel className="mb-1 text-2xs">{t('canvasNodes.brandNode.logoDna')}</NodeLabel>
          <p className="mb-2 text-2xs text-neutral-500">{t('canvasNodes.brandCore.logoHint')}</p>
          <MediaSlot
            value={logoImageUrl}
            accept="image/*"
            size="sm"
            icon={UploadCloud}
            label={t('canvasNodes.brandCore.uploadLogo')}
            onFiles={(files) => handleLogoFile(files[0])}
            onRemove={!connectedLogo ? handleRemoveLogo : undefined}
            disabled={!!connectedLogo}
            previewClassName="h-20 p-2"
            alt={t('canvasNodes.brandCore.logo')}
          />
        </div>

        {/* Identity guide: the system around the mark (PDF or PNG) */}
        <div>
          <NodeLabel className="mb-1 text-2xs">{t('canvasNodes.brandNode.identity')}</NodeLabel>
          <p className="mb-2 text-2xs text-neutral-500">
            {t('canvasNodes.brandCore.identityHint')}
          </p>
          {hasIdentity && !identityImageUrl ? (
            <div className="flex items-center gap-3 rounded-md border-node border-neutral-700/50 bg-neutral-900/40 p-2.5">
              <FileText size={18} aria-hidden="true" className="shrink-0 text-neutral-400" />
              <div className="min-w-0 flex-1">
                <div className="text-2xs text-neutral-400">{t('common.fileFound')}</div>
                <div className="truncate text-2xs text-neutral-500">
                  {connectedIdentity ? t('common.referenceDocument') : t('common.localUpload')}
                </div>
              </div>
              {!connectedIdentity && (
                <NodeHeaderIconButton
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveIdentity();
                  }}
                  aria-label={t('canvasNodes.brandNode.removeIdentityGuide')}
                  title={t('canvasNodes.brandNode.removeIdentityGuide')}
                >
                  <Trash2 size={14} />
                </NodeHeaderIconButton>
              )}
            </div>
          ) : (
            <MediaSlot
              value={identityImageUrl}
              accept="application/pdf,image/png,image/jpeg,image/jpg"
              size="sm"
              icon={FileText}
              label={t('canvasNodes.brandCore.uploadIdentity')}
              onFiles={(files) => handleIdentityFile(files[0])}
              onRemove={!connectedIdentity ? handleRemoveIdentity : undefined}
              disabled={!!connectedIdentity}
              previewClassName="h-24"
              alt={t('canvasNodes.brandNode.identity')}
            />
          )}
        </div>

        {/* Brand Identity Display */}
        {brandIdentity && (
          <NodeSection
            title={t('canvasNodes.brandNode.extractedIdentity')}
            open={isExpanded}
            onOpenChange={setIsExpanded}
          >
            <div className="space-y-3 text-2xs">
              {/* Colors */}
              <div className="p-2.5 rounded-md bg-neutral-900/40 border-node border-neutral-700/20">
                <div className="flex items-center justify-between mb-2">
                  <NodeLabel className="text-2xs">
                    {t('canvasNodes.brandNode.paletteMatrix')}
                  </NodeLabel>
                  <NodeButton
                    variant="ghost"
                    size="xs"
                    className="h-5 text-2xs px-1.5"
                    onClick={manuallyExtractColors}
                    disabled={!logoBase64}
                  >
                    {t('canvasNodes.brandNode.refineFromLogo')}
                  </NodeButton>
                </div>

                <div className="space-y-3">
                  {renderColorCategory(
                    t('canvasNodes.brandCore.primary'),
                    'primary',
                    brandIdentity.colors.primary
                  )}
                  {renderColorCategory(
                    t('canvasNodes.brandCore.secondary'),
                    'secondary',
                    brandIdentity.colors.secondary
                  )}
                  {renderColorCategory(
                    t('canvasNodes.brandCore.accent'),
                    'accent',
                    brandIdentity.colors.accent
                  )}
                </div>
              </div>

              {/* Typography */}
              {brandIdentity.typography.primary && (
                <div className="p-2.5 rounded-md bg-neutral-900/40 border-node border-neutral-700/20">
                  <NodeLabel className="text-2xs mb-1.5">
                    {t('canvasNodes.brandNode.typography')}
                  </NodeLabel>
                  <div className="space-y-1">
                    <div className="text-neutral-300 text-2xs">
                      {brandIdentity.typography.primary}
                    </div>
                    {brandIdentity.typography.secondary && (
                      <div className="text-neutral-500 text-2xs">
                        {brandIdentity.typography.secondary}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Personality */}
              {(brandIdentity.personality.tone || brandIdentity.personality.feeling) && (
                <div className="p-2.5 rounded-md bg-neutral-900/40 border-node border-neutral-700/20">
                  <NodeLabel className="text-2xs mb-1.5">
                    {t('canvasNodes.brandNode.persona')}
                  </NodeLabel>
                  <div className="space-y-1.5 text-2xs text-neutral-400">
                    {brandIdentity.personality.tone && (
                      <div>
                        <span className="text-neutral-600 text-2xs mr-1.5">
                          {t('canvasNodes.brandNode.tone')}
                        </span>
                        {brandIdentity.personality.tone}
                      </div>
                    )}
                    {brandIdentity.personality.feeling && (
                      <div>
                        <span className="text-neutral-600 text-2xs mr-1.5">
                          {t('canvasNodes.brandNode.feeling')}
                        </span>
                        {brandIdentity.personality.feeling}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Visual Elements */}
              {brandIdentity.visualElements.length > 0 && (
                <div className="p-2.5 rounded-md bg-neutral-900/40 border-node border-neutral-700/20">
                  <NodeLabel className="text-2xs mb-1.5">
                    {t('canvasNodes.brandNode.visualLanguage')}
                  </NodeLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {brandIdentity.visualElements.slice(0, 8).map((element, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 bg-neutral-950/50 rounded text-2xs text-neutral-400 border-node border-neutral-700/30"
                      >
                        {element}
                      </span>
                    ))}
                    {brandIdentity.visualElements.length > 8 && (
                      <span className="text-neutral-500 text-2xs">
                        +{brandIdentity.visualElements.length - 8}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </NodeSection>
        )}
      </div>
    </NodeShell>
  );
});

BrandNode.displayName = 'BrandNode';
