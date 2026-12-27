// Packaged-app self test (only when HQ_SELFTEST=<report file> is set). Hidden-window run: checks boot, home, + project, bundled claude, offline voice models.
const fs = require("fs"), path = require("path");
const { execFile } = require("child_process");
const INS = require("./installer");
module.exports = (ctx) => {
  const rep = { startedAt: new Date().toISOString(), packaged: ctx.app.isPackaged, consoleErrors: [], checks: {} };
  const done = () => { try { fs.writeFileSync(process.env.HQ_SELFTEST, JSON.stringify(rep, null, 1)); } catch (e) {} ctx.app.exit(0); };
  const w = ctx.win();
  w.webContents.on("console-message", (...a) => { const e = a[0] || {}, lvl = e.level !== undefined ? e.level : a[1], msg = e.message !== undefined ? e.message : a[2]; if (lvl === 2 || lvl === "error") rep.consoleErrors.push(String(msg).slice(0, 200)); });
  const js = (code) => w.webContents.executeJavaScript(code, true);
  const ok = (k, v, extra) => { rep.checks[k] = Object.assign({ pass: !!v }, extra || {}); };
  w.webContents.once("did-finish-load", async () => {
    try {
      await new Promise((r) => setTimeout(r, 5000));
      ok("claudeExe", INS.claudeExe(ctx.settings), { path: INS.claudeExe(ctx.settings), bundled: INS.bundledClaude() });
      rep.checks.claudeExe.pass = fs.existsSync(rep.checks.claudeExe.path);
      await new Promise((r) => execFile(INS.claudeExe(ctx.settings), ["--version"], { windowsHide: true, timeout: 20000, env: INS.claudeEnv(ctx.settings) }, (err, out) => { ok("claudeVersion", !err && /Claude Code/.test(out), { out: String(out).trim(), err: err && err.message }); r(); }));
      const auth = await INS.authStatus(ctx.settings); ok("authStatus", auth.ok, { loggedIn: auth.loggedIn });
      await new Promise((r) => setTimeout(r, 1500));
      ok("signinCardMatchesLogin", (await js("!!document.getElementById('signin')")) === !auth.loggedIn, { loggedIn: auth.loggedIn });
      ok("homeRendered", await js("document.body.classList.contains('in-nebula') && !!document.querySelector('canvas') && typeof HQNebula==='object'"), { body: await js("document.body.className") });
      const PS = require("./ps-script.js"); ok("scriptsReadable", ["limits.ps1", "nowplaying.ps1"].every((n) => fs.existsSync(PS.file(n))), { at: PS.file("") });
      const L = new (require("./limits.js").Limits)(); L.start(); ok("limitsStart", await new Promise((r) => { if (!L.proc) return r(false); L.proc.stdout.once("data", (d) => r(/ready/.test(d))); setTimeout(() => r(false), 20000); })); L.stop();
      ok("projectsRoot", fs.existsSync(ctx.settings.projectsRoot), { root: ctx.settings.projectsRoot });
      const pr = await js("hq.projectCreate('Selftest Project')");
      const folder = path.join(ctx.settings.projectsRoot, "Selftest Project");
      ok("newProject", pr && pr.ok && fs.existsSync(path.join(folder, "Notes", "Selftest Project To-Do.md")) && fs.existsSync(path.join(folder, ".claude", "agents", "selftest-project-team-builder.md")), { r: pr });
      // Existing plain folders (made by the test harness before launch) must appear as projects, and Build team must scaffold them without a Claude call (HQ_TEAM_NORUN=1).
      const plain = fs.readdirSync(ctx.settings.projectsRoot, { withFileTypes: true }).filter((d) => d.isDirectory() && /^Sample /.test(d.name)).map((d) => d.name);
      const plist = await js("hq.projects()");
      ok("plainFoldersDiscovered", plain.length >= 2 && plain.every((n) => plist.some((p) => p.name === n && p.hasTeam === false)), { plain, listed: plist.map((p) => p.name) });
      const builds = [];
      for (const n of plain) { const p = plist.find((x) => x.name === n); const r = p && await js("hq.teamBuild(" + JSON.stringify(p.id) + ")"); const f = path.join(ctx.settings.projectsRoot, n); const sl = n.toLowerCase().replace(/[^a-z0-9]+/g, "-"); builds.push({ n, ok: !!(r && r.ok && fs.existsSync(path.join(f, "Notes", n + " To-Do.md")) && fs.existsSync(path.join(f, "Notes", "Claude", "Index.md")) && ["team-builder", "cartographer", "helper", "reviewer"].every((a) => fs.existsSync(path.join(f, ".claude", "agents", sl + "-" + a + ".md")))) }); }
      ok("buildTeamScaffolds", builds.length >= 2 && builds.every((b) => b.ok), { builds });
      ok("teamsListedAfter", (await js("hq.projects()")).filter((p) => plain.includes(p.name)).every((p) => p.hasTeam === true));
      ok("modelsBundled", ctx.WHISPER.offline && ctx.KOKORO.offline, { whisper: ctx.WHISPER.dir, kokoro: ctx.KOKORO.dir });
      const t0 = Date.now();
      const stt = await js("hq.sttTranscribe(new Float32Array(32000)).then(function(t){return {ok:true,t:t}},function(e){return {ok:false,e:String(e.message||e)}})");
      ok("sttLoadsOffline", stt && stt.ok, { r: stt, ms: Date.now() - t0 });
      const t1 = Date.now();
      const tts = await js("new Promise(function(res){var off=hq.on('tts',function(m){if(m.type==='chunk'||m.type==='error'){off();res({type:m.type,e:m.error||'',bytes:m.wav?m.wav.length:0});}});hq.ttsSpeak({text:'Self test.',voice:'af_heart',speed:1.1});setTimeout(function(){res({type:'timeout'});},120000);})");
      ok("ttsLoadsOffline", tts && tts.type === "chunk" && tts.bytes > 1000, { r: tts, ms: Date.now() - t1 });
      ok("noModelDownload", !fs.existsSync(path.join(ctx.USER, "whisper-cache")) && !fs.existsSync(path.join(ctx.USER, "kokoro-cache")));
    } catch (e) { rep.fatal = String(e && e.stack || e).slice(0, 500); }
    rep.allPass = !rep.fatal && Object.values(rep.checks).every((c) => c.pass);
    done();
  });
};
