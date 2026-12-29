import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Emits `sw.js` with the list of files this build needs offline. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const built = Object.keys(bundle).filter((f) => f !== 'index.html');
      const files = ['./', ...built, ...readdirSync('public')];
      // Unhashed files can change without a new name, so their contents count too.
      const hash = createHash('sha256').update(files.join('\n'));
      const template = readFileSync('src/sw.js', 'utf8');
      hash.update(template);
      for (const f of readdirSync('public')) hash.update(readFileSync(`public/${f}`));
      const source = template
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace("'__FILES__'", JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Relative asset paths, so the built site works from any folder of any host.
  base: './',
  plugins: [react(), offline()],
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
