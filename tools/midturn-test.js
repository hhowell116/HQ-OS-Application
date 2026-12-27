// Messages sent while Claude is busy reach it at its next step, and are never lost or sent twice. No window, no Claude call: events are fed in by hand.
// Run: node tools/midturn-test.js
const fs = require("fs"), os = require("os"), path = require("path");
global.setInterval = () => 0;
const timers = []; const realTimeout = setTimeout; global.setTimeout = (fn, ms) => { if (ms === 4000 || ms === 300) { timers.push({ fn, ms }); return 0; } return realTimeout(fn, ms); };
const run = (ms) => { for (const t of timers.splice(0)) if (t.ms === ms) t.fn(); else timers.push(t); };
const { Chats } = require("../chat.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hqos-mid-"));
const chats = new Chats(path.join(tmp, "chats"), () => ({}), () => {});
let fails = 0; const ok = (n, v) => { console.log((v ? "ok   " : "FAIL ") + n); if (!v) fails++; };
let wrote = [], killed = [];
const proc = () => ({ stdin: { write: (l) => wrote.push(JSON.parse(l)), end() {} } });
chats.spawnProc = (c) => { c.procModel = c.model; c.idx = {}; return (c.proc = proc()); };
chats.kill = (c, why) => { if (!c.proc) return; killed.push(why); c.proc = null; c.bg = 0; chats.requeue(c); };
const users = () => wrote.filter((x) => x.type === "user"), text = (w) => typeof w.message.content === "string" ? w.message.content : w.message.content.map((p) => p.text || p.type).join("|");
const ev = (c, o) => chats.onLine(c, JSON.stringify(o));
const replay = (c, w) => ev(c, { type: "user", isReplay: true, uuid: w.uuid, message: w.message });
const stream = (c, e) => ev(c, { type: "stream_event", event: e });
const say = (c, i, t) => { stream(c, { type: "content_block_start", index: i, content_block: { type: "text" } }); stream(c, { type: "content_block_delta", index: i, delta: { type: "text_delta", text: t } }); };
const tool = (c, i, id) => stream(c, { type: "content_block_start", index: i, content_block: { type: "tool_use", id, name: "Bash" } });
const done = (c, extra) => ev(c, Object.assign({ type: "result", result: "" }, extra));
const shape = (c) => c.msgs.map((m) => m.r === "user" ? "U:" + m.text : "A:" + m.blocks.map((b) => b.k === "tool" ? "tool" : b.text).join("+")).join(" / ");
const start = (first = "go") => { wrote = []; killed = []; timers.length = 0; const c = chats.convs.get(chats.create({ id: "p", name: "Proj", folder: tmp }).id); chats.send(c.id, first); return c; };

