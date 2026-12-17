// ESLint flat config (dev only). Run with `npx eslint .`
// Enforces the constitution: no synchronous I/O (Principle II), no network (Principle III).
import globals from 'globals';

const forbiddenSyncIo = [
    {
        selector: "CallExpression[callee.property.name='load_contents']",
        message: 'Synchronous file read is forbidden (constitution II). Use src/core/io.js.',
    },
    {
        selector: "CallExpression[callee.property.name=/^(spawn_sync|spawn_command_line_sync|spawn_command_line_async)$/]",
        message: 'Synchronous/shell spawning is forbidden (constitution II). Use src/core/subprocess.js.',
    },
    {
        selector: "CallExpression[callee.property.name='read_line']",
        message: 'Synchronous stream read is forbidden (constitution II). Use read_line_async.',
    },
    {
        selector: "ImportDeclaration[source.value=/gi:\\/\\/Soup/]",
        message: 'Network access is forbidden (constitution III).',
    },
];

export default [
    {
        ignores: ['node_modules/', 'dist/', 'build/', 'coverage/', '*.min.js', 'tests/fixtures/'],
    },
    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: {
                ...globals.es2021,
                print: 'readonly',
                printerr: 'readonly',
                log: 'readonly',
                logError: 'readonly',
                console: 'readonly',
                TextDecoder: 'readonly',
                TextEncoder: 'readonly',
                ARGV: 'readonly',
                imports: 'readonly',
                global: 'readonly',
            },
        },
        rules: {
            'no-unused-vars': ['error', {argsIgnorePattern: '^_', varsIgnorePattern: '^_'}],
            'no-undef': 'error',
            'prefer-const': 'error',
            'no-var': 'error',
            eqeqeq: ['error', 'smart'],
            'no-restricted-syntax': ['error', ...forbiddenSyncIo],
        },
    },
    {
        // Test runner globals (tests/run.js); tests may use sync helpers (pgrep in us5).
        files: ['tests/**/*.js'],
        languageOptions: {
            globals: {describe: 'readonly', it: 'readonly', expect: 'readonly', FIXTURES: 'readonly'},
        },
        rules: {'no-restricted-syntax': 'off'},
    },
    {
        // Scripts of tools/test-shells.sh: never shipped; `Main` comes from the Shell's Eval.
        files: ['tools/**/*.js'],
        languageOptions: {globals: {Main: 'readonly'}},
        rules: {'no-restricted-syntax': 'off'},
    },
    {
        // Providers and core must stay Shell-free (constitution I/V)
        files: ['src/core/**/*.js', 'src/providers/**/*.js', 'src/prefs/**/*.js', 'prefs.js'],
        rules: {
            'no-restricted-imports': ['error', {
                patterns: [
                    {group: ['resource:///org/gnome/shell/ui/*', 'resource:///org/gnome/shell/misc/*'],
                        message: 'Shell modules are only allowed in src/ui/ and extension.js.'},
                    {group: ['gi://St', 'gi://Clutter', 'gi://Meta', 'gi://Shell'],
                        message: 'Shell libraries are only allowed in src/ui/ and extension.js.'},
                    {group: ['**/ui/*', '../ui/**', './ui/**', './src/ui/**'],
                        message: 'src/ui/ must not be imported here.'},
                ],
            }],
        },
    },
];
