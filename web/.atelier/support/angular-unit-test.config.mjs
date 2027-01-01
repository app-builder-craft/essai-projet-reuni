import { fileURLToPath } from 'node:url';
export default {
    server: { host: '127.0.0.1' },
    // Le cache Vitest reste dans le worktree qui exécute les essais.
    test: {
        fsModuleCachePath: fileURLToPath(
            new URL('../../.angular/vitest-module-cache', import.meta.url)
        ),
    },
};
