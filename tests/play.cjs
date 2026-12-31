// Optional development-only native Canvas test. The game itself needs no packages.
// With @napi-rs/canvas available, run node tests/play.cjs [capture-directory].
const { createCanvas } = require("@napi-rs/canvas");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const html = fs.readFileSync(path.join(__dirname, "../game/index.html"), "utf8");
assert.doesNotMatch(html, /<(script|link|img|audio|iframe)\b[^>]*(src|href)\s*=|\b(fetch|XMLHttpRequest|WebSocket|import)\s*\(/i);
const script = html.split("<script>")[1].split("</script>")[0];
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });

// Only the document, the event loop and pointer capture are emulated.
// Drawing goes to a real raster canvas. No external network or asset APIs.
function page(width, height, dpr = 1) {
  const canvas = createCanvas(1,1), messages = {}, listeners = {};
  const events = { addEventListener(name, fn) { (listeners[name] ??= []).push(fn); } };
  function fire(name, props) {
    assert.ok(listeners[name], "missing listener for " + name);
    for (const f of listeners[name]) f({ type: name, preventDefault() {}, ...props });
  }
  let captured = null, raf, time = 0;
  Object.assign(canvas, events, {
    style: {},
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }),
    setPointerCapture(id) { captured = id; },
  });
  const document = {
    ...events, getElementById: id => id === "game" ? canvas : messages,
    createElement: name => { assert.equal(name, "canvas"); return createCanvas(1,1); },
  };
  const window = { ...events, devicePixelRatio: dpr };
  // Use the same JS realm as Node to avoid proxy overhead inside the fixed stepper.
  const init = vm.runInThisContext(`(function(window,document,location,requestAnimationFrame,globalThis) {
    ${script}
    return { ...globalThis.__game, V, getPreview, marker: () => forecast?.finish };
  })`, { filename: "game/index.html" });
  const api = init(window, document, { hash: "" }, f => { raf = f; }, {});
  const { G, V } = api;
  function frames(n=1) { for (let i=0; i<n; i++) raf(time+=1000/30); }
  function button(name) {
    const b=G.buttons.find(b=>b.id===name);
    assert.ok(b,"missing control "+name+" in "+G.phase);
    return { x: b.x+b.w/2, y:b.y+b.h/2 };
  }
  function point(x,y) {
    return {
      x: V.cx+(V.tall ? y-300 : x-480)*V.scale,
      y: V.cy+(V.tall ? 480-x : y-300)*V.scale,
    };
  }
  function send(ev, p, id=1) {
    fire("pointer"+ev, { pointerId:id, button:0, pointerType:V.tall?"touch":"mouse",
      clientX:p.x*V.unit, clientY:p.y*V.unit });
    if (ev==="up" || ev==="cancel") {
      if (captured===id) {
        captured=null; fire("lostpointercapture",{ pointerId:id });
      }
    }
  }
  function tap(target) {
    const p=typeof target==="string"?button(target):target;
    send("down",p);send("up",p);
  }
  function key(key) { fire("keydown",{key});fire("keyup",{key}); }
  function size(w,h) {
    width=w;height=h;fire("resize");
    assert.equal(canvas.width, Math.round(w*dpr));
    for(const b of G.buttons) {
      assert.ok(b.x>=-3 && b.y>=-3 && b.x+b.w<=V.width+3 && b.y+b.h<=V.height+3,
        "off-screen "+b.id+" at "+w+"x"+h);
    }
    assert.ok(V.top>=110 && V.bottom<V.height, "rink outside viewport");
  }
  function capture(name) {
    if (!out) return;
    api.render();
    let buf;
    for(let quality=92;quality>=68;quality-=2){
      buf=canvas.toBuffer("image/jpeg",quality);
      if(buf.length<=262144)break;
    }
    assert.ok(buf.byteLength>10000 && buf.byteLength<=262144);
    fs.writeFileSync(path.join(out,name+".jpg"),buf);
    console.log(`  ${name}.jpg  ${canvas.width} × ${canvas.height}  ${buf.byteLength} B`);
  }
  // Fast-forward idle intervals only. The updater uses the same fixed steps.
  function until(stop) {
    for(let i=0;i<500&&!stop();i++)api.update(1/30);
    assert.ok(stop(),"time limit during "+G.phase);
    api.render();
  }
  return { ...api, fire, frames, tap, send, key, size, point, button, capture, until };
}

