// Instalado do registry: `@visant/id-card` (npx shadcn@latest add @visant/id-card).
// A versão canônica vive lá; correção que valha para outros projetos vai no registry primeiro.
'use client';

import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * ID Card — a identidade de uma entidade (marca, cliente, agente, perfil) como
 * um crachá: rosto, nome, uma linha que diz quem é, e os fatos no rodapé.
 *
 * Colhido do visant-board (`id-card` + `ClientCard`) para servir também ao
 * cockpit do visantlabs-os. Os dois desenharam o mesmo objeto de jeitos
 * diferentes; aqui fica um só.
 *
 * ── Decisões que não são óbvias ────────────────────────────────────────────
 *
 * 1. **Um container, uma linha fina.** O crachá é UMA caixa. O rodapé de fatos
 *    (`meta`) se separa do resto por um único `border-t`, não por outra caixa
 *    dentro da caixa. Caixa dentro de caixa é o que faz uma tela parecer
 *    montada em vez de desenhada.
 * 2. **Só leitura por padrão.** Sem `onSave`, título e campos são texto. Com
 *    `onSave`, cada campo descrito como `IdCardField` vira editável no lugar:
 *    clique abre, Enter salva, Esc desfaz, sair do campo salva se mudou. Cada
 *    campo salva sozinho (`onSave(nome, valor)`), então um erro num campo não
 *    desfaz os outros; promessa rejeitada mantém o campo aberto com a frase do
 *    erro embaixo.
 * 3. **A ação é um slot.** `action` recebe o botão ou link do próprio app
 *    (`next/link`, `react-router`, `<a>`). O crachá não sabe navegar, então
 *    funciona em Next, Vite e no que vier.
 * 4. **`children` é o miolo livre**, entre o cabeçalho e o rodapé: uma fileira
 *    de cores, chips, um seletor. O que é específico de um domínio entra por
 *    ali, não vira prop nova aqui.
 * 5. **`density="compact"`** é a versão de lista (~150px de altura com rodapé):
 *    mídia menor, título menor, menos respiro. O padrão é a versão de ficha.
 * 6. **Campo de 16px**, pra o iOS não dar zoom na página ao focar.
 *
 * Sem cor própria e sem ícone: tudo vem dos tokens do tema. Inclinar sob o
 * ponteiro é com `@visant/tilt-card` por fora, se o lugar pedir.
 */

export interface IdCardField {
  /** Chave devolvida em `onSave`. */
  name: string;
  /** Rótulo do campo (leitor de tela e campo aberto). */
  label: string;
  value: string;
  placeholder?: string;
  maxLength?: number;
}

export interface IdCardMeta {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Chave estável quando `label` não é texto. */
  id?: string;
}

export interface IdCardProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  /** Rosto, logo ou avatar. */
  media?: React.ReactNode;
  /** Linha pequena acima do nome (o tipo, o nível, o status). */
  kicker?: React.ReactNode;
  /** O nome, em destaque. Texto/nó (só leitura) ou campo editável. */
  title: React.ReactNode | IdCardField;
  /** Uma linha abaixo do nome: tagline, papel, frase do dia. */
  description?: React.ReactNode | IdCardField;
  /** Campos de texto livres abaixo do cabeçalho. */
  fields?: IdCardField[];
  /** Fatos só de leitura no rodapé, separados por uma linha fina. */
  meta?: IdCardMeta[];
  /** Ação no canto (link, botão, menu) — vem do app. */
  action?: React.ReactNode;
  /** Grava UM campo. Sem ela, o crachá é só leitura. */
  onSave?: (name: string, value: string) => Promise<void>;
  density?: 'default' | 'compact';
  /** Elemento raiz. `article` por padrão. */
  as?: 'article' | 'section' | 'div' | 'li';
  labels?: { edit?: (label: string) => string; empty?: string };
}

function isField(x: unknown): x is IdCardField {
  return (
    typeof x === 'object' && x !== null && !React.isValidElement(x) && 'name' in x && 'value' in x
  );
}

