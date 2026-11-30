import { build } from 'esbuild';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

async function main() {
  const commonOptions = {
    bundle: true,
    minify: true,
    sourcemap: false,
    target: 'chrome116',
    logLevel: 'info',
  };

  await Promise.all([
    build({
      ...commonOptions,
      entryPoints: [resolve(rootDir, 'src/injected/index.ts')],
      outfile: resolve(rootDir, 'dist/injected.js'),
      format: 'iife',
    }),
    build({
      ...commonOptions,
      entryPoints: [resolve(rootDir, 'src/content/index.ts')],
      outfile: resolve(rootDir, 'dist/content.js'),
      format: 'iife',
    }),
    build({
      ...commonOptions,
      entryPoints: [resolve(rootDir, 'src/background/index.ts')],
      outfile: resolve(rootDir, 'dist/background.js'),
      format: 'esm',
    }),
  ]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
