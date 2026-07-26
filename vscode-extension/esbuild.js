const esbuild = require("esbuild");

const args = process.argv.slice(2);
const watch = args.includes("--watch");

async function main() {
  const ctx = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    bundle: true,
    format: "cjs",
    outfile: "dist/extension.js",
    external: ["vscode"],
    platform: "node",
    sourcemap: true,
    minify: false, // Set to true for production if needed
    logLevel: "info",
  });

  if (watch) {
    await ctx.watch();
    console.log("esbuild: watching...");
  } else {
    await ctx.rebuild();
    await ctx.dispose();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
