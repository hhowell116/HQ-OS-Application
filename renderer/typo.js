// Auto-correct while typing: common typos plus the fixes picked from the right-click menu (settings.typoFixes).
// Runs when a word ends (space, punctuation, Enter). Backspace right after a fix puts the original back and stops fixing that word.
(function () {
  const LIST = "teh:the hte:the thier:their taht:that thta:that tthe:the adn:and nad:and anf:and ahve:have hvae:have haev:have waht:what whta:what wnat:want watn:want woudl:would wuold:would shoudl:should coudl:could cuold:could thsi:this tihs:this htis:this tehn:then thne:then tehy:they theyre:they're ehre:here heer:here " +
    "whcih:which wich:which whihc:which becuase:because becasue:because beacuse:because becuse:because recieve:receive recieved:received beleive:believe acheive:achieve wierd:weird freind:friend freinds:friends definately:definitely definitly:definitely defiantely:definitely seperate:separate seperately:separately accomodate:accommodate occured:occurred occuring:occurring untill:until tommorow:tomorrow tommorrow:tomorrow tomorow:tomorrow " +
    "rihgt:right rigth:right lenght:length heigth:height widht:width wiht:with wtih:with iwth:with withuot:without jsut:just juts:just knwo:know konw:know liek:like lkie:like amke:make mkae:make maek:make tkae:take taek:take giev:give gievn:given lookign:looking workign:working wokring:working makign:making doign:doing goign:going geting:getting runing:running " +
    "chnage:change chagne:change cahnge:change chnages:changes langauge:language languge:language probelm:problem problme:problem porblem:problem projcet:project porject:project prject:project buton:button buttton:button buttonn:button botton:button mesage:message messsage:message messgae:message udpate:update upadte:update updaet:update delte:delete deleet:delete craete:create opne:open colse:close " +
    "agian:again alot:a_lot alwasy:always alwyas:always aroud:around arround:around basicly:basically befroe:before beofre:before begining:beginning calender:calendar catagory:category comming:coming completly:completely diffrent:different differnt:different dosent:doesn't doesnt:doesn't dont:don't didnt:didn't cant:can't wont:won't isnt:isn't arent:aren't wasnt:wasn't werent:weren't havent:haven't hasnt:hasn't hadnt:hadn't couldnt:couldn't wouldnt:wouldn't shouldnt:shouldn't thats:that's whats:what's youre:you're youve:you've ive:I've " +
    "enviroment:environment evrything:everything everythign:everything somethign:something somehting:something soemthing:something anythign:anything nothign:nothing embarass:embarrass exmaple:example excelent:excellent existance:existence experiance:experience finaly:finally foward:forward goverment:government grammer:grammar gaurd:guard happend:happened immediatly:immediately importnat:important intresting:interesting knowlege:knowledge libary:library maintainance:maintenance mispell:misspell neccessary:necessary necesary:necessary noticable:noticeable " +
    "ocasion:occasion orignal:original peice:piece peple:people poeple:people perfrom:perform possable:possible prefered:preferred previosly:previously privte:private probaly:probably probly:probably publically:publicly quesiton:question questoin:question realy:really recomend:recommend refered:referred relevent:relevant remeber:remember rember:remember repitition:repetition reponse:response resturant:restaurant shcedule:schedule scedule:schedule sentance:sentence similiar:similar sinse:since sometiems:sometimes strenght:strength succesful:successful successfull:successful suprise:surprise " +
    "throught:through togehter:together togther:together truely:truly tyr:try unfortunatly:unfortunately usefull:useful useing:using usualy:usually vrey:very veyr:very wether:whether wehn:when whne:when wehre:where whre:where writting:writing yoru:your yuor:your yuo:you oyu:you yse:yes";
  const FIX = Object.create(null); for (const p of LIST.split(" ")) { const [a, b] = p.split(":"); FIX[a] = b.replace("_", " "); }
  let on = true, own = Object.create(null), last = null, self = false; const skip = new Set();
  const take = (s) => { if (!s) return; on = s.autoCorrect !== false; own = Object.assign(Object.create(null), s.typoFixes); for (const k in own) skip.delete(k); };
  const lookup = (w) => { const k = w.toLowerCase(); if (skip.has(k)) return ""; const to = own[k] || FIX[k]; if (!to || to === w) return "";
    return w.length > 1 && w === w.toUpperCase() ? to.toUpperCase() : /^[A-Z]/.test(w) ? to[0].toUpperCase() + to.slice(1) : to; };
  // The word that ends at `end`, or null inside code, paths, links, commands and names like foo_bar.
  function wordAt(v, end) {
    const m = /(^|[\s("'])([A-Za-z']+)$/.exec(v.slice(0, end)); if (!m) return null;
    const line = v.slice(v.lastIndexOf("\n", end - 1) + 1, end); if (/^\s*\//.test(line) || (line.match(/`/g) || []).length % 2 || (v.slice(0, end).match(/```/g) || []).length % 2) return null;
    return { word: m[2], start: end - m[2].length };
  }
  const ok = (t) => t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && /^(text|search)?$/.test(t.type))) && t.spellcheck !== false && !t.readOnly;
  // insertText keeps the box's own undo history, so Ctrl+Z works too.
  function swap(t, a, b, text, caret) { self = true; try { t.setSelectionRange(a, b); document.execCommand("insertText", false, text); if (caret !== undefined) t.setSelectionRange(caret, caret); } finally { self = false; } }
  function fix(t, end, tail) {
    const w = wordAt(t.value, end), to = w && lookup(w.word); if (!to) return false;
    const pos = t.selectionStart, shift = to.length - w.word.length;
    swap(t, w.start, end, to, pos + shift); last = { t, from: w.word, to, start: w.start, at: pos + shift, tail }; return true;
  }
  document.addEventListener("input", (e) => {
    if (self) return; last = null; const t = e.target; if (!on || e.isComposing || e.inputType !== "insertText" || !/^[ .,!?;:)]$/.test(e.data || "") || !ok(t) || t.selectionStart !== t.selectionEnd) return;
    // "." and ":" may be the start of a file name or link: wait for the space after them.
    let end = t.selectionStart - 1; if (/[.:]/.test(e.data)) return; if (e.data === " ") while (end > 0 && /[.:]/.test(t.value[end - 1])) end--;
    fix(t, end, t.value.slice(end, t.selectionStart));
  }, true);
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    if (e.key === "Enter" && on && !e.isComposing && ok(t) && t.selectionStart === t.selectionEnd) { let end = t.selectionStart; while (end > 0 && /[.:!?]/.test(t.value[end - 1])) end--; fix(t, end, ""); last = null; return; }
    if (e.key === "Backspace" && last && last.t === t && t.selectionStart === last.at && t.selectionEnd === last.at && !e.ctrlKey && !e.altKey) {
      e.preventDefault(); const l = last, k = l.from.toLowerCase(); last = null; skip.add(k);
      swap(t, l.start, l.start + l.to.length, l.from, l.at - l.to.length + l.from.length);
      if (own[k] && window.hq) hq.set({ typoForget: k });
    } else if (e.key.length > 1 && e.key !== "Shift") last = null;
  }, true);
  document.addEventListener("mousedown", () => { last = null; }, true);
  if (window.hq) { hq.settings().then(take).catch(() => {}); hq.on("settings", take); }
  window.HQTypo = { lookup };
})();