function Campo({
  field,
  onSave,
  className,
  inputClassName,
  labels,
}: {
  field: IdCardField;
  onSave?: IdCardProps['onSave'];
  className: string;
  inputClassName?: string;
  labels: { edit: (label: string) => string; empty: string };
}) {
  const [aberto, setAberto] = React.useState(false);
  const [rascunho, setRascunho] = React.useState(field.value);
  const [erro, setErro] = React.useState<string | null>(null);
  const salvando = React.useRef(false);
  const erroId = React.useId();
  const vazio = !field.value.trim();
  const texto = vazio ? (field.placeholder ?? labels.empty) : field.value;

  if (!onSave) {
    return (
      <span className={cn('block min-w-0 truncate', vazio && 'text-muted-foreground', className)}>
        {texto}
      </span>
    );
  }

  const fechar = () => {
    setErro(null);
    setAberto(false);
  };

  const salvar = async () => {
    if (salvando.current) return;
    const valor = rascunho.trim();
    if (valor === field.value.trim()) return fechar();
    salvando.current = true;
    try {
      await onSave(field.name, valor);
      fechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      salvando.current = false;
    }
  };

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => {
          setRascunho(field.value);
          setErro(null);
          setAberto(true);
        }}
        aria-label={labels.edit(field.label)}
        className={cn(
          'block min-w-0 max-w-full truncate rounded-[var(--r-control,0.375rem)] text-left',
          'underline decoration-dashed decoration-border underline-offset-4 hover:decoration-muted-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          vazio && 'text-muted-foreground',
          className
        )}
      >
        {texto}
      </button>
    );
  }

  return (
    <div className="min-w-0">
      <input
        autoFocus
        value={rascunho}
        maxLength={field.maxLength}
        placeholder={field.placeholder}
        aria-label={field.label}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? erroId : undefined}
        enterKeyHint="done"
        onChange={(e) => setRascunho(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void salvar();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            fechar();
          }
        }}
        onBlur={() => void salvar()}
        className={cn(
          'w-full min-w-0 rounded-[var(--r-control,0.375rem)] border border-input bg-background px-2 text-base text-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          inputClassName
        )}
      />
      {erro && (
        <p id={erroId} role="alert" className="mt-1 text-sm text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

export function IdCard({
  media,
  kicker,
  title,
  description,
  fields = [],
  meta = [],
  action,
  onSave,
  density = 'default',
  as: Root = 'article',
  labels,
  className,
  children,
  ...props
}: IdCardProps) {
  const compacto = density === 'compact';
  const rotulos = {
    edit: labels?.edit ?? ((l: string) => `Editar ${l.toLowerCase()}`),
    empty: labels?.empty ?? 'Sem texto',
  };

  const tituloCls = cn(
    'font-semibold tracking-tight text-foreground',
    compacto ? 'text-lg leading-snug' : 'text-2xl leading-tight'
  );
  const descCls = 'text-sm text-muted-foreground';

  return (
    <Root
      className={cn(
        'flex min-w-0 flex-col border border-border bg-card text-card-foreground',
        'rounded-[var(--r-surface,0.75rem)]',
        compacto ? 'gap-3 p-4' : 'gap-5 p-5 md:p-6',
        className
      )}
      {...props}
    >
      <div className={cn('flex min-w-0 items-start', compacto ? 'gap-3' : 'gap-4')}>
        {media && <div className="shrink-0">{media}</div>}
        <div className="min-w-0 flex-1">
          {kicker && <div className="truncate text-xs text-muted-foreground">{kicker}</div>}
          {isField(title) ? (
            <Campo
              field={title}
              onSave={onSave}
              labels={rotulos}
              className={tituloCls}
              inputClassName={cn('font-semibold', compacto ? 'h-8' : 'h-11 text-xl')}
            />
          ) : (
            <div className={cn('min-w-0 truncate', tituloCls)}>{title}</div>
          )}
          {description != null &&
            (isField(description) ? (
              <Campo
                field={description}
                onSave={onSave}
                labels={rotulos}
                className={cn('mt-0.5', descCls)}
                inputClassName="mt-0.5 h-9"
              />
            ) : (
              <div className={cn('mt-0.5 min-w-0 truncate', descCls)}>{description}</div>
            ))}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>

      {fields.map((f) => (
        <Campo
          key={f.name}
          field={f}
          onSave={onSave}
          labels={rotulos}
          className="text-base text-foreground"
          inputClassName="h-10"
        />
      ))}

      {children}

      {meta.length > 0 && (
        <dl
          className={cn(
            'grid min-w-0 grid-cols-2 gap-x-4 border-t border-border sm:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]',
            compacto ? 'gap-y-2 pt-3' : 'gap-y-3 pt-4'
          )}
        >
          {meta.map((m, i) => (
            <div key={m.id ?? (typeof m.label === 'string' ? m.label : i)} className="min-w-0">
              <dt className="truncate text-xs text-muted-foreground">{m.label}</dt>
              <dd
                className={cn(
                  'truncate font-medium tabular-nums text-foreground',
                  compacto ? 'text-sm' : 'text-base'
                )}
              >
                {m.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Root>
  );
}
