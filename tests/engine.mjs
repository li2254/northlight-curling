// Run with node tests/engine.mjs. Exercise the actual inline engine
// without loading the DOM, installing dependencies or requesting any assets.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInThisContext } from "node:vm";

const html = readFileSync(new URL("../game/index.html", import.meta.url), "utf8");
const start = html.indexOf("// ---------- constants");
const end = html.indexOf("// ---------- rendering", start);
assert.ok(start > 0 && end > start, "engine markers missing");
const game = runInThisContext(`(() => {
  "use strict";
  ${html.slice(start, end)}
  return { G, TEE, HACK, SHEET, HOUSE_R, STONE_R, BACK_LINE, HOG_FAR, DIFFICULTY,
    makeStone, isGuard, scoreEnd, nextHammer, teamToThrow, remaining, stepStones,
    simulateShot, deliver, finishDelivery, finishEnd, startNextEnd, newMatch,
    aiChoose, update };
})()`, { filename: "game/index.html", lineOffset: html.slice(0, start).split("\n").length - 3 });
const { G, TEE, SHEET, HOUSE_R, STONE_R, BACK_LINE, HOG_FAR, makeStone } = game;
G.muted = true;
const stone = (team, dx = 0, dy = 0) => makeStone(team, TEE.x + dx, TEE.y + dy);
const board = stones => stones.filter(s => s.inPlay).map(s => [s.team, s.x, s.y]);

// Fixtures start on the human's turn. Use a cap so a stalled stone or CPU fails.
function position(thrown = 0) {
  game.newMatch(true);
  Object.assign(G, { phase: "aim", hammer: 1 - thrown % 2, thrown });
}
function advance(phase, fps = 60) {
  let frames = 0;
  while (G.phase === phase && ++frames <= fps * 15) game.update(1 / fps);
  assert.notEqual(G.phase, phase, `stalled during ${phase}`);
}

test("opening position has two valid completed ends and nine deliveries", () => {
  game.newMatch(false);
  assert.deepEqual([G.phase, G.end, G.thrown, G.hammer], ["aim", 3, 9, 0]);
  assert.deepEqual(G.endScores, [[4, 0], [0, 3]]);
  assert.deepEqual(G.score, [4, 3]);
  assert.deepEqual([game.remaining(0), game.remaining(1)], [4, 3]);
  assert.equal(game.scoreEnd(G.stones).team, 1);
});

test("house includes biters, excludes removed stones and resolves exact ties", () => {
  const edge = stone(0, HOUSE_R + STONE_R);
  const outside = stone(1, -HOUSE_R - STONE_R - 0.01);
  const removed = Object.assign(stone(1), { inPlay: false });
  assert.deepEqual(game.scoreEnd([outside, removed, edge]).counting, [edge.id]);
  const a = stone(0, 64), b = stone(1, -64), c = stone(0), d = stone(0, 0, -32);
  for (const pair of [[a, b], [b, a], []]) {
    const result = game.scoreEnd(pair);
    assert.deepEqual([result.team, result.points, result.counting], [-1, 0, []]);
  }
  const result = game.scoreEnd([a, b, c, d, edge]);
  assert.deepEqual([result.team, result.points, result.counting], [0, 2, [c.id, d.id]]);
});

test("blank retains hammer, steal retains hammer, scoring with hammer gives it up", () => {
  for (const hammer of [0, 1]) {
    assert.equal(game.nextHammer(hammer, game.scoreEnd([])), hammer);
    for (const scorer of [0, 1]) {
      assert.equal(game.nextHammer(hammer, game.scoreEnd([stone(scorer)])), 1 - scorer);
    }
  }
});

test("ties after six and seven go to extra ends, new match resets the format", () => {
  game.newMatch(true);
  for (let n = 1; n <= 7; n++) {
    G.thrown = 16;
    game.finishEnd();
    assert.equal(G.phase, "endbreak");
    assert.equal(G.extraEnd, n >= 6);
    assert.equal(G.totalEnds, Math.max(6, n + 1));
    game.startNextEnd();
    assert.equal(G.hammer, 0);
  }
  G.thrown = 16;
  G.stones.push(stone(1));
  game.finishEnd();
  assert.deepEqual([G.phase, G.end, ...G.score], ["final", 8, 0, 1]);
  game.newMatch(true);
  assert.deepEqual([G.end, G.totalEnds, G.extraEnd, G.thrown], [1, 6, false, 0]);
  assert.deepEqual(G.endScores, []);
});

test("hog requires full clearance except on contact, sides and back differ", () => {
  for (const [offset, contact, legal] of [[0, false, false], [0.01, false, true], [-5, true, true]]) {
    position();
    const s = game.deliver(0, 0, 300, 0);
    Object.assign(s, { x: HOG_FAR + STONE_R + offset, vx: 0, contact });
    game.finishDelivery();
    assert.equal(s.inPlay, legal);
  }
  for (const [x, y, legal] of [
    [TEE.x, SHEET.y0 + STONE_R, false], [TEE.x, SHEET.y1 - STONE_R, false],
    [BACK_LINE + STONE_R - 1, TEE.y, true], [BACK_LINE + STONE_R, TEE.y, false],
  ]) {
    const s = makeStone(0, x, y);
    s.vx = 20;
    game.stepStones([s], 1 / 120, null);
    assert.equal(s.inPlay, legal);
  }
});

