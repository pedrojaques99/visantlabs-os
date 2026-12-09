/**
 * Voz — how the brand speaks: the tone in its own words, the archetype(s)
 * behind it, the voice values, do / don't, real copy it has shipped, and who
 * it is talking to. Only what the data has.
 */
import React, { useState } from 'react';
import { Check, X } from '@/lib/ui/icons';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { getArchetypeImage } from '@/constants/archetypeImages';
import { Chapter, ChapterBody, HEADING_FONT, SubBlock } from './Chapter';
import type { BrandEditorSection, VisibleChapter } from './chapters';

const ArchetypeArt: React.FC<{ src?: string | null; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="mb-6 aspect-[3/4] w-full max-w-[200px] object-contain"
    />
  );
};

export const VoiceChapter: React.FC<{
  guideline: BrandGuideline;
  chapter: VisibleChapter;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
}> = ({ guideline, chapter, editing, onEdit }) => {
  const { t, tOr } = useTranslation();
  const gl = guideline.guidelines || {};
  const st = guideline.strategy || {};
  const archetypes = st.archetypes || [];
  const values = st.voiceValues || [];
  const copy = (st.copyExamples || []).filter((c) => c.text);
  const personas = st.personas || [];
  const dos = gl.dos || [];
  const donts = gl.donts || [];
  const toneEmpty = !gl.voice;

  return (
    <Chapter
      chapter={chapter}
      title={t('brandbook.chapter.voice')}
      rule={t('brandbook.voice.rule')}
      editing={editing}
      onEdit={onEdit}
    >
      <ChapterBody>
        <SubBlock
          title={t('brandView.voice')}
          section="guidelines"
          hasData={!!gl.voice}
          editing={editing}
          onEdit={onEdit}
        >
          <blockquote
            className="max-w-[30ch] text-2xl leading-snug tracking-tight md:text-4xl"
            style={HEADING_FONT}
          >
            {gl.voice}
          </blockquote>
        </SubBlock>

        <SubBlock
          title={t('brandView.archetypes')}
          section="archetypes"
          hasData={archetypes.length > 0}
          editing={editing}
          onEdit={onEdit}
        >
          <ul className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {archetypes.map((a, i) => (
              <li key={`${a.name}-${i}`}>
                <ArchetypeArt src={a.image || getArchetypeImage(a.name)} alt={a.name} />
                <h4 className="text-2xl leading-tight" style={HEADING_FONT}>
                  {a.name}
                </h4>
                {a.role && (
                  <p className="mt-1 text-sm text-[var(--brand-text)]/60">
                    {tOr(`brandbook.voice.archetypeRole.${a.role}`, a.role)}
                  </p>
                )}
                {a.description && (
                  <p className="mt-3 leading-relaxed text-[var(--brand-text)]/75">
                    {a.description}
                  </p>
                )}
                {!!a.examples?.length && (
                  <p className="mt-3 text-sm text-[var(--brand-text)]/60">
                    {a.examples.join(' · ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </SubBlock>

        <SubBlock
          title={t('brandbook.voice.values')}
          section="voiceValues"
          hasData={values.length > 0}
          editing={editing}
          onEdit={onEdit}
        >
          <ol className="grid gap-x-12 gap-y-12 md:grid-cols-2">
            {values.map((v, i) => (
              <li key={`${v.title}-${i}`} className="grid grid-cols-[2.5rem_1fr]">
                <span className="pt-1 text-sm tabular-nums text-[var(--brand-text)]/60">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <h4 className="text-2xl leading-tight" style={HEADING_FONT}>
                    {v.title}
                  </h4>
                  {v.description && (
                    <p className="mt-2 leading-relaxed text-[var(--brand-text)]/75">
                      {v.description}
                    </p>
                  )}
                  {v.example && (
                    <p className="mt-4 italic leading-relaxed text-[var(--brand-text)]/90">
                      “{v.example}”
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </SubBlock>

        <SubBlock
          section={toneEmpty ? undefined : 'guidelines'}
          hasData={dos.length > 0 || donts.length > 0}
          editing={editing}
          onEdit={onEdit}
        >
          <div className="grid gap-x-12 gap-y-12 md:grid-cols-2">
            {dos.length > 0 && (
              <div>
                <h3 className="mb-6 text-sm text-[var(--brand-text)]/60">{t('brandView.do')}</h3>
                <ul className="grid gap-4">
                  {dos.map((d, i) => (
                    <li key={i} className="grid grid-cols-[1.5rem_1fr] leading-relaxed">
                      <Check size={16} aria-hidden className="mt-1 text-success" />
                      <span className="text-[var(--brand-text)]/85">{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {donts.length > 0 && (
              <div>
                <h3 className="mb-6 text-sm text-[var(--brand-text)]/60">{t('brandView.dont')}</h3>
                <ul className="grid gap-4">
                  {donts.map((d, i) => (
                    <li key={i} className="grid grid-cols-[1.5rem_1fr] leading-relaxed">
                      <X size={16} aria-hidden className="mt-1 text-destructive" />
                      <span className="text-[var(--brand-text)]/85">{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </SubBlock>

        <SubBlock
          title={t('brandView.copyExamples')}
          hasData={copy.length > 0}
          editing={false}
          onEdit={onEdit}
        >
          <ul className="grid gap-10">
            {copy.map((c, i) => (
              <li key={i} className="max-w-[60ch]">
                {c.type && (
                  <p className="mb-2 text-sm text-[var(--brand-text)]/60">
                    {t(`brandbook.voice.copyType.${c.type}`)}
                  </p>
                )}
                {/* Long copy reads as copy, not as a display line. */}
                {c.type === 'body' || c.text.length > 90 ? (
                  <p className="text-lg leading-relaxed">“{c.text}”</p>
                ) : (
                  <p className="text-2xl leading-snug md:text-3xl" style={HEADING_FONT}>
                    “{c.text}”
                  </p>
                )}
              </li>
            ))}
          </ul>
        </SubBlock>

        <SubBlock
          title={t('brandView.personas')}
          section="personas"
          hasData={personas.length > 0}
          editing={editing}
          onEdit={onEdit}
        >
          <ul className="grid gap-x-12 gap-y-14 md:grid-cols-2">
            {personas.map((p, i) => (
              <li key={`${p.name}-${i}`}>
                <div className="flex items-center gap-4">
                  {p.image && (
                    <img
                      src={p.image}
                      alt=""
                      loading="lazy"
                      className="h-16 w-16 shrink-0 rounded-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <div className="min-w-0">
                    <h4 className="text-2xl leading-tight" style={HEADING_FONT}>
                      {p.name}
                    </h4>
                    {(p.age || p.occupation) && (
                      <p className="text-sm text-[var(--brand-text)]/60">
                        {[p.age, p.occupation].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                {p.bio && (
                  <p className="mt-4 leading-relaxed text-[var(--brand-text)]/75">{p.bio}</p>
                )}
                {(!!p.desires?.length || !!p.painPoints?.length) && (
                  <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                    {!!p.desires?.length && (
                      <div>
                        <dt className="mb-2 text-sm text-[var(--brand-text)]/60">
                          {t('brandView.desires')}
                        </dt>
                        <dd className="text-sm leading-relaxed text-[var(--brand-text)]/85">
                          {p.desires.join(' · ')}
                        </dd>
                      </div>
                    )}
                    {!!p.painPoints?.length && (
                      <div>
                        <dt className="mb-2 text-sm text-[var(--brand-text)]/60">
                          {t('brandView.painPoints')}
                        </dt>
                        <dd className="text-sm leading-relaxed text-[var(--brand-text)]/85">
                          {p.painPoints.join(' · ')}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
              </li>
            ))}
          </ul>
        </SubBlock>
      </ChapterBody>
    </Chapter>
  );
};
