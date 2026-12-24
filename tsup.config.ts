import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', 'console/index': 'src/console/index.ts', 'editor/index': 'src/editor/index.ts', 'terminal/index': 'src/terminal/index.ts', 'qa/index': 'src/qa/index.ts', 'work/index': 'src/work/index.ts', 'player/index': 'src/player/index.ts', 'documents/index': 'src/documents/index.ts', 'fillable/index': 'src/fillable/index.ts' },
  // CJS too, so a product's jest (CommonJS, node_modules untransformed) can require it.
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  // kokoro-js + transformers: optional peers, loaded only by "Process narration" (2026-12-19), never bundled here.
  external: ['react', 'react-dom', 'react-markdown', 'remark-gfm', /^@tiptap\//, 'kokoro-js', '@huggingface/transformers'],
  // Every export is a client component or a hook: mark the bundle for the
  // Next.js app router, or a product importing it from a server component gets
  // a build error that names this package rather than their own file.
  banner: { js: "'use client';" },
});
