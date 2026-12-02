"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const { WebSocket } = require("ws");
const { launch } = require("../server");
const rules = require("../public/neon-rules");

const names = { u: "up", d: "down", l: "left", r: "right", w: "wait" };
const route = "uu uu uu uu ur dr ru ru ru rr uu uu rr rr rd ur ud rd rd ld lr lr ld lu dl dl du lu dl ul dl rd dd dd ll ll"
  .split(" ").map((pair) => [...pair].map((name) => names[name]));

test("solo hints lead the rabbit safely through both levels", () => {
  for (const [levelId, level] of rules.levels.entries()) {
    let state = rules.startSolo(0, levelId);
    for (let turns = 0; turns < 90 && !state.result; turns++) {
      const suggestion = rules.hint(state);
      assert(suggestion);
      assert(!rules.preview(state).includes(suggestion.tile));
      state = rules.resolve(state, [suggestion.move]);
      assert.equal(state.rabbits.length, 1);
    }
    assert.equal(state.result, "won");
    assert.deepEqual(state.carried, [level.carrots.length]);
  }
});

test("the solo shortcut can be crossed before the gate timer runs out", () => {
  const open = ["right", "right", "right", "up", "up"].reduce(
    (state, move) => rules.resolve(state, [move]), rules.startSolo(),
  );
  const level = rules.levels[0];
  assert.deepEqual(open.rabbits, [level.plate]);
  assert(open.gate);
  const crossed = ["up", "right", "right"].reduce((state, move) => rules.resolve(state, [move]), open);
  assert.deepEqual(crossed.rabbits, [level.door]);
  assert(crossed.gate);
  assert(!rules.resolve(crossed, ["left"]).gate);
});

test("co-op handoff keeps the selected rabbit and confirmed harvest", () => {
  const coOp = rules.resolve(rules.start(), ["up", "right"]);
  const solo = rules.toSolo(coOp, 1);
  assert.deepEqual(solo.rabbits, [coOp.rabbits[1]]);
  assert.equal(solo.soloSeat, 1);
  assert.equal(solo.turn, coOp.turn);
  assert.deepEqual(solo.remaining, coOp.remaining);
  assert.equal(rules.resolve(solo, ["wait"]).turn, coOp.turn + 1);
});

test("a caught rabbit drops its entire carried stack on the board", () => {
  const start = rules.start();
  const tile = rules.preview(start).find((pos) => !rules.levels[0].homes.includes(pos) && pos !== start.remaining[2]);
  const attempted = { ...start, rabbits: [tile, start.rabbits[1]], carried: [2, 0], remaining: [start.remaining[2]] };
  const caught = rules.resolve(attempted, ["wait", "wait"]);
  assert.deepEqual(caught.rabbits, [null, start.rabbits[1]]);
  assert.deepEqual(caught.carried, [0, 0]);
  assert.equal(caught.remaining.filter((pos) => pos === tile).length, 2);
  assert.equal(caught.result, null);
});

