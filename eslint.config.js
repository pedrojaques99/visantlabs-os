import js from '@eslint/js';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: [
      'dist/',
      'dist-ssr/',
      'node_modules/',
      'cli/',
      'prisma/generated/',
      '.claude/',
      'scripts/',
      'plugin/dist/',
      'public/**/*.mjs',
      'public/pdfjs/',
      '*.config.js',
      '*.config.ts',
    ],
  },
  {
    ...js.configs.recommended,
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': 'off',
      'no-undef': 'off',
      'no-case-declarations': 'warn',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-prototype-builtins': 'off',
      'no-fallthrough': 'warn',
      'no-cond-assign': 'warn',
      'no-useless-escape': 'warn',
      'no-redeclare': 'off',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'server/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        Headers: 'readonly',
        FormData: 'readonly',
        Blob: 'readonly',
        File: 'readonly',
        FileReader: 'readonly',
        AbortController: 'readonly',
        AbortSignal: 'readonly',
        CustomEvent: 'readonly',
        Event: 'readonly',
        EventTarget: 'readonly',
        HTMLElement: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLCanvasElement: 'readonly',
        HTMLImageElement: 'readonly',
        HTMLDivElement: 'readonly',
        HTMLButtonElement: 'readonly',
        HTMLTextAreaElement: 'readonly',
        HTMLSelectElement: 'readonly',
        HTMLAnchorElement: 'readonly',
        HTMLFormElement: 'readonly',
        HTMLVideoElement: 'readonly',
        Image: 'readonly',
        MutationObserver: 'readonly',
        ResizeObserver: 'readonly',
        IntersectionObserver: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        crypto: 'readonly',
        performance: 'readonly',
        queueMicrotask: 'readonly',
        structuredClone: 'readonly',
        process: 'readonly',
        global: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        module: 'readonly',
        require: 'readonly',
        exports: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      'react-hooks': reactHooks,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-unused-vars': 'off',
      'no-undef': 'off',
      'no-case-declarations': 'warn',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-prototype-builtins': 'off',
    },
  },
  {
    // Fallback morto do i18n. `translate` devolve a PRÓPRIA CHAVE quando ela
    // falta (string truthy), então `t('a.b') || 'Texto'` nunca cai no texto:
    // o usuário vê "a.b" na tela. `tOr(chave, fallback)` é o caminho certo pra
    // chave dinâmica; chave fixa vai nos dois locales e o `||` sai.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "LogicalExpression:matches([operator='||'], [operator='??'])[left.type='CallExpression']:matches([left.callee.name='t'], [left.callee.name='translate']):matches([right.type='Literal'], [right.type='TemplateLiteral'])",
          message:
            "Fallback morto: t()/translate() devolve a própria chave quando ela falta, então o '|| texto' nunca dispara. Chave fixa: cadastre nos dois locales (pt-BR e en-US) e remova o fallback. Chave dinâmica: use tOr(chave, fallback).",
        },
      ],
    },
  },
  {
    // Atalho de teclado: react-hotkeys-hook congela o callback do 1º render quando
    // ninguém passa deps (o Ctrl+Z do canvas desfazia contra o histórico da abertura).
    // A porta única `@/lib/ui/hotkeys` sempre chama a versão mais recente.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/ui/hotkeys.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-hotkeys-hook',
              message: "Use `useHotkeys` de '@/lib/ui/hotkeys': o da lib congela o callback do primeiro render.",
            },
          ],
        },
      ],
    },
  },
];
