import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import ember from 'eslint-plugin-ember/recommended'
import emberTemplates from 'eslint-plugin-ember/configs/template-lint-migration'
import prettier from 'eslint-config-prettier'
import globals from 'globals'

// The Ember packages and apps. The other packages are plain TypeScript (AGENTS.md).
const emberFiles = ['packages/ember/**', 'docs-app/**', 'test-app/**']

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-jig/**',
      '**/declarations/**',
      '**/*.d.ts',
      'docs/**',
      // The Ember Workbench release kit: a copy, checked by scripts/release-kit.test.mjs.
      'scripts/release-kit/**',
      // The Ember Workbench footer kit: a copy and the component that it writes, checked by
      // scripts/workbench-footer.test.mjs.
      'scripts/workbench-footer/**',
      'docs-app/app/components/workbench-footer.gts',
      'docs-app/app/components/workbench-header.gts',
      // The build output of @inlay-ts/cli: copies of the source of the other packages.
      'packages/cli/registry/**',
      'test-app/config/**',
      'docs-app/config/**',
      'docs-app/tmp/**',
      'test-app/tmp/**',
      '**/*.cjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Tests and build tooling are not in the publishable projects, so they use the tools project.
    files: [
      '*.config.ts',
      '.railway/*.ts',
      'eslint.config.js',
      'packages/*/tsup.config.ts',
      'packages/*/vitest.config.ts',
      'packages/*/tests/**/*.ts',
      'packages/*/suite/**/*.ts',
    ],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: './tsconfig.tools.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // The Ember packages: `.gts` needs the Ember parser. These rules do not use type information.
  ...[ember.configs.base, ember.configs.gts].map(config => ({ ...config, files: emberFiles })),
  // The rules of ember-template-lint, as rules of eslint-plugin-ember.
  ...emberTemplates.map(config => ({
    ...config,
    files: emberFiles.map(glob => `${glob}/*.gts`),
  })),
  {
    files: emberFiles.map(glob => `${glob}/*.gts`),
    rules: {
      // `inlay add` copies a component into an app as one file, so its styles are in that file. A
      // story or a test gives its component a box of a fixed size, for that file only.
      'ember/template-no-inline-styles': 'off',
      'ember/template-no-forbidden-elements': ['error', ['html', 'meta', 'script']],
      // An icon in an element with the role `img` is the drawing that the label names.
      'ember/template-require-presentational-children': [
        'error',
        { additionalNonSemanticTags: ['Icon', 'svg', 'path'] },
      ],
      // A toolbar, a tab list and a radio group are made of controls.
      'ember/template-no-nested-interactive': ['error', { ignoredTags: ['div'] }],
    },
  },
  {
    // A form with no name is not a landmark. With a name, each form is one more landmark for a
    // person to go past. The label of each form is on its field.
    files: ['packages/ember/src/components/inlay/meeting-{panel,setup}.gts'],
    rules: { 'ember/template-no-duplicate-landmark-elements': 'off' },
  },
  {
    // The sound of a live call has no captions file. The call shows the words as its caption and its
    // transcript.
    files: ['packages/ember/src/components/inlay/meeting-call.gts'],
    rules: { 'ember/template-require-media-caption': 'off' },
  },
  {
    // A click on the title starts the edit. The item around it has the focus and takes Enter.
    files: ['packages/ember/src/components/inlay/outline.gts'],
    rules: { 'ember/template-no-invalid-interactive': ['error', { ignoredTags: ['span'] }] },
  },
  {
    // These elements are not controls. They hear the keys and the pointer of the controls inside.
    files: [
      'docs-app/app/components/demo/{board-app,board-editor,docs,room,sheet-pane,whiteboard}.gts',
    ],
    rules: {
      'ember/template-no-invalid-interactive': ['error', { ignoredTags: ['div', 'section'] }],
    },
  },
  {
    // No action starts when the pointer goes down here. The buttons of the tools keep the focus in
    // the text, the whiteboard starts a line, and the poll and the tabs only read the press.
    files: [
      'packages/ember/src/components/inlay/poll.gts',
      'docs-app/app/components/demo/{meet-tabs,outline-app,sheet-toolbar,whiteboard}.gts',
    ],
    rules: { 'ember/template-no-pointer-down-event-binding': 'off' },
  },
  {
    files: emberFiles.map(glob => `${glob}/*.{ts,gts}`),
    languageOptions: {
      parser: ember.parser,
      parserOptions: { projectService: false, project: null },
      globals: globals.browser,
    },
  },
  {
    // The scripts and the CLI are plain Node modules. No TypeScript project has them.
    files: [
      'scripts/**/*.mjs',
      'packages/cli/**/*.mjs',
      ...emberFiles.map(glob => `${glob}/*.mjs`),
    ],
    languageOptions: {
      parserOptions: { projectService: false, project: null },
      globals: globals.node,
    },
  },
  prettier,
)
