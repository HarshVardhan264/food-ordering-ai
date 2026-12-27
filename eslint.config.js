import parser from '@typescript-eslint/parser';

export default [{
  files: ['**/*.{ts,tsx}'],
  languageOptions: { parser, parserOptions: { ecmaVersion: 2022, sourceType: 'module', ecmaFeatures: { jsx: true } } },
  rules: { 'no-debugger': 'error', 'no-duplicate-imports': 'error', 'no-unreachable': 'error', 'no-unsafe-finally': 'error', 'eqeqeq': ['error', 'always'], 'no-var': 'error' },
}];
