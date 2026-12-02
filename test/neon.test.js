"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const { WebSocket } = require("ws");
const { launch } = require("../server");
const rules = require("../public/neon-rules");

const names = { u: "up", d: "down", l: "left", r: "right" };
const route = "uu uu uu uu ur dr ru ru ru rr uu uu rr rr rd ur ud rd rd ld lr lr ld lu dl dl du lu dl ul dl rd dd dd ll ll"
  .split(" ").map((pair) => [...pair].map((name) => names[name]));

test("solo hints lead the rabbit safely through all three carrots and back home", () => {
  let state = rules.startSolo();
  for (let turns = 0; turns < 60 && !state.result; turns++) {
    const suggestion = rules.hint(state);
    assert(suggestion);
    assert(!rules.preview(state).includes(suggestion.tile));
    state = rules.resolve(state, [suggestion.move]);
    assert.equal(state.rabbits.length, 1);
  }
  assert.equal(state.result, "won");
  assert.deepEqual(state.remaining, []);
});

test("the solo shortcut can be crossed before the gate timer runs out", () => {
  const open = ["right", "right", "right", "up", "up"].reduce(
    (state, move) => rules.resolve(state, [move]), rules.startSolo(),
  );
  assert.deepEqual(open.rabbits, [rules.plate]);
  assert(open.gate);
  const crossed = ["up", "right", "right"].reduce((state, move) => rules.resolve(state, [move]), open);
  assert.deepEqual(crossed.rabbits, [rules.door]);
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
  const cyan = await player();
  cyan.send({ type: "create" });
  const session = await cyan.next(is("session"));
  assert.equal(session.seat, 0);
  assert.match(session.code, /^[A-Z2-9]{6}$/);
  let amber = await player();
  amber.send({ type: "join", code: session.code });
  const partner = await amber.next(is("session"));
  assert.equal(partner.seat, 1);
  await cyan.next((m) => m.type === "state" && m.connected.every(Boolean));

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
    }
    amber.send({ type: "plan", round: 0, turn, action: moves[1] });
    expected = rules.resolve(expected, moves);
    if (expected.rabbits.includes(rules.door)) {
      assert(expected.rabbits.includes(rules.plate));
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
  amber.send({ type: "leave" });
  assert.match((await cyan.next(is("ended"))).message, /finish the run in solo/);
});
