import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
const clientBoundary = {
  'no-restricted-imports': 'off',
  '@typescript-eslint/no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['$lib/server/**', '**/server/**', '$env/*/private', 'node:*', 'pg', 'postgres', '@node-rs/argon2'],
          allowTypeImports: true,
          message: '浏览器可达代码只能导入共享契约；运行时数据库、密钥和服务逻辑应留在服务端。'
        }
      ]
    }
  ]
};
export default ts.config(
  {
    ignores: ['node_modules/**', '.svelte-kit/**', 'build/**', 'docs/**', 'outputs/**', '.superpowers/**', '.local/**']
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs['flat/base'],
  {
    files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
    languageOptions: { parserOptions: { parser: ts.parser } },
    rules: { 'no-undef': 'off' }
  },
  {
    files: ['**/*.ts', '**/*.js', '**/*.mjs', '**/*.cjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        fetch: 'readonly',
        Headers: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        AbortSignal: 'readonly',
        setTimeout: 'readonly'
      }
    },
    rules: {
      'no-control-regex': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }]
    }
  },
  {
    files: ['scripts/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { require: 'readonly' } },
    rules: { '@typescript-eslint/no-require-imports': 'off' }
  },
  { files: ['tests/**/*.ts'], rules: { '@typescript-eslint/no-explicit-any': 'off' } },
  {
    files: ['src/lib/{components,client,content,editor}/**/*.{ts,js,svelte}', 'src/routes/**/*.{svelte,ts,js}'],
    ignores: ['src/routes/**/*.server.{ts,js}', 'src/routes/**/+server.{ts,js}'],
    rules: clientBoundary
  }
);