let c = start(); tool(c, 0, "t1"); tool(c, 1, "t2"); chats.send(c.id, "more");
ok("written to the CLI at once, marked sent", users().length === 2 && users()[1].uuid && c.queue.length === 1 && chats.view(c).queue[0].sent);
replay(c, users()[0]); ev(c, { type: "user", isReplay: true, uuid: "x", message: { role: "user", content: "<task-notification>" } });
ok("other replays are ignored", c.queue.length === 1 && c.msgs.length === 2);
ev(c, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "one" }] } });
replay(c, users()[1]); replay(c, users()[1]);
ev(c, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t2", content: "two" }] } });
ok("tool results land in the earlier message", c.msgs[1].blocks.every((b) => !b.open && b.result));
say(c, 0, "after"); done(c);
ok("order on screen, shown once", shape(c) === "U:go / A:tool+tool / U:more / A:after");
ok("one result ends the turn", !c.busy && !c.queue.length && users().length === 2);

c = start(); say(c, 0, "first"); chats.send(c.id, "late"); done(c);
ok("turn ended before pickup: stays busy, not resent", c.busy && c.queue.length === 1 && users().length === 2 && !timers.length);
replay(c, users()[1]); say(c, 0, "second"); done(c); run(300);
ok("delivered by the CLI's next turn", !c.busy && users().length === 2 && shape(c) === "U:go / A:first / U:late / A:second");

c = start(); say(c, 0, "a"); chats.send(c.id, "one"); chats.send(c.id, "two"); replay(c, users()[1]); replay(c, users()[2]); say(c, 0, "b"); done(c);
ok("two at once leave no empty reply between", shape(c) === "U:go / A:a / U:one / U:two / A:b");

c = start(); say(c, 0, "a"); chats.send(c.id, "now"); chats.stop(c.id); chats.send(c.id, "while stopping");
ok("send now: interrupt after the write", wrote.map((x) => x.type).join() === "user,user,control_request" && !c.queue[1].uuid);
done(c, { is_error: true });
ok("interrupted turn marked stopped, no error", c.msgs[1].stopped && !c.msgs[1].blocks.some((b) => b.k === "error") && c.busy);
ok("message typed while stopping goes out after the result", users().length === 3 && c.queue.every((q) => q.uuid));
run(4000); ok("old stop timer leaves the next turn alone", !killed.length && c.busy);

c = start(); say(c, 0, "a"); chats.send(c.id, "x"); done(c); chats.stop(c.id);
ok("stop between turns sends no interrupt", !wrote.some((w) => w.type === "control_request") && !c.stopping);
replay(c, users()[1]); run(4000); ok("and does not kill once delivery started", !killed.length);

c = start(); say(c, 0, "a"); chats.send(c.id, "keep"); chats.stop(c.id); run(4000);
ok("stop timeout: killed, message back to waiting", killed[0] === "stop timeout" && !c.busy && c.queue.length === 1 && !c.queue[0].uuid);
run(300); ok("then sent once to the new process", c.busy && !c.queue.length && users().filter((w) => text(w) === "keep").length === 2 && shape(c).endsWith("U:keep / A:"));

c = start(); chats.send(c.id, "survive"); c.proc = null; chats.requeue(c); chats.finish(c, "crashed"); run(300);
ok("process exit: resent through the queue", c.busy && !c.queue.length && text(users()[2]) === "survive" && !users()[2].uuid);

c = start(); chats.send(c.id, "/compact"); chats.send(c.id, "after slash");
ok("slash command and what follows it wait", users().length === 1 && c.queue.every((q) => !q.uuid));
done(c, { result: "ok" }); run(300);
ok("slash goes out when idle, the rest waits for it", users().length === 2 && text(users()[1]) === "/compact" && !c.queue[0].uuid);
done(c, { result: "ok" }); run(300); ok("then the rest", text(users()[2]) === "after slash" && !c.queue.length);

c = start(); c._waiter = { res() {}, rej() {} }; chats.send(c.id, "not into the handoff");
ok("waits while a handoff turn runs", users().length === 1 && !c.queue[0].uuid);

c = start(); chats.setModel(c.id, "other"); chats.send(c.id, "new model");
ok("model change waits", users().length === 1);
done(c, { result: "ok" }); run(300);
ok("and restarts on the new model", killed[0] === "model changed" && users().length === 2 && c.procModel === "other");

c = start(); chats.send(c.id, "look", [{ mediaType: "image/png", data: Buffer.from("png").toString("base64") }]);
const w = users()[1];
ok("image goes along mid-turn", Array.isArray(w.message.content) && w.message.content[0].source.data && text(w) === "image|look");
replay(c, w); ok("and shows on the delivered message", c.msgs[c.msgs.length - 2].imgs.length === 1);

c = start(); chats.send(c.id, "raced"); chats.stop(c.id); replay(c, users()[1]); done(c, { result: "" }); run(300);
ok("send now that stops its own message: asked again, shown once", c.busy && !c.queue.length && users().filter((w) => text(w) === "raced").length === 2 && c.msgs.filter((m) => m.text === "raced").length === 1);

console.log("fails", fails);
realTimeout(() => { fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fails ? 1 : 0); }, 600);
