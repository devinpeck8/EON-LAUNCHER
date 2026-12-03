const path = require("node:path");
const sharp = require("sharp");
const root = path.resolve(__dirname, "..");
async function main() {
  const source = path.join(root, "assets", "eon-icon.svg");
  const output = path.join(root, "assets", "eon-icon.png");
  await sharp(source).resize(1024, 1024).png().toFile(output);
  console.log("Generated Eon iOS app icon:", output);
}
main().catch((error) => { console.error(error); process.exit(1); });