console.log("Native Canvas | inline game loaded without network APIs");
const desk=page(1440,810);
{
  const {G,key,send,tap,button,frames,point,fire,capture,until}=desk;
  frames();
  capture("aim");
  assert.equal(G.phase,"aim");
  const old=G.aim.angle;
  send("down",point(780,276));
  send("move",point(780,292));send("up",point(780,292));
  assert.notEqual(G.aim.angle,old);
  const locked=G.aim.angle;
  send("move",button("deliver"));
  assert.equal(G.aim.angle,locked);
  fire("wheel",{deltaY:-100});assert.equal(G.aim.power,335);
  key("ArrowDown");key("ArrowDown");assert.equal(G.aim.power,331);
  key("q");assert.equal(G.aim.spin,-1);key("e");
  tap("difficulty");tap("level2");assert.equal(G.difficulty,2);
  key("d");assert.equal(G.difficulty,0);key("d");
  key("m");assert.ok(G.muted);tap("sound");assert.ok(!G.muted);
  const center=button("weight");
  send("down",center);
  send("move",{x:center.x-78,y:center.y});send("up",{x:center.x-78,y:center.y});
  assert.ok(G.aim.power<331);
  for(let i=0;i<80 && G.aim.power!==316;i++)
    fire("keydown",{key:G.aim.power<316?"ArrowUp":"ArrowDown",shiftKey:true});
  assert.equal(G.aim.power,316);
  tap(point(780,281));tap("deliver");assert.equal(G.phase,"slide");
  frames(31);tap("help");const x=G.delivered.x;
  frames(3);key(" ");assert.equal(G.delivered.x,x);
  tap("close");frames();
  send("down",button("sweep"));frames(23);
  assert.ok(G.sweeping && G.trails.at(-1).sweep.length>0);
  capture("sweep");
  send("up",{x:-30,y:-20});frames();
  assert.ok(!G.sweeping&&!G.sweepHeld);
  fire("keydown",{key:"s"});frames(2);assert.ok(G.sweeping);
  fire("blur");assert.ok(G.paused&&!G.sweepHeld);
  tap("resume");until(()=>G.phase==="aiAim");
  tap("fast");frames(12);
  assert.equal(G.delivered.team,1);
  until(()=>G.phase==="aim");
  assert.equal(G.thrown,11);
  fire("keydown",{key:" "});frames(3);assert.ok(!G.sweeping);
  frames(5);assert.ok(G.sweeping);
  fire("keyup",{key:" "});frames();assert.ok(!G.sweeping);
  console.log("PASS mouse aim lock, wheel, drag, keys, audio toggle, difficulty, help, sweep, blur, CPU speed");
}

const phone=page(390,844,2);
{
  const {G,tap,button,send,frames,point,fire,capture,size,until,marker}=phone;
  frames(2);
  tap("fine-");tap("spin+");tap("spin-");tap("preset2");
  assert.equal(G.aim.spin,-.75);
  assert.ok(Math.abs(G.aim.angle-.033)<1e-6);
  const sight=point(773,285);
  send("down",sight);
  frames(2);
  capture("portrait");
  send("up",sight);
  tap("preset1");assert.equal(G.aim.power,298);
  tap("straight");assert.equal(G.aim.spin,0);
  const p=point(795,331);
  send("down",p);
  send("down",button("deliver"),2);send("up",button("deliver"),2);
  send("up",p);
  assert.equal(G.phase,"aim");
  assert.ok(Math.abs(G.aim.angle-Math.atan2(31,683))<.0001);
  tap("deliver");frames(9);
  send("down",button("sweep"));frames(7);
  assert.ok(G.sweeping);send("cancel",p);frames();assert.ok(!G.sweeping);
  send("down",point(430,300));frames(2);
  assert.ok(G.sweepHeld);
  const pos=G.delivered.x;
  size(844,390);
  assert.equal(G.delivered.x,pos);assert.ok(!G.sweepHeld);
  const shooter=G.delivered, forecast=marker();
  tap("pause");frames(2);assert.equal(G.delivered.x,pos);
  tap("restart");tap("close");tap("resume");
  until(()=>G.phase==="aiAim");
  assert.deepEqual(shooter,forecast);
  console.log("PASS sweep release marker equals actual finish after resizing and resuming");
  until(()=>G.phase==="aim");
  assert.equal(G.thrown,11);
  for(const [w,h] of [[320,568],[360,740],[412,915],[667,375],[1024,768],[768,1024],[820,820],[390,844]])size(w,h);
  tap("score");tap("levels");tap("level0");tap("resume");
  assert.equal(G.difficulty,0);
  fire("keydown",{key:"r"});tap("start");
  assert.equal(G.end,1);assert.equal(G.phase,"aiAim");
  console.log("PASS portrait aim, multi-touch lock, pointer cancellation, rotation, modal isolation, 9 viewports");
}

// Complete a fresh match via the buttons and on-ice tapping alone.
// Use direct hits or draws aimed at the button, with no access to future positions.
{
  const {G,tap,point,until,scoreEnd,capture}=phone;
  let turns=0,ai=0;
  while(G.phase!=="final"){
    if(G.phase==="endbreak") {
      console.log(`  End ${G.end} • ${G.score.join("-")} • next hammer ${phone.TEAM[G.pendingHammer].name}`);
      tap("next");continue;
    }
    if(G.phase==="aiAim"){
      until(()=>G.phase==="slide");ai++;
    }else if(G.phase==="aim"){
      const r=scoreEnd(G.stones);
      const rival=r.team===1?G.stones.find(s=>s.id===r.counting[0]):null;
      tap("straight");tap(rival?"preset3":"preset2");
      tap(point(rival?.x??795,rival?.y??300));tap("deliver");
      turns++;
    }
    assert.equal(G.phase,"slide");
    until(()=>G.phase!=="slide");
    assert.ok(turns+ai<=192);
  }
  assert.equal(turns,8*G.end);assert.equal(ai,turns);
  console.log(`PASS touch-only Rookie match | ${G.end} ends | ${turns} + ${ai} stones | final ${G.score.join("-")}`);
  phone.size(720,405);
  capture("final");
  tap("again");
  assert.equal(G.end,1);assert.equal(G.thrown,0);
  assert.deepEqual(G.score,[0,0]);
  console.log("PASS rematch resets scoreboard and stones");
}
