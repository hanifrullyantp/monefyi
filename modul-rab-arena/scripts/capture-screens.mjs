import path from "node:path";
import { buildArena, captureAllScreens, withPreviewApp } from "./lib/screen-helper.mjs";

function parseOutArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out" && argv[i + 1]) return argv[i + 1];
  }
  return "../docs/audit/screens/baseline";
}

async function main() {
  const outDir = path.resolve(process.cwd(), parseOutArg(process.argv.slice(2)));
  buildArena();
  const captured = await withPreviewApp(({ port, browser }) =>
    captureAllScreens({ port, browser, outDir, fullPage: false }),
  );
  console.log(
    JSON.stringify(
      {
        outDir,
        count: captured.length,
        files: captured.map((c) => `${c.key}.png`),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
