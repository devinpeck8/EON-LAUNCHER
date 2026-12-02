const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const pngToIco = require("png-to-ico");
async function main() {
 const root=path.resolve(__dirname,".."), png=path.join(root,"assets","eon-icon.png");
 await sharp(path.join(root,"assets","eon-icon.svg")).resize(256,256).png().toFile(png);
 fs.writeFileSync(path.join(root,"assets","eon-icon.ico"),await pngToIco(png));
}
main().catch(e=>{console.error(e);process.exit(1);});