test("indirect guard removal resets the whole sheet on shot 5 but is legal on shot 6", () => {
  assert.equal(game.isGuard(stone(1, -HOUSE_R - STONE_R)), false);
  assert.equal(game.isGuard(stone(1, 2, 118)), false);
  for (const thrown of [4, 5]) {
    position(thrown);
    const guard = stone(1, -115);
    const front = makeStone(0, HOG_FAR + 25, TEE.y);
    G.stones.push(front, guard, stone(1, 0, 60));
    assert.equal(game.isGuard(guard), true);
    const before = board(G.stones);
    const prediction = game.simulateShot(G.stones, 0, 0, 430, 0, true);
    assert.equal(prediction.violation, thrown === 4 ? "guard" : "");
    const shooter = game.deliver(0, 0, 430, 0);
    advance("slide");
    assert.equal(G.thrown, thrown + 1);
    assert.deepEqual(board(G.stones), board(prediction.stones));
    if (thrown === 4) {
      assert.equal(shooter.inPlay, false);
      assert.deepEqual(board(G.stones), before);
    } else {
      assert.equal(guard.inPlay, false);
      assert.ok(front.x > before[0][1]);
    }
  }
});

test("preview leaves ice untouched and matches live draws and hits at 30/60/144 Hz", () => {
  for (const fps of [30, 60, 144]) {
    for (const shot of [[-0.03, 330, 1], [0.012, 420, -0.4]]) {
      position(8);
      G.stones.push(stone(1), stone(0, 58, -8));
      const before = structuredClone(G.stones);
      const sim = game.simulateShot(G.stones, 0, ...shot, true);
      assert.deepEqual(G.stones, before);
      assert.ok(sim.path.length > 1);
      assert.equal(Boolean(sim.impact), shot[1] === 420);
      const shooter = game.deliver(0, ...shot);
      assert.equal(shooter.id, before.at(-1).id + 1, "preview consumed a stone ID");
      advance("slide", fps);
      assert.equal(G.thrown, 9);
      assert.deepEqual(board(G.stones), board(sim.stones));
    }
  }
});

test("pause and help freeze delivery, sweeping carries farther and reduces curl", () => {
  function draw(sweep) {
    position();
    const s = game.deliver(0, 0, 300, 1);
    for (const key of ["paused", "help"]) {
      G[key] = true;
      const before = structuredClone(s);
      game.update(1 / 30);
      assert.deepEqual(s, before);
      G[key] = false;
    }
    G.sweepHeld = sweep;
    advance("slide");
    assert.equal(s.inPlay, true);
    return s;
  }
  const plain = draw(false), swept = draw(true);
  assert.ok(swept.x > plain.x && plain.y > swept.y && swept.y >= TEE.y);
});

function predictCPU() {
  const p = game.aiChoose(1);
  return game.simulateShot(G.stones, 1, p.angle, p.power, p.spin, false, p.targetX);
}

test("CPU respects protected guards with both direct and indirect hits available", () => {
  game.newMatch(true);
  G.thrown = 4;
  G.stones.push(makeStone(1, HOG_FAR + 25, TEE.y), stone(0, -115), stone(0));
  const before = board(G.stones);
  for (let i = 0; i < 3; i++) {
    G.difficulty = i;
    assert.notEqual(predictCPU().violation, "guard");
    assert.deepEqual(board(G.stones), before);
  }
});

test("PRO changes its hammer strategy with the end and protects shot stone", () => {
  game.newMatch(true);
  Object.assign(G, { end: 5, hammer: 1, thrown: 15, difficulty: 2 });
  const blank = game.scoreEnd(predictCPU().stones);
  assert.equal(blank.points, 0);
  assert.equal(game.nextHammer(G.hammer, blank), 1);
  G.end = 6;
  assert.equal(game.scoreEnd(predictCPU().stones).team, 1);
  G.hammer = 0;
  G.thrown = 14;
  G.stones.push(stone(1));
  const protectedHouse = predictCPU();
  assert.equal(game.isGuard(protectedHouse.delivered), true);
  assert.equal(game.scoreEnd(protectedHouse.stones).team, 1);
});

test("AI closes an open house with improving accuracy and can take out the button", t => {
  const errors = game.DIFFICULTY.map(({ label }, difficulty) => {
    game.newMatch(true);
    Object.assign(G, { end: 6, hammer: 1, thrown: 15, difficulty });
    let sum = 0;
    const samples = 20;
    for (let i = 0; i < samples; i++) {
      const { delivered } = predictCPU();
      sum += Math.hypot(delivered.x - TEE.x, delivered.y - TEE.y);
    }
    t.diagnostic(`${label} mean distance to button over ${samples} shots = ${(sum / samples).toFixed(2)} px`);
    return sum / samples;
  });
  assert.ok(errors[0] > errors[1] && errors[1] > errors[2]);
  G.stones.push(stone(0));
  const sim = predictCPU();
  assert.equal(game.scoreEnd(sim.stones).team, 1);
  assert.equal(sim.stones[0].inPlay, false);
});

