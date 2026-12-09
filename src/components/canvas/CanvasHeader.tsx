import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { BackButton } from '@/components/ui/BackButton';
import {
  Share2,
  ChevronRight,
  Settings,
  Users,
  Save,
  FolderOpen,
  Download,
  Check,
  FileJson,
  Upload,
  Palette,
  MoreHorizontal,
  Loader2,
  AlertCircle,
} from '@/lib/ui/icons';
import { Tooltip } from '@/components/ui/Tooltip';
import { useCanvasSaveStatus } from './canvasSaveStatus';
import { useTranslation } from '@/hooks/useTranslation';
import { useLayout } from '@/hooks/useLayout';
import { AuthButton } from '../AuthButton';
import { CanvasSettingsModal } from './CanvasSettingsModal';
import { ShareModal } from './ShareModal';
import { useCanvasHeader } from './CanvasHeaderContext';
import { BrandSelector } from './BrandSelector';
import { BrandGuidelineWizardModal } from '../mockupmachine/BrandGuidelineWizardModal';
import { useBrandKit } from '@/contexts/BrandKitContext';
import { canvasApi } from '@/services/canvasApi';
import { cn } from '@/lib/utils';
import { formatDate } from '@/utils/localeUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface CanvasHeaderProps {
  onBack: () => void;
  onSettingsClick?: () => void;
}

