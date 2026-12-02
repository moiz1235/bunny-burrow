"use strict";

const NeonRules = (() => {
  const map = [
    "#############",
    "#..g.c..g.c.#",
    "#.###.#.###.#",
    "#g..g.#..g..#",
    "#....gDg...g#",
    "#.##p##.###.#",
    "#..g..#..g..#",
    "#AB...#..c..#",
    "#############",
  ];
  const width = map[0].length;
  const height = map.length;
  const cells = map.join("");
  const index = (x, z) => z * width + x;
  const directions = { up: [-1, 0], right: [0, 1], down: [1, 0], left: [0, -1] };
  const actions = [...Object.keys(directions), "wait"];
  const homes = [cells.indexOf("A"), cells.indexOf("B")];
  const plate = cells.indexOf("p");
  const door = cells.indexOf("D");
  const gateDuration = 4;
  const carrots = [...cells].flatMap((cell, pos) => cell === "c" ? [pos] : []);
  const patrols = [
    [[3,1], [4,1], [5,1], [5,2], [5,3], [5,4], [5,3], [5,2], [5,1], [4,1], [3,1], [2,1], [1,1], [2,1]],
    [[11,5], [11,6], [11,7], [10,7], [9,7], [8,7], [7,7], [7,6], [7,5], [7,4], [7,3], [8,3], [9,3], [10,3], [11,3], [11,4]],
  ].map((route) => route.map(([x, z]) => index(x, z)));

  function step(pos, action, gateOpen) {
    if (!Object.hasOwn(directions, action)) return pos;
    const [dz, dx] = directions[action];
    const x = pos % width + dx;
    const z = Math.floor(pos / width) + dz;
    if (x < 0 || x >= width || z < 0 || z >= height) return pos;
    const target = index(x, z);
    if (cells[target] === "#" || target === door && !gateOpen) return pos;
    return target;
  }

  function droneAt(patrol, turn) {
    const pos = patrol[turn % patrol.length];
    const next = patrol[(turn + 1) % patrol.length];
    const facing = Object.keys(directions).find((direction) => step(pos, direction, false) === next);
    return { pos, facing };
  }

  function vision(drone, gateOpen) {
    const seen = [];
    let pos = drone.pos;
    for (let i = 0; i < 3; i++) {
      const target = step(pos, drone.facing, gateOpen);
      if (target === pos) break;
      if (cells[target] !== "g" && !homes.includes(target)) seen.push(target);
      pos = target;
    }
    return seen;
  }

  function start() {
    return {
      turn: 0, rabbits: [...homes], facing: ["up", "up"],
      drones: patrols.map((patrol) => droneAt(patrol, 0)),
      remaining: [...carrots], gate: false, result: null, caught: null,
      message: "Use Hint if you’re unsure where to go.",
    };
  }

  function startSolo(seat = 0) {
    return toSolo(start(), seat);
  }

  function toSolo(state, seat) {
    if (state.rabbits.length === 1) return state;
    const escaped = !state.remaining.length && homes.includes(state.rabbits[seat]);
    const caught = state.result === "caught" && state.caught === seat;
    return {
      ...state, rabbits: [state.rabbits[seat]], facing: [state.facing[seat]], soloSeat: seat,
      gateTicks: state.gate ? gateDuration : 0,
      result: caught ? "caught" : escaped ? "won" : null,
      caught: caught ? 0 : null,
      message: caught ? state.message : escaped ? "You made it back with the harvest." : "Use Hint if you’re unsure where to go.",
    };
  }

  function nextDrones(state) {
    return patrols.map((patrol) => droneAt(patrol, state.turn + 1));
  }

  function sweep(drones, gateOpen) {
    return [...new Set(drones.flatMap((drone) => [drone.pos, ...vision(drone, gateOpen)]))];
  }

  function resolve(state, plan) {
    if (state.result || plan.length !== state.rabbits.length || !plan.every((move) => actions.includes(move))) return state;
    const solo = state.rabbits.length === 1;
    // A rabbit arriving on the plate holds the gate open during this turn.
    const projected = state.rabbits.map((pos, i) => step(pos, plan[i], true));
    const onPlate = projected.includes(plate);
    const gateTicks = onPlate ? gateDuration : Math.max(0, (state.gateTicks ?? 0) - 1);
    const inDoorway = state.rabbits[0] === door && projected[0] === door;
    const gate = solo ? gateTicks > 0 || inDoorway : onPlate;
    const rabbits = state.rabbits.map((pos, i) => step(pos, plan[i], gate));
    const turn = state.turn + 1;
    const drones = nextDrones(state);
    const remaining = state.remaining.filter((pos) => !rabbits.includes(pos));
    const danger = new Set([...state.drones.map((d) => d.pos), ...sweep(drones, gate)]);
    const caught = rabbits.findIndex((pos) => danger.has(pos));
    const won = !remaining.length && rabbits.every((pos) => homes.includes(pos));
    let message = remaining.length ? "Stay off the orange tiles." : "Take the carrots back to blue.";
    if (plan.some((move, i) => move !== "wait" && rabbits[i] === state.rabbits[i])) message = "That way is blocked.";
    if (gate !== state.gate) {
      message = gate ? (solo ? "Shortcut open. Cross before the timer runs out." : "The shortcut is open. Your partner can cross.")
        : "The shortcut closed.";
    }
    if (remaining.length < state.remaining.length) message = remaining.length ? "Carrot secured." : "Harvest secured. Head to the airlock.";
    if (won) message = solo ? "You made it back with the harvest." : "Both rabbits made it back with the harvest.";
    if (caught >= 0) message = `${(state.soloSeat ?? caught) === 0 ? "Cyan" : "Amber"} was spotted by a fox drone.`;

    return {
      turn, rabbits, drones, remaining, gate, message,
      facing: plan.map((move, i) => move === "wait" ? state.facing[i] : move),
      result: caught >= 0 ? "caught" : won ? "won" : null,
      caught: caught < 0 ? null : caught,
      ...(solo ? { soloSeat: state.soloSeat, gateTicks } : {}),
    };
  }

  const preview = (state) => [...new Set([...state.drones.map((drone) => drone.pos), ...sweep(nextDrones(state), state.gate)])];

  function hint(state) {
    if (state.rabbits.length !== 1 || state.result) return null;
    const queue = [{ state, first: null }];
    const keyFor = (entry) => [
      ...patrols.map((patrol) => entry.turn % patrol.length), entry.rabbits[0], entry.remaining.join("/"), entry.gateTicks,
    ].join(":");
    const visited = new Set([keyFor(state)]);
    for (const entry of queue) {
      if (entry.state.result === "won") {
        const next = resolve(state, [entry.first]);
        return { move: entry.first, tile: next.rabbits[0] };
      }
      for (const move of actions) {
        const next = resolve(entry.state, [move]);
        if (next.result === "caught" || (move !== "wait" && next.rabbits[0] === entry.state.rabbits[0])) continue;
        const key = keyFor(next);
        if (visited.has(key)) continue;
        visited.add(key);
        queue.push({ state: next, first: entry.first ?? move });
      }
    }
    return null;
  }

  return { map, width, height, cells, directions, actions, homes, plate, door, carrots, start, startSolo, toSolo, step, preview, resolve, hint };
})();

if (typeof module === "object") module.exports = NeonRules;