// A simple player uses the visible ice. Aim a straight hit at a rival
// counting stone, otherwise alternate clockwise and counterclockwise draws.
function playHumanShot(turn) {
  const result = game.scoreEnd(G.stones);
  if (result.team === 1) {
    const s = G.stones.find(s => s.id === result.counting[0]);
    const angle = Math.atan2(s.y - game.HACK.y, s.x - game.HACK.x);
    game.deliver(0, angle, 412, 0);
  } else {
    const side = turn % 2 ? 1 : -1;
    game.deliver(0, 0.07 * side, 331, -0.75 * side);
  }
}

test("full match through live CPU turns and scripted human deliveries", t => {
  G.difficulty = 1;
  game.newMatch(true);
  const totals = [0, 0];
  let deliveries = 0;
  while (G.phase !== "final") {
    assert.ok(G.end <= 12, "match did not finish");
    const used = [0, 0];
    for (let i = 0; i < 16; i++) {
      const team = i % 2 ? G.hammer : 1 - G.hammer;
      assert.equal(game.teamToThrow(), team);
      assert.equal(game.remaining(team), 8 - used[team]);
      assert.equal(G.phase, team ? "aiAim" : "aim");
      if (team) advance("aiAim", 30);
      else playHumanShot(used[0]);
      assert.equal(G.delivered.team, team);
      advance("slide", 30);
      assert.equal(G.thrown, i + 1);
      used[team]++;
      deliveries++;
    }
    assert.deepEqual(used, [8, 8]);
    assert.deepEqual([game.remaining(0), game.remaining(1)], [0, 0]);
    assert.equal(G.endScores.length, G.end);
    const points = G.endScores.at(-1);
    // Independent score by team to check the scoreboard against the final ice.
    const distances = [0, 1].map(team => G.stones
      .filter(s => s.inPlay && s.team === team)
      .map(s => Math.hypot(s.x - TEE.x, s.y - TEE.y))
      .filter(d => d <= HOUSE_R + STONE_R));
    const earned = distances.map((ds, team) => ds.filter(d => d < Math.min(...distances[1 - team])).length);
    assert.deepEqual(points, earned);
    for (let i = 0; i < 2; i++) totals[i] += points[i];
    assert.deepEqual(G.score, totals);
    const done = G.end >= 6 && totals[0] !== totals[1];
    assert.equal(G.phase, done ? "final" : "endbreak");
    t.diagnostic(`End ${G.end} | hammer ${G.hammer ? "CPU" : "YOU"} | ${points.join("-")} | total ${totals.join("-")}`);
    if (!done) {
      const hammer = points[0] ? 1 : points[1] ? 0 : G.hammer;
      game.startNextEnd();
      assert.equal(G.hammer, hammer);
      assert.equal(G.stones.length, 0);
    }
  }
  assert.ok(deliveries >= 96);
  t.diagnostic(`${deliveries} deliveries, ${deliveries / 2} per team, final ${G.score.join("-")}`);
});

test("1,600 seeded shots: previews equal live outcomes across refresh rates", t => {
  let seed = 3543211;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const counts = { guard: 0, hog: 0, out: 0, legal: 0 };
  const live = stones => stones.filter(s => s.inPlay);
  let worstOverlap = 0;
  for (let scenario = 0; scenario < 100; scenario++) {
    game.newMatch(true);
    G.difficulty = scenario % 3;
    for (let i = 0; i < 16; i++) {
      const team = game.teamToThrow();
      const p = team && scenario < 15 ? game.aiChoose(team) : {
        angle: (random() - 0.5) * 0.32,
        power: 280 + random() * (i % 4 ? 60 : 160),
        spin: random() * 2 - 1,
      };
      const pred = game.simulateShot(G.stones, team, p.angle, p.power, p.spin, true, p.targetX);
      counts[pred.violation || "legal"]++;
      assert.ok(game.deliver(team, p.angle, p.power, p.spin, p.kind, p.targetX));
      advance("slide", [24, 30, 60, 144][i % 4]);
      const ice = live(G.stones);
      assert.deepEqual(ice, live(pred.stones));
      for (let j = 0; j < ice.length; j++) {
        for (const b of ice.slice(j + 1)) {
          const a = ice[j];
          worstOverlap = Math.max(worstOverlap, 2 * STONE_R - Math.hypot(a.x - b.x, a.y - b.y));
        }
      }
    }
  }
  t.diagnostic(`24/30/60/144 Hz | ${JSON.stringify(counts)} | max overlap ${worstOverlap.toFixed(4)} px`);
  assert.ok(worstOverlap < 0.01);
  assert.ok(Object.values(counts).every(n => n > 0));
});
