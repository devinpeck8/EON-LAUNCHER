const { execFileSync } = require("node:child_process");
const path = require("node:path");

// Generate the native iOS icon from the original Eon vector artwork before Expo reads config.
execFileSync(process.execPath, [path.join(__dirname, "scripts", "build-icon.cjs")], { stdio: "inherit" });

module.exports = ({ config }) => ({
  ...config,
  icon: "./assets/eon-icon.png",
  splash: {
    image: "./assets/eon-icon.png",
    resizeMode: "contain",
    backgroundColor: "#090711"
  }
});