export const CanvasHeader: React.FC<CanvasHeaderProps> = ({ onBack, onSettingsClick }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { subscriptionStatus: contextSubscriptionStatus, onCreditPackagesModalOpen } = useLayout();
  const {
    projectName,
    onProjectNameChange,
    projectId,
    linkedGuidelineId,
    onLinkedGuidelineChange,
    shareId,
    isCollaborative,
    canEdit,
    canView,
    setShareId,
    setIsCollaborative,
    setCanEdit,
    setCanView,
    backgroundColor,
    setBackgroundColor,
    gridColor,
    setGridColor,
    showGrid,
    setShowGrid,
    showMinimap,
    setShowMinimap,
    showControls,
    setShowControls,
    cursorColor,
    setCursorColor,
    brandCyan,
    setBrandCyan,
    experimentalMode,
    setExperimentalMode,
    edgeStyle,
    setEdgeStyle,
    edgeStrokeWidth,
    setEdgeStrokeWidth,
    onImportCommunityPreset,
    onSaveWorkflow,
    onLoadWorkflow,
    onExportImagesRequest,
    onExportAllImagesRequest,
    onExportJson,
    onImportJson,
    activeSidePanel,
    setActiveSidePanel,
  } = useCanvasHeader();

  const [isEditing, setIsEditing] = useState(false);
  const [localName, setLocalName] = useState(projectName || 'Untitled');
  const inputRef = useRef<HTMLInputElement>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showBrandWizard, setShowBrandWizard] = useState(false);
  const { openLibrary: openBrandLibrary } = useBrandKit();
  const { status: saveStatus, lastSavedAt } = useCanvasSaveStatus();

  // Common button classes
  const headerButtonClass =
    'h-9 w-9 p-0 border rounded-[10px] flex items-center justify-center bg-card hover:bg-accent text-muted-foreground hover:text-foreground border-border hover:border-border-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-[color,background-color,border-color] duration-[var(--dur-fast)] ease-[var(--ease-out)]';
  const activeHeaderButtonClass = 'bg-muted text-foreground border-ring';

  // Handle share button click
  const handleShareClick = useCallback(() => {
    if (projectId) {
      setShowShareModal(true);
    }
  }, [projectId]);

  // Handle share update - reload project data from backend
  const handleShareUpdate = useCallback(async () => {
    if (projectId) {
      try {
        const project = await canvasApi.getById(projectId);
        setShareId(project.shareId || null);
        setIsCollaborative(project.isCollaborative || false);
        setCanEdit(Array.isArray(project.canEdit) ? project.canEdit : []);
        setCanView(Array.isArray(project.canView) ? project.canView : []);
      } catch (error) {
        console.error('Failed to reload project:', error);
      }
    }
  }, [projectId, setShareId, setIsCollaborative, setCanEdit, setCanView]);

  // Sync localName with projectName when not editing
  useEffect(() => {
    if (!isEditing) {
      setLocalName(projectName || 'Untitled');
    }
  }, [projectName, isEditing]);

  // Focus and select input when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // Generate a generic project name with timestamp
  const generateGenericName = useCallback(() => {
    const now = new Date();
    const date = formatDate(now);
    const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Projeto - ${date} ${time}`;
  }, []);

  // Handle saving the project name
  const handleSaveProjectName = useCallback(() => {
    setIsEditing(false);
    const trimmedName = localName?.trim();

    // If empty, generate a generic name
    if (!trimmedName) {
      const genericName = generateGenericName();
      setLocalName(genericName);
      if (onProjectNameChange) {
        onProjectNameChange(genericName);
      }
      return;
    }

    // Validate and save if changed
    if (trimmedName !== projectName && onProjectNameChange) {
      onProjectNameChange(trimmedName);
    } else {
      // Revert to original name if unchanged
      setLocalName(projectName || generateGenericName());
    }
  }, [localName, projectName, onProjectNameChange, generateGenericName]);

  /**
   * `localName` holds the PERSISTED value — including the literal `'Untitled'`
   * sentinel the backend writes as the default project name — because it feeds
   * `onProjectNameChange` (autosave/rename). Only the rendered label is
   * localized; translating the state would write "Projeto sem nome" /
   * "Unnamed project" into the same Mongo `name` field, breaking name filtering
   * and the export→import round-trip.
   */
  const displayName = !localName || localName === 'Untitled' ? t('canvas.untitled') : localName;

  // Handle keyboard shortcuts in edit mode
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        handleSaveProjectName();
      } else if (e.key === 'Escape') {
        setIsEditing(false);
        setLocalName(projectName || generateGenericName());
      }
    },
    [handleSaveProjectName, projectName, generateGenericName]
  );

  return (
    <div className="fixed top-0 left-0 right-0 z-50 bg-background/95 backdrop-blur-sm border-b border-border">
      <div className="px-2 sm:px-4 md:px-6 flex items-center justify-between h-12 gap-2 py-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Tooltip content={t('common.back')} position="bottom">
            <BackButton onClick={onBack} className="mb-0 flex-shrink-0" />
          </Tooltip>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
            <Button
              variant="ghost"
              onClick={() => navigate('/canvas')}
              className="hover:text-foreground transition-colors truncate cursor-pointer"
            >
              {t('canvas.title')}
            </Button>
            <ChevronRight size={12} className="flex-shrink-0 text-muted-foreground" />
            {isEditing ? (
              <Input
                ref={inputRef}
                type="text"
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                onBlur={handleSaveProjectName}
                onKeyDown={handleKeyDown}
                className="text-xs text-foreground bg-transparent border-b border-border focus:border-ring focus:outline-none px-1 min-w-[80px] sm:min-w-[100px] max-w-[200px] sm:max-w-none"
              />
            ) : (
              <span
                onClick={() => setIsEditing(true)}
                className="text-foreground truncate cursor-text transition-colors"
                title={displayName}
              >
                {displayName}
              </span>
            )}
            <SaveStatusIndicator status={saveStatus} lastSavedAt={lastSavedAt} />
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="flex items-center gap-1.5 mr-1">
            <BrandSelector
              value={linkedGuidelineId}
              onChange={(id) => onLinkedGuidelineChange?.(id)}
              onAddClick={() => setShowBrandWizard(true)}
              className="hidden sm:flex h-9"
            />
            <Tooltip content={t('mockup.openMediaLibrary')} position="bottom">
              <Button
                variant="ghost"
                onClick={() => openBrandLibrary()}
                disabled={!linkedGuidelineId}
                className={cn(
                  headerButtonClass,
                  'hover:border-neutral-600/30 flex-shrink-0 disabled:opacity-30'
                )}
                aria-label={t('mockup.openMediaLibrary')}
              >
                <Palette size={16} />
              </Button>
            </Tooltip>
          </div>

          {projectId && (
            <Tooltip content={t('canvas.share')} position="bottom">
              <Button
                variant="ghost"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleShareClick();
                }}
                className={cn(headerButtonClass, isCollaborative ? activeHeaderButtonClass : '')}
                aria-label={t('canvas.share')}
                type="button"
              >
                <Share2 size={16} />
              </Button>
            </Tooltip>
          )}
          <Tooltip content={t('canvasHeader.communityPresets')} position="bottom">
            <Button
              variant="ghost"
              onClick={() => {
                if (activeSidePanel === 'community-presets') {
                  setActiveSidePanel(null);
                } else {
                  setActiveSidePanel('community-presets');
                }
              }}
              className={cn(
                headerButtonClass,
                activeSidePanel === 'community-presets' ? activeHeaderButtonClass : ''
              )}
              aria-label={t('canvasHeader.communityPresets')}
              aria-pressed={activeSidePanel === 'community-presets'}
            >
              <Users size={16} />
            </Button>
          </Tooltip>

          {/* Download menu — click to open (Radix); the old hover menu closed in the gap */}
          <DropdownMenu>
            <Tooltip content={t('canvas.download')} position="bottom">
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className={headerButtonClass}
                  aria-label={t('canvas.download')}
                >
                  <Download size={16} />
                </Button>
              </DropdownMenuTrigger>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-52 z-[60]">
              <DropdownMenuItem
                onSelect={() => onExportImagesRequest?.()}
                className="gap-2 text-xs"
              >
                <Download size={12} className="text-muted-foreground" />
                {t('canvas.downloadMenu.exportImages')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => onExportAllImagesRequest?.()}
                className="gap-2 text-xs"
              >
                <Check size={12} className="text-muted-foreground" />
                {t('canvas.downloadMenu.exportAllPng')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onExportJson?.()} className="gap-2 text-xs">
                <FileJson size={12} className="text-muted-foreground" />
                {t('canvas.downloadMenu.exportJson')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onImportJson?.()} className="gap-2 text-xs">
                <Upload size={12} className="text-muted-foreground" />
                {t('canvas.downloadMenu.importJson')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Overflow: rarely used project actions. Autosave is the truth, so the
              floppy that meant "save as workflow" lives here, with its real name. */}
          {(onSaveWorkflow || onLoadWorkflow) && (
            <DropdownMenu>
              <Tooltip content={t('canvasHeader.moreActions')} position="bottom">
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className={headerButtonClass}
                    aria-label={t('canvasHeader.moreActions')}
                  >
                    <MoreHorizontal size={16} />
                  </Button>
                </DropdownMenuTrigger>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-52 z-[60]">
                {onSaveWorkflow && (
                  <DropdownMenuItem onSelect={() => onSaveWorkflow?.()} className="gap-2 text-xs">
                    <Save size={12} className="text-muted-foreground" />
                    {t('canvasHeader.saveAsWorkflow')}
                  </DropdownMenuItem>
                )}
                {onLoadWorkflow && (
                  <DropdownMenuItem onSelect={() => onLoadWorkflow?.()} className="gap-2 text-xs">
                    <FolderOpen size={12} className="text-muted-foreground" />
                    {t('workflows.loadWorkflow')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <AuthButton
            subscriptionStatus={contextSubscriptionStatus}
            onCreditsClick={() => onCreditPackagesModalOpen?.()}
          />
          <Tooltip content={t('canvas.settings')} position="bottom">
            <Button
              variant="ghost"
              onClick={() => {
                if (onSettingsClick) {
                  onSettingsClick();
                } else {
                  setShowSettingsModal(true);
                }
              }}
              className={headerButtonClass}
              aria-label={t('canvas.settings')}
            >
              <Settings size={14} />
            </Button>
          </Tooltip>
        </div>
      </div>

      {showSettingsModal &&
        createPortal(
          <CanvasSettingsModal
            isOpen={showSettingsModal}
            onClose={() => setShowSettingsModal(false)}
            backgroundColor={backgroundColor}
            onBackgroundColorChange={setBackgroundColor}
            gridColor={gridColor}
            onGridColorChange={setGridColor}
            showGrid={showGrid}
            onShowGridChange={setShowGrid}
            showMinimap={showMinimap}
            onShowMinimapChange={setShowMinimap}
            showControls={showControls}
            onShowControlsChange={setShowControls}
            cursorColor={cursorColor}
            onCursorColorChange={setCursorColor}
            brandCyan={brandCyan}
            onBrandCyanChange={setBrandCyan}
            experimentalMode={experimentalMode}
            onExperimentalModeChange={setExperimentalMode}
            edgeStyle={edgeStyle}
            onEdgeStyleChange={setEdgeStyle}
            edgeStrokeWidth={edgeStrokeWidth}
            onEdgeStrokeWidthChange={setEdgeStrokeWidth}
          />,
          document.body
        )}

      {/* Share Modal */}
      {projectId && (
        <ShareModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          projectId={projectId}
          shareId={shareId}
          isCollaborative={isCollaborative}
          canEdit={canEdit}
          canView={canView}
          onShareUpdate={handleShareUpdate}
        />
      )}

      {/* Brand Guideline Wizard */}
      <BrandGuidelineWizardModal
        isOpen={showBrandWizard}
        onClose={() => setShowBrandWizard(false)}
        onSuccess={(id) => {
          onLinkedGuidelineChange?.(id);
          setShowBrandWizard(false);
        }}
      />
    </div>
  );
};

/** Real save state from autosave: Salvando… / Salvo / Não salvo / Erro. */
const SaveStatusIndicator: React.FC<{
  status: ReturnType<typeof useCanvasSaveStatus>['status'];
  lastSavedAt: Date | null;
}> = ({ status, lastSavedAt }) => {
  const { t } = useTranslation();
  if (status === 'idle') return null;

  const time = lastSavedAt
    ? lastSavedAt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : null;
  const label =
    status === 'saving'
      ? t('canvasHeader.saveStatus.saving')
      : status === 'saved'
        ? t('canvasHeader.saveStatus.saved')
        : status === 'error'
          ? t('canvasHeader.saveStatus.error')
          : t('canvasHeader.saveStatus.unsaved');
  const title =
    status === 'saved' && time ? `${t('canvasHeader.saveStatus.savedAt')} ${time}` : label;

  return (
    <span
      role="status"
      aria-live="polite"
      title={title}
      className={cn(
        'ml-2 hidden shrink-0 items-center gap-1 text-2xs sm:flex',
        status === 'error' ? 'text-destructive' : 'text-muted-foreground'
      )}
    >
      {status === 'saving' && <Loader2 size={11} className="animate-spin" />}
      {status === 'saved' && <Check size={11} />}
      {status === 'error' && <AlertCircle size={11} />}
      {status === 'dirty' && <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />}
      {label}
    </span>
  );
};
