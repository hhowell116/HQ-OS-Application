// Starts one of HQ OS's own PowerShell scripts from scripts/. They are plain files anyone can read: never encoded, never downloaded.
const path = require("path"), { spawn } = require("child_process");
// PowerShell can't read inside the app's packed file, so the installer keeps scripts/ next to it (build.asarUnpack).
const file = (name) => path.join(__dirname.replace(/app\.asar$/, "app.asar.unpacked"), "scripts", name);
const runScript = (name, args = []) => spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned", "-File", file(name), ...args], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
module.exports = { file, runScript };