test("a room resolves turns in sync, resumes its seats, and ends on solo handoff", { timeout: 10000 }, async (t) => {
  const app = launch();
  t.after(() => new Promise((resolve) => app.close(resolve)));
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const host = `127.0.0.1:${app.server.address().port}`;

  async function player() {
    const socket = new WebSocket(`ws://${host}/neon/socket`, { origin: `http://${host}` });
    const pending = [];
    const waiters = [];
    socket.on("message", (event) => {
      const msg = JSON.parse(event.toString());
      const index = waiters.findIndex(({ accept }) => accept(msg));
      if (index < 0) pending.push(msg);
      else waiters.splice(index, 1)[0].done(msg);
    });
    await once(socket, "open");
    return {
      send(message) { socket.send(JSON.stringify(message)); },
      next(accept) {
        const index = pending.findIndex(accept);
        if (index >= 0) return Promise.resolve(pending.splice(index, 1)[0]);
        return new Promise((done) => waiters.push({ accept, done }));
      },
      async close() {
        socket.close();
        await once(socket, "close");
      },
    };
  }

  const is = (type) => (message) => message.type === type;
  let cyan = await player();
  cyan.send({ type: "create", name: "  Moon   Hopper  " });
  const session = await cyan.next(is("session"));
  assert.equal(session.seat, 0);
  assert.match(session.code, /^[A-Z2-9]{6}$/);
  let amber = await player();
  amber.send({ type: "join", code: session.code, name: "Nova" });
  const partner = await amber.next(is("session"));
  assert.equal(partner.seat, 1);
  const joined = await cyan.next((m) => m.type === "state" && m.connected.every(Boolean));
  assert.deepEqual(joined.names, ["Moon Hopper", "Nova"]);
  amber.send({ type: "rename", name: "Nova Prime" });
  const renamed = await cyan.next((m) => m.type === "state" && m.names[1] === "Nova Prime");
  assert.deepEqual(renamed.names, ["Moon Hopper", "Nova Prime"]);

  let expected = rules.start();
  let crossed = false;
  for (const [turn, moves] of route.entries()) {
    cyan.send({ type: "plan", round: 0, turn, action: moves[0] });
    const locked = await cyan.next((m) => m.type === "state" && m.state.turn === turn && m.ready[0] && !m.ready[1]);
    assert.deepEqual(locked.state, expected);
    if (turn === 7) {
      await amber.close();
      await cyan.next((m) => m.type === "state" && !m.connected[1]);
      amber = await player();
      amber.send({ type: "resume", code: session.code, token: partner.token });
      assert.equal((await amber.next(is("session"))).seat, 1);
      const resumed = await amber.next((m) => m.type === "state" && m.connected.every(Boolean));
      assert.equal(resumed.state.turn, turn);
      assert.equal(resumed.ready[0], true);
      assert.deepEqual(resumed.names, ["Moon Hopper", "Nova Prime"]);
    }
    amber.send({ type: "plan", round: 0, turn, action: moves[1] });
    expected = rules.resolve(expected, moves);
    if (expected.rabbits.includes(rules.levels[0].door)) {
      assert(expected.rabbits.includes(rules.levels[0].plate));
      crossed = true;
    }
    const advanced = (m) => m.type === "state" && m.state.turn === turn + 1;
    for (const client of [cyan, amber]) {
      const actual = await client.next(advanced);
      assert.deepEqual(actual.state, expected);
      assert.deepEqual(actual.ready, [false, false]);
    }
    // The real-time test sends turns faster than the room's per-client budget.
    if (turn === 19) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.equal(expected.result, "won");
  assert(crossed);
  cyan.send({ type: "restart", round: 0 });
  const restarted = await amber.next((m) => m.type === "state" && m.round === 1);
  assert.equal(restarted.state.turn, 0);
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const recovery = "uu uu uu uu ur dr ru ru ru rr uu uu ur".split(" ");
  for (const [turn, pair] of recovery.entries()) {
    cyan.send({ type: "plan", round: 1, turn, action: names[pair[0]] });
    amber.send({ type: "plan", round: 1, turn, action: names[pair[1]] });
    const packet = await amber.next((m) => m.type === "state" && m.round === 1 && m.state.turn === turn + 1);
    if (turn === recovery.length - 1) {
      assert.equal(packet.state.rabbits[0], null);
      assert.equal(packet.state.result, null);
      assert.equal(packet.state.remaining.length, rules.levels[0].carrots.length);
      assert.match(packet.state.message, /dropped 1 carrot/);
    }
  }
  cyan.send({ type: "leave" });
  await amber.next((m) => m.type === "state" && m.round === 1 && m.state.turn === 13 && !m.connected[0]);

  const rescueRoute = "rruurrrddddddllulluuuuulldddldddll";
  for (const [index, move] of [...rescueRoute].entries()) {
    if (index % 18 === 0) await new Promise((resolve) => setTimeout(resolve, 1000));
    amber.send({ type: "plan", round: 1, turn: 13 + index, action: names[move] });
    expected = (await amber.next((m) => m.type === "state" && m.round === 1 && m.state.turn === 14 + index)).state;
  }
  assert.equal(expected.result, "won");
  assert.deepEqual(expected.carried, [0, rules.levels[0].carrots.length]);
  cyan = await player();
  cyan.send({ type: "resume", code: session.code, token: session.token });
  await cyan.next(is("session"));
  amber.send({ type: "restart", round: 1, next: true });
  const secondLevel = await cyan.next((m) => m.type === "state" && m.round === 2);
  assert.equal(secondLevel.state.level, 1);
  assert.deepEqual(secondLevel.state.rabbits, rules.levels[1].homes);
  assert.equal(secondLevel.state.remaining.length, 5);
});
