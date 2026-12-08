// Builds the panel and the card into the integration, where Home Assistant
// serves them from: custom_components/asustor/frontend. The output is
// committed, so the integration works without building anything.
//
//   npm run build   build once
//   npm run watch   rebuild on every change
//   npm run demo    serve a demo page with made-up NAS, rebuilt on every
//                   change: http://127.0.0.1:5173
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const args = new Set(process.argv.slice(2));
const here = (path) => fileURLToPath(new URL(path, import.meta.url));

const common = {
  bundle: true,
  format: "esm",
  target: "es2022",
  charset: "utf8",
  logLevel: "info",
};

if (args.has("--demo")) {
  const context = await esbuild.context({
    ...common,
    entryPoints: [here("demo/demo.ts")],
    outdir: here("demo/build"),
    sourcemap: true,
  });
  await context.watch();
  // Every address the demo does not have a file for is its page, so
  // addresses of the panel's pages work too.
  const { port } = await context.serve({
    host: "127.0.0.1",
    port: Number(process.env.PORT ?? 5173),
    servedir: here("demo"),
    fallback: here("demo/index.html"),
  });
  console.log(`Demo: http://127.0.0.1:${port}`);
} else {
  const outdir = here("../custom_components/asustor/frontend");
  const options = {
    ...common,
    entryPoints: {
      "asustor-panel": here("src/entry-panel.ts"),
      "asustor-card": here("src/entry-card.ts"),
    },
    outdir,
    // Code both use goes into a shared file, named after its content so a
    // browser never keeps an old copy.
    splitting: true,
    entryNames: "[name]",
    chunkNames: "chunks/[name]-[hash]",
    minify: true,
    legalComments: "eof",
  };
  // Start clean, so files of an older build do not linger.
  await rm(outdir, { recursive: true, force: true });
  if (args.has("--watch")) {
    await (await esbuild.context(options)).watch();
  } else {
    await esbuild.build(options);
  }
}
