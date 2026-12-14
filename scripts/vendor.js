import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("vendor", { recursive: true });
copyFileSync("node_modules/pdf-lib/dist/pdf-lib.esm.min.js", "vendor/pdf-lib.esm.min.js");
copyFileSync("node_modules/pdf-lib/LICENSE.md", "vendor/pdf-lib.LICENSE.md");
console.log("Copied pdf-lib into vendor/");
