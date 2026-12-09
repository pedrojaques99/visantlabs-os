/**
 * The brandbook's ONE editor: every section a chapter or "Mais configurações"
 * can open renders here, inside the same sheet. (It replaced the duplicate
 * "Editor avançado" — every field that lived only there is reachable now.)
 * Lazy-loaded: anonymous visitors never download it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { BrandGuideline } from '@/lib/figma-types';
import type { BrandEditorSection } from '@/components/brand/brandbook/chapters';
import { useBrandGuidelineEditor } from '@/contexts/BrandGuidelineEditorContext';
import { useIngestGuideline } from '@/hooks/queries/useBrandGuidelines';
import { useTranslation } from '@/hooks/useTranslation';
import { ConfirmationModal } from '@/components/ConfirmationModal';
import {
  IdentitySection,
  ColorsSection,
  TypographySection,
  EditorialSection,
  LogosSection,
  MediaSection,
  PillarsSection,
  ManifestoSection,
  ArchetypesSection,
  PersonasSection,
  VoiceSection,
  MensagemCentralSection,
  GraphicSystemSection,
  MarketResearchSection,
  ThemeSection,
  GradientSection,
  ShadowSection,
  BorderSection,
  MotionSection,
  TokensSection,
  AccessibilitySection,
  TagsSection,
  KnowledgeSection,
  FigmaLinkSection,
  DesignSystemOutputSection,
} from './sections';

interface Props {
  section: BrandEditorSection;
  guidelineId: string;
  initialLogos: BrandGuideline['logos'];
  initialMedia: BrandGuideline['media'];
}

const PublicSectionEditSheet: React.FC<Props> = ({
  section,
  guidelineId,
  initialLogos,
  initialMedia,
}) => {
  const { t } = useTranslation();
  const { draft, updateDraft } = useBrandGuidelineEditor();
  const [localLogos, setLocalLogos] = useState(initialLogos || []);
  const [localMedia, setLocalMedia] = useState(initialMedia || []);
  const [confirmReingest, setConfirmReingest] = useState(false);
  const ingest = useIngestGuideline();

  const logosInitRef = useRef(true);
  const mediaInitRef = useRef(true);

  useEffect(() => {
    if (logosInitRef.current) {
      logosInitRef.current = false;
      return;
    }
    updateDraft({ logos: localLogos });
  }, [localLogos]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mediaInitRef.current) {
      mediaInitRef.current = false;
      return;
    }
    updateDraft({ media: localMedia });
  }, [localMedia]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-ingest rewrites extracted fields from the website — confirm first (the
  // hook toasts on failure).
  const website = draft.identity?.website;
  const runReIngest = async () => {
    if (!website) return;
    toast.info(t('mockup.brandWizardExtracting'));
    await ingest.mutateAsync({ id: guidelineId, payload: { source: 'url', url: website } });
  };

  const span = '12';
  const common = { guideline: draft, onUpdate: updateDraft, span } as const;

  switch (section) {
    case 'identity':
      return (
        <>
          <IdentitySection
            {...common}
            onReIngest={website ? () => setConfirmReingest(true) : undefined}
          />
          <ConfirmationModal
            isOpen={confirmReingest}
            onClose={() => setConfirmReingest(false)}
            onConfirm={runReIngest}
            title={t('brandEditor.reingestConfirmTitle')}
            message={t('brandEditor.reingestConfirmBody', { site: website || '' })}
            confirmText={t('brandEditor.reingest')}
            variant="warning"
          />
        </>
      );
    case 'coreMessage':
      return <MensagemCentralSection {...common} />;
    case 'pillars':
      return <PillarsSection {...common} />;
    case 'manifesto':
      return <ManifestoSection {...common} />;
    case 'archetypes':
      return <ArchetypesSection {...common} />;
    case 'personas':
      return <PersonasSection {...common} />;
    case 'voiceValues':
      return <VoiceSection {...common} />;
    case 'colors':
      return <ColorsSection {...common} />;
    case 'typography':
      return <TypographySection {...common} />;
    case 'guidelines':
      return <EditorialSection {...common} />;
    case 'graphicSystem':
      return <GraphicSystemSection {...common} />;
    case 'marketResearch':
      return <MarketResearchSection {...common} />;
    case 'colorThemes':
      return <ThemeSection {...common} />;
    case 'gradients':
      return <GradientSection {...common} />;
    case 'shadows':
      return <ShadowSection {...common} />;
    case 'borders':
      return <BorderSection {...common} />;
    case 'motion':
      return <MotionSection {...common} />;
    case 'tokens':
      return <TokensSection {...common} />;
    case 'accessibility':
      return <AccessibilitySection {...common} />;
    case 'tags':
      return <TagsSection {...common} />;
    case 'figma':
      return <FigmaLinkSection {...common} />;
    case 'knowledge':
      return <KnowledgeSection guideline={draft} span={span} />;
    case 'designSystemOutput':
      return <DesignSystemOutputSection guideline={draft} span={span} />;
    case 'logos':
      return (
        <LogosSection
          guideline={draft}
          logos={localLogos}
          onLogosChange={setLocalLogos}
          span={span}
        />
      );
    case 'media':
      return (
        <MediaSection
          guidelineId={guidelineId}
          media={localMedia}
          logos={localLogos}
          onMediaChange={setLocalMedia}
          onLogosChange={setLocalLogos}
          span={span}
        />
      );
    default:
      return null;
  }
};

export default PublicSectionEditSheet;
