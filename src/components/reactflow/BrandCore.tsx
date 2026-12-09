import React, { useState, useCallback, memo, useEffect, useRef, useMemo } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Position, type NodeProps } from '@xyflow/react';
import { LabeledHandle } from './shared/LabeledHandle';
import { Palette, Copy, Check, FileText, X, Trash2, UploadCloud } from '@/lib/ui/icons';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import type { BrandCoreData } from '@/types/reactFlow';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { NodeHeaderIconButton } from './shared/node-header';
import { NodeLabel } from './shared/node-label';
import { NodeSection } from './shared/NodeSection';
import { MediaSlot } from './shared/MediaSlot';
import { RunButton } from './shared/RunButton';
import { useTranslation } from '@/hooks/useTranslation';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';
import { fileToBase64, validateFile } from '@/utils/fileUtils';
import { pdfToBase64, validatePdfBase64Size, validatePdfFile } from '@/utils/pdfUtils';
import { normalizeImageToBase64 } from '@/services/reactFlowService';
import { consolidateStrategiesToText } from '@/services/brandPromptService';
import { copyToClipboard } from '@/utils/clipboard';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const BrandCore = memo(({ data, selected, id, dragging, width }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const nodeData = data as BrandCoreData;
  const { handleResize: resizeNode } = useNodeResize();

  const connectedLogo = nodeData.connectedLogo;
  const connectedPdf = nodeData.connectedPdf;
  const connectedImage = nodeData.connectedImage;
  const connectedStrategies = nodeData.connectedStrategies || [];
  const brandIdentity = nodeData.brandIdentity;

  const [isExpandedVisual, setIsExpandedVisual] = useState(false);
  const [isExpandedStrategic, setIsExpandedStrategic] = useState(false);
  const [isExpandedBrandIdentity, setIsExpandedBrandIdentity] = useState(!!brandIdentity);
  const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null);
  const visualPrompts = nodeData.visualPrompts;
  const strategicPrompts = nodeData.strategicPrompts;
  const isAnalyzing = nodeData.isAnalyzing || false;
  const isGeneratingPrompts = nodeData.isGeneratingPrompts || false;

  // Support for direct upload (when not connected via handles)
  const uploadedLogo = nodeData.uploadedLogo;
  const uploadedIdentity = nodeData.uploadedIdentity;
  const uploadedIdentityUrl = nodeData.uploadedIdentityUrl; // URL do R2 para PDF
  const uploadedIdentityType = nodeData.uploadedIdentityType;

  // Use connected values first, fallback to uploaded values
  const logoBase64 = connectedLogo || uploadedLogo;
  // Para identity: priorizar connected, depois uploadedIdentityUrl (R2), depois uploadedIdentity (base64)
  const identityBase64 =
    connectedPdf ||
    connectedImage ||
    (uploadedIdentityUrl && uploadedIdentityType === 'pdf'
      ? uploadedIdentityUrl
      : uploadedIdentity);
  const identityType: 'pdf' | 'png' | undefined = connectedPdf
    ? 'pdf'
    : connectedImage
      ? 'png'
      : uploadedIdentityType;

  // Open the identity section once, when the analysis result first arrives. Depending on
  // the open state here re-opened it on every collapse, so it could never be closed.
  const hadIdentityRef = useRef(!!brandIdentity);
  useEffect(() => {
    if (brandIdentity && !hadIdentityRef.current) setIsExpandedBrandIdentity(true);
    hadIdentityRef.current = !!brandIdentity;
  }, [brandIdentity]);

  // Auto-generation is a PAID call. Fire it at most once per input (keyed by
  // content, not reference — node data is re-cloned on every handler sync).
  // After a failure the effect would otherwise re-fire forever (the result
  // stays empty), burning credits; the user retries manually instead.
  const brandIdentityKey = useMemo(
    () => (brandIdentity ? JSON.stringify(brandIdentity) : ''),
    [brandIdentity]
  );
  const strategiesKey = useMemo(
    () => (connectedStrategies.length > 0 ? JSON.stringify(connectedStrategies) : ''),
    [connectedStrategies]
  );
  const autoVisualKeyRef = useRef<string | null>(null);
  const autoStrategicKeyRef = useRef<string | null>(null);

  // Auto-generate visual prompts when brandIdentity is available
  useEffect(() => {
    if (
      brandIdentityKey &&
      autoVisualKeyRef.current !== brandIdentityKey &&
      !visualPrompts &&
      !isGeneratingPrompts &&
      actions.brandCore.generateVisualPrompts
    ) {
      autoVisualKeyRef.current = brandIdentityKey;
      actions.brandCore.generateVisualPrompts(id);
    }
  }, [brandIdentityKey, visualPrompts, isGeneratingPrompts, id, nodeData]);

  // Auto-consolidate strategies when strategies are connected
  useEffect(() => {
    if (
      strategiesKey &&
      autoStrategicKeyRef.current !== strategiesKey &&
      !strategicPrompts?.consolidated &&
      actions.brandCore.generateStrategicPrompts
    ) {
      autoStrategicKeyRef.current = strategiesKey;
      actions.brandCore.generateStrategicPrompts(id);
    }
  }, [strategiesKey, strategicPrompts, id, nodeData]);

  const handleCopyPrompt = useCallback(
    (prompt: string, type: string) => {
      copyToClipboard(prompt);
      setCopiedPrompt(type);
      toast.success(t('canvasNodes.brandCore.promptCopied'), { duration: 2000 });
      setTimeout(() => setCopiedPrompt(null), 2000);
    },
    [t]
  );

  const handleLogoFile = async (file: File | undefined) => {
    if (!file || !actions.brandCore.updateData) return;

    const error = validateFile(file, 'image');
    if (error) {
      toast.error(error, { duration: 3000 });
      return;
    }

    try {
      const imageData = await fileToBase64(file);
      actions.brandCore.updateData(id, { uploadedLogo: imageData.base64 });
      toast.success(t('canvasNodes.brandCore.logoUploadedSuccessfully'), { duration: 2000 });
    } catch (err: any) {
      toast.error(err?.message || t('canvasNodes.logoNode.failedToProcessLogo'), {
        duration: 5000,
      });
    }
  };

  const handleIdentityFile = async (file: File | undefined) => {
    if (!file || !actions.brandCore.updateData) return;

    const validationError = validateFile(file, ['image', 'pdf']);
    if (validationError) {
      toast.error(validationError, { duration: 5000 });
      return;
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const fileType: 'pdf' | 'png' = isPdf ? 'pdf' : 'png';
    let base64: string;

    if (isPdf) {
      const pdfValidation = validatePdfFile(file);
      if (!pdfValidation.isValid) {
        toast.error(pdfValidation.error || t('canvasNodes.shared.invalidPdf'), { duration: 5000 });
        return;
      }
      try {
        base64 = await pdfToBase64(file);
      } catch (err: any) {
        toast.error(err?.message || t('canvasNodes.shared.failedToProcessPdf'), { duration: 5000 });
        return;
      }
    } else {
      try {
        base64 = (await fileToBase64(file)).base64;
      } catch (err: any) {
        toast.error(err?.message || t('canvasNodes.shared.failedToProcessImage'), {
          duration: 5000,
        });
        return;
      }
    }

    try {
      console.log('[BrandCore] Processing identity file upload', {
        nodeId: id,
        fileName: file.name,
        fileType,
        fileSize: file.size,
        hasOnUploadPdfToR2: !!actions.brandCore.uploadPdfToR2,
        hasOnUpdateData: !!actions.brandCore.updateData,
      });

      // Para PDF: fazer upload direto para R2 (não armazenar base64)
      if (fileType === 'pdf' && actions.brandCore.uploadPdfToR2) {
        // Validate base64 size before upload to prevent 413 errors
        const sizeValidation = validatePdfBase64Size(base64);
        if (!sizeValidation.isValid) {
          toast.error(sizeValidation.error || t('canvasNodes.shared.pdfTooLarge'), {
            duration: 5000,
          });
          return;
        }

        toast.loading(t('canvasNodes.shared.uploadingPdf'), { id: 'pdf-upload' });
        const pdfUrl = await actions.brandCore.uploadPdfToR2(id, base64);
        console.log('[BrandCore] PDF uploaded successfully to R2', { nodeId: id, pdfUrl });
        toast.success(t('canvasNodes.brandCore.pdfUploadedSuccessfully'), {
          id: 'pdf-upload',
          duration: 2000,
        });
      } else {
        // Para imagens PNG: armazenar base64 (menor que PDF)
        if (fileType === 'pdf' && !actions.brandCore.uploadPdfToR2) {
          console.warn(
            '[BrandCore] PDF upload requested but onUploadPdfToR2 handler not available, falling back to base64',
            { nodeId: id }
          );
        }
        actions.brandCore.updateData(id, {
          uploadedIdentity: base64,
          uploadedIdentityType: fileType,
        });
        console.log('[BrandCore] Identity file uploaded successfully', { nodeId: id, fileType });
        toast.success(
          t('canvasNodes.brandCore.fileUploadedSuccessfully', { type: fileType.toUpperCase() }),
          { duration: 2000 }
        );
      }
    } catch (error: any) {
      toast.error(error?.message || t('canvasNodes.shared.failedToProcessFile'), {
        duration: 5000,
      });
      console.error('[BrandCore] Failed to process identity file:', error);
    }
  };

  const handleRemoveLogo = () => {
    if (actions.brandCore.updateData) {
      actions.brandCore.updateData(id, { uploadedLogo: undefined });
    }
  };

  const handleRemoveIdentity = () => {
    if (actions.brandCore.updateData) {
      actions.brandCore.updateData(id, {
        uploadedIdentity: undefined,
        uploadedIdentityUrl: undefined,
        uploadedIdentityType: undefined,
      });
    }
  };

  const handleAnalyze = useCallback(async () => {
    if (!actions.brandCore.analyze || !logoBase64 || !identityBase64 || !identityType) {
      if (!logoBase64) {
        toast.error(t('canvasNodes.brandCore.pleaseUploadLogoFirst'), { duration: 3000 });
      }
      if (!identityBase64) {
        toast.error(t('canvasNodes.brandCore.pleaseUploadPdfOrPngFirst'), { duration: 3000 });
      }
      return;
    }

    if (identityType !== 'pdf' && identityType !== 'png') {
      toast.error(t('canvasNodes.brandCore.invalidIdentityType'), { duration: 3000 });
      return;
    }

    try {
      // Normalize images to base64 before sending to analysis
      const normalizedLogo = await normalizeImageToBase64(logoBase64);

      // For identity, only normalize if it's an image (PNG)
      // PDF handling might be different (usually direct URL or base64 depending on backend need)
      // Assuming onAnalyze expects base64 for images:
      let finalIdentity = identityBase64;
      if (identityType === 'png') {
        finalIdentity = await normalizeImageToBase64(identityBase64);
      }

      if (!normalizedLogo || !finalIdentity) {
        throw new Error(t('canvasNodes.shared.failedToPrepareImages'));
      }

      await actions.brandCore.analyze(id, normalizedLogo, finalIdentity, identityType);
    } catch (error) {
      console.error('Analysis failed:', error);
      toast.error(t('canvasNodes.shared.failedToPrepareImages'), { duration: 3000 });
    }
  }, [nodeData, id, logoBase64, identityBase64, identityType, t]);

  const hasLogo = !!logoBase64;
  const hasIdentity = !!identityBase64 || !!uploadedIdentityUrl;
  const hasStrategies = connectedStrategies.length > 0;
  const canAnalyze = hasLogo && hasIdentity && !brandIdentity && !isAnalyzing;

  const analyzeBlockedReason = !hasLogo
    ? hasIdentity
      ? t('canvasNodes.brandCore.analyzeNeedsLogo')
      : t('canvasNodes.brandCore.analyzeNeedsBoth')
    : !hasIdentity
      ? t('canvasNodes.brandCore.analyzeNeedsIdentity')
      : undefined;

  const logoPreview = logoBase64
    ? logoBase64.startsWith('data:') || logoBase64.startsWith('http')
      ? logoBase64
      : `data:image/png;base64,${logoBase64}`
    : undefined;
  const identityPreview =
    identityType === 'png' && identityBase64
      ? identityBase64.startsWith('data:') || identityBase64.startsWith('http')
        ? identityBase64
        : `data:image/png;base64,${identityBase64}`
      : undefined;
  const logoIsUploaded = !!uploadedLogo && !connectedLogo;
  const identityIsUploaded =
    !!(uploadedIdentity || uploadedIdentityUrl) && !connectedPdf && !connectedImage;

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

  const copyButton = (text: string, key: string) => (
    <NodeHeaderIconButton
      aria-label={t('canvasNodes.brandCore.copyPrompt')}
      title={t('canvasNodes.brandCore.copyPrompt')}
      onClick={(e) => {
        e.stopPropagation();
        handleCopyPrompt(text, key);
      }}
    >
      {copiedPrompt === key ? <Check size={12} className="text-success" /> : <Copy size={12} />}
    </NodeHeaderIconButton>
  );

  const promptBlock = (label: string, text: string, key: string, maxH = 'max-h-24') => (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <NodeLabel className="mb-0 text-2xs">{label}</NodeLabel>
        {copyButton(text, key)}
      </div>
      <div
        className={cn(
          'nowheel overflow-y-auto rounded-md border-node border-neutral-700/30 bg-neutral-900/50 p-2 text-2xs text-neutral-400 whitespace-pre-wrap',
          maxH
        )}
      >
        {text}
      </div>
    </div>
  );

  return (
    <NodeShell
      type="brandCore"
      selected={selected}
      dragging={dragging}
      width={width}
      icon={Palette}
      title={t('canvasNodes.brandCore.title')}
      menu={menu}
      onResize={(w) => resizeNode(id, w, 'auto')}
      footer={
        !brandIdentity && !isAnalyzing ? (
          <RunButton
            label={t('canvasNodes.brandCore.analyze')}
            icon={Palette}
            onClick={handleAnalyze}
            disabled={!canAnalyze}
            disabledReason={analyzeBlockedReason}
          />
        ) : undefined
      }
    >
      {/* Input Handles */}
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="image-input"
        label={t('canvasNodes.brandCore.logo')}
        style={{ top: '90px' }}
      />
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="pdf-input"
        label={t('canvasNodes.brandCore.identityGuide')}
        style={{ top: '180px' }}
      />
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="strategy-input"
        label={t('canvasNodes.brandCore.strategy')}
        style={{ top: '270px' }}
      />

      {/* Smart Output Handle - detects node type and provides appropriate data */}
      <LabeledHandle
        type="source"
        position={Position.Right}
        id="prompt-output"
        label={t('canvasNodes.brandCore.output')}
        style={{ top: '50px' }}
      />

      <div className="flex flex-col gap-[var(--node-gap)]">
        {/* Logo: the mark itself */}
        <div>
          <NodeLabel className="mb-1 text-2xs">{t('canvasNodes.brandCore.logo')}</NodeLabel>
          <p className="mb-2 text-2xs text-neutral-500">{t('canvasNodes.brandCore.logoHint')}</p>
          <MediaSlot
            value={logoPreview}
            accept="image/*"
            size="sm"
            icon={UploadCloud}
            label={t('canvasNodes.brandCore.uploadLogo')}
            onFiles={(files) => handleLogoFile(files[0])}
            onRemove={logoIsUploaded ? handleRemoveLogo : undefined}
            disabled={!!connectedLogo}
            previewClassName="h-20 p-2"
            alt={t('canvasNodes.brandCore.logo')}
          />
          {!hasLogo && (
            <p className="mt-1.5 text-2xs text-neutral-600">
              {t('canvasNodes.brandCore.orConnectLogoOrImageNode')}
            </p>
          )}
        </div>

        {/* Identity guide: the system around the mark */}
        <div>
          <NodeLabel className="mb-1 text-2xs">
            {t('canvasNodes.brandCore.identityGuide')}
          </NodeLabel>
          <p className="mb-2 text-2xs text-neutral-500">
            {t('canvasNodes.brandCore.identityHint')}
          </p>
          {hasIdentity && !identityPreview ? (
            <div className="flex items-center gap-3 rounded-md border-node border-neutral-700/50 bg-neutral-900/40 p-2.5">
              <FileText size={18} aria-hidden="true" className="shrink-0 text-neutral-400" />
              <div className="min-w-0 flex-1">
                <div className="text-2xs font-medium text-neutral-400">
                  {t('canvasNodes.brandCore.fileConnected', {
                    type: identityType?.toUpperCase() || 'PDF',
                  })}
                </div>
                <div className="truncate text-2xs text-neutral-500">
                  {connectedPdf
                    ? t('common.referenceDocument')
                    : connectedImage
                      ? t('canvasNodes.brandCore.styleReference')
                      : t('common.localUpload')}
                </div>
              </div>
              {identityIsUploaded && (
                <NodeHeaderIconButton
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveIdentity();
                  }}
                  aria-label={t('canvasNodes.brandCore.removeIdentityGuide')}
                  title={t('canvasNodes.brandCore.removeIdentityGuide')}
                >
                  <X size={14} />
                </NodeHeaderIconButton>
              )}
            </div>
          ) : (
            <MediaSlot
              value={identityPreview}
              accept="application/pdf,image/png,image/jpeg,image/jpg"
              size="sm"
              icon={FileText}
              label={t('canvasNodes.brandCore.uploadIdentity')}
              onFiles={(files) => handleIdentityFile(files[0])}
              onRemove={identityIsUploaded ? handleRemoveIdentity : undefined}
              disabled={!!(connectedPdf || connectedImage)}
              previewClassName="h-24"
              alt={t('canvasNodes.brandCore.identityGuide')}
            />
          )}
          {!hasIdentity && (
            <p className="mt-1.5 text-2xs text-neutral-600">
              {t('canvasNodes.brandCore.orConnectPdfOrImageNode')}
            </p>
          )}
        </div>

        {/* Strategy (optional, connected only) */}
        <div className="flex items-center gap-2 text-2xs">
          <span
            aria-hidden="true"
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              hasStrategies ? 'bg-success' : 'bg-neutral-600'
            )}
          />
          <span className="font-medium text-neutral-400">
            {t('canvasNodes.brandCore.strategy')}
          </span>
          <span className="truncate text-neutral-500">
            {hasStrategies
              ? t('canvasNodes.brandCore.strategiesConnected', {
                  count: connectedStrategies.length,
                })
              : t('canvasNodes.brandCore.connectStrategies')}
          </span>
        </div>

        {/* Analysis Status */}
        {isAnalyzing && (
          <div className="flex items-center justify-between gap-3 rounded-md border-node border-neutral-800 bg-muted px-3 py-2.5">
            <div className="flex items-center gap-3">
              <GlitchLoader size={12} />
              <span className="text-2xs font-medium text-foreground">
                {t('canvasNodes.brandCore.analyzing')}
              </span>
            </div>
            {actions.brandCore.cancelAnalyze && (
              <NodeHeaderIconButton
                onClick={(e) => {
                  e.stopPropagation();
                  actions.brandCore.cancelAnalyze?.(id);
                }}
                aria-label={t('canvasNodes.brandCore.cancelAnalysis')}
                title={t('canvasNodes.brandCore.cancelAnalysis')}
              >
                <X size={14} />
              </NodeHeaderIconButton>
            )}
          </div>
        )}

        {/* Brand Identity Display */}
        {brandIdentity && (
          <NodeSection
            title={t('canvasNodes.brandCore.identity')}
            open={isExpandedBrandIdentity}
            onOpenChange={setIsExpandedBrandIdentity}
          >
            <div className="space-y-4 text-2xs">
              {(brandIdentity.logo.colors.length > 0 ||
                brandIdentity.logo.style ||
                brandIdentity.logo.elements.length > 0) && (
                <div>
                  <NodeLabel className="mb-2 text-2xs">
                    {t('canvasNodes.brandCore.logoDna')}
                  </NodeLabel>
                  <div className="space-y-3">
                    {brandIdentity.logo.colors.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {brandIdentity.logo.colors.map((color, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-1.5 rounded border-node border-neutral-700/30 bg-neutral-950/40 px-2 py-1"
                          >
                            <div
                              className="h-2.5 w-2.5 rounded border-node border-border"
                              style={{ backgroundColor: color }}
                            />
                            <span className="font-mono text-2xs text-neutral-400">{color}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="space-y-1.5 leading-relaxed text-neutral-300">
                      {brandIdentity.logo.style && (
                        <div className="flex gap-2">
                          <span className="shrink-0 text-2xs text-neutral-500">
                            {t('canvasNodes.brandCore.style')}
                          </span>
                          <span>{brandIdentity.logo.style}</span>
                        </div>
                      )}
                      {brandIdentity.logo.elements.length > 0 && (
                        <div className="flex gap-2">
                          <span className="shrink-0 text-2xs text-neutral-500">
                            {t('canvasNodes.brandCore.traits')}
                          </span>
                          <span>{brandIdentity.logo.elements.join(', ')}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {(brandIdentity.colors.primary.length > 0 ||
                brandIdentity.colors.secondary.length > 0 ||
                brandIdentity.colors.accent.length > 0) && (
                <div>
                  <NodeLabel className="mb-2 text-2xs">
                    {t('canvasNodes.brandCore.palettes')}
                  </NodeLabel>
                  <div className="space-y-3">
                    {[
                      {
                        label: t('canvasNodes.brandCore.primary'),
                        palette: brandIdentity.colors.primary,
                      },
                      {
                        label: t('canvasNodes.brandCore.secondary'),
                        palette: brandIdentity.colors.secondary,
                      },
                      {
                        label: t('canvasNodes.brandCore.accent'),
                        palette: brandIdentity.colors.accent,
                      },
                    ].map(
                      ({ label, palette }) =>
                        palette.length > 0 && (
                          <div key={label} className="space-y-1.5">
                            <div className="text-2xs text-neutral-600">{label}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {palette.map((color, idx) => (
                                <div
                                  key={idx}
                                  className="h-6 w-6 rounded border-node border-border"
                                  title={color}
                                  style={{ backgroundColor: color }}
                                />
                              ))}
                            </div>
                          </div>
                        )
                    )}
                  </div>
                </div>
              )}

              {(brandIdentity.personality.tone ||
                brandIdentity.personality.feeling ||
                brandIdentity.personality.values?.length > 0) && (
                <div>
                  <NodeLabel className="mb-2 text-2xs">
                    {t('canvasNodes.brandCore.personality')}
                  </NodeLabel>
                  <div className="space-y-2.5 text-neutral-400">
                    <div className="grid grid-cols-2 gap-3">
                      {brandIdentity.personality.tone && (
                        <div className="space-y-0.5">
                          <span className="text-2xs text-neutral-600">
                            {t('canvasNodes.brandCore.tone')}
                          </span>
                          <div className="line-clamp-2 text-neutral-300">
                            {brandIdentity.personality.tone}
                          </div>
                        </div>
                      )}
                      {brandIdentity.personality.feeling && (
                        <div className="space-y-0.5">
                          <span className="text-2xs text-neutral-600">
                            {t('canvasNodes.brandCore.vibe')}
                          </span>
                          <div className="line-clamp-2 text-neutral-300">
                            {brandIdentity.personality.feeling}
                          </div>
                        </div>
                      )}
                    </div>
                    {brandIdentity.personality.values &&
                      brandIdentity.personality.values.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1.5">
                          {brandIdentity.personality.values.map((value, idx) => (
                            <span
                              key={idx}
                              className="rounded border-node border-neutral-800 bg-neutral-950/40 px-2 py-0.5 text-2xs text-neutral-400"
                            >
                              {value}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>
          </NodeSection>
        )}

        {/* Visual Prompts Section */}
        {visualPrompts && (
          <NodeSection
            title={t('canvasNodes.brandCore.visualPrompts')}
            open={isExpandedVisual}
            onOpenChange={setIsExpandedVisual}
          >
            <div className="space-y-3">
              {visualPrompts.mockupPrompt &&
                promptBlock(
                  t('canvasNodes.brandCore.mockupPrompt'),
                  visualPrompts.mockupPrompt,
                  'mockup',
                  'max-h-32'
                )}
              {visualPrompts.compositionPrompt &&
                promptBlock(
                  t('canvasNodes.brandCore.compositionPrompt'),
                  visualPrompts.compositionPrompt,
                  'composition'
                )}
              {visualPrompts.stylePrompt &&
                promptBlock(
                  t('canvasNodes.brandCore.stylePrompt'),
                  visualPrompts.stylePrompt,
                  'style'
                )}
            </div>
          </NodeSection>
        )}

        {/* Strategic Prompts Section */}
        {strategicPrompts?.consolidated && (
          <NodeSection
            title={t('canvasNodes.brandCore.strategicPrompts')}
            open={isExpandedStrategic}
            onOpenChange={setIsExpandedStrategic}
          >
            {promptBlock(
              t('canvasNodes.brandCore.consolidatedStrategy'),
              consolidateStrategiesToText(strategicPrompts.consolidated),
              'strategic',
              'max-h-64'
            )}
          </NodeSection>
        )}

        {/* Generating Prompts Status */}
        {isGeneratingPrompts && (
          <div className="flex items-center gap-3 rounded-md border-node border-neutral-800 bg-muted px-3 py-2">
            <GlitchLoader size={14} />
            <span className="text-xs text-foreground">
              {t('canvasNodes.brandCore.generatingPrompts')}
            </span>
          </div>
        )}
      </div>
    </NodeShell>
  );
});

BrandCore.displayName = 'BrandCore';
