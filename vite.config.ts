import inertia from '@inertiajs/vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import laravel from 'laravel-vite-plugin';
import { defineConfig, lazyPlugins } from 'vite-plus';

export default defineConfig(({ isSsrBuild }) => ({
    lint: {
        ignorePatterns: [
            'public/**',
            'bootstrap/ssr/**',
            'storage/**',
            'target/**',
            '.playwright/**',
            'docker/**',
            'docker-compose*.yml',
            'skills/**',
            'docs/**',
            '.agent/**',
            '.agents/**',
            '.toolchain/**',
        ],
        options: { denyWarnings: true, typeAware: true, typeCheck: true },
    },
    fmt: {
        printWidth: 120,
        tabWidth: 4,
        singleQuote: true,
        ignorePatterns: [
            '**/*.md',
            '.playwright/**',
            'docker/**',
            'docker-compose*.yml',
            'resources/views/**',
            'skills/**',
            'docs/**',
            '.agent/**',
            '.agents/**',
            '.toolchain/**',
        ],
    },
    plugins: lazyPlugins(() => [
        laravel({
            input: 'resources/js/app.tsx',
            refresh: ['resources/views/**'],
            detectTls: false,
        }),
        inertia(),
        react(),
        tailwindcss(),
    ]),
    ssr: isSsrBuild ? { noExternal: true } : undefined,
    server: {
        host: 'localhost',
        port: 3003,
        strictPort: true,
        watch: { ignored: ['**/storage/**', '**/target/**'] },
    },
}));
