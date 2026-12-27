import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/**
 * Browser engines may approximate these functions differently, so the core
 * brings its own versions in `src/core/math.ts`.
 */
const ENGINE_DEPENDENT_MATH = [
  'acos',
  'acosh',
  'asin',
  'asinh',
  'atan',
  'atan2',
  'atanh',
  'cbrt',
  'cos',
  'cosh',
  'exp',
  'expm1',
  'hypot',
  'log',
  'log10',
  'log1p',
  'log2',
  'pow',
  'sin',
  'sinh',
  'tan',
  'tanh',
  'random',
];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'objects', 'output'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        ...ENGINE_DEPENDENT_MATH.map((property) => ({
          object: 'Math',
          property,
          message: 'Results differ between browser engines. Use src/core/math.ts.',
        })),
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "BinaryExpression[operator='**']",
          message: 'Results differ between browser engines. Use power() from src/core/math.ts.',
        },
        {
          selector: "AssignmentExpression[operator='**=']",
          message: 'Results differ between browser engines. Use power() from src/core/math.ts.',
        },
      ],
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'navigator',
        'performance',
        'fetch',
        'Date',
      ],
      'no-restricted-imports': [
        'error',
        { patterns: ['three', 'three/*', '**/view/**', '**/app/**'] },
      ],
    },
  },
);
