// A chat whose turn ended with background agents still running must not be treated as idle. No window, no Claude call: events are fed in by hand.
// Run: node tools/bg-agents-test.js
const fs = require("fs"), os = require("os"), path = require("path");
let tick; global.setInterval = (fn) => { tick = fn; return 0; };
const { Chats } = require("../chat.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hqos-bg-"));
const chats = new Chats(path.join(tmp, "chats"), () => ({}), () => {});
let fails = 0; const ok = (n, v) => { console.log((v ? "ok   " : "FAIL ") + n); if (!v) fails++; };
const killed = []; chats.kill = (c, why) => { killed.push(why); c.proc = null; c.bg = 0; };
const folder = path.join(tmp, "Proj"), c = chats.convs.get(chats.create({ id: "p", name: "Proj", folder }).id);
const ev = (tasks) => chats.onLine(c, JSON.stringify({ type: "system", subtype: "background_tasks_changed", tasks }));
const silent = (min) => { c.lastUse = Date.now() - min * 60000; tick(); };
c.proc = {}; ev([{ task_id: "a" }, { task_id: "b" }]);
ok("counts running agents", c.bg === 2);
ok("project counts as busy (rename blocked)", chats.busyIn(folder).length === 1);
silent(45); ok("kept alive after 45 silent minutes", !killed.length);
silent(241); ok("cleaned up after 4 silent hours", killed.length === 1);
c.proc = {}; ev([{ task_id: "a" }]); ev([]);
ok("back to idle when agents finish", c.bg === 0 && !chats.busyIn(folder).length);
silent(31); ok("normal 30 minute cleanup still works", killed.length === 2);
console.log("fails", fails);
setTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fails ? 1 : 0); }, 600);
