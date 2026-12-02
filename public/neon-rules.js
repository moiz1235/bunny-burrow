"use strict";

const NeonRules = (() => {
  const directions = { up: [-1, 0], right: [0, 1], down: [1, 0], left: [0, -1] };
  const actions = [...Object.keys(directions), "wait"];
  const gateDuration = 4;
  const definitions = [
    {
      name: "Orbital Greenhouse",
      map: [
        "#############",
        "#..g.c..g.c.#",
        "#.###.#.###.#",
        "#g..g.#..g..#",
        "#....gDg...g#",
        "#.##p##.###.#",
        "#..g..#..g..#",
        "#AB...#..c..#",
        "#############",
      ],
      patrols: [
        [[3,1], [4,1], [5,1], [5,2], [5,3], [5,4], [5,3], [5,2], [5,1], [4,1], [3,1], [2,1], [1,1], [2,1]],
        [[11,5], [11,6], [11,7], [10,7], [9,7], [8,7], [7,7], [7,6], [7,5], [7,4], [7,3], [8,3], [9,3], [10,3], [11,3], [11,4]],
      ],
    },
    {
      name: "Hydroponics Lab",
      map: [
        "#################",
        "#..c.g...g.c...g#",
        "#.###.#.#.###.#.#",
        "#g..g.#...#...#.#",
        "#..#..#g#g#.#...#",
        "#..g.pD..g..#.c.#",
        "#.###.#.###.#.#.#",
        "#...g.#...#..g..#",
        "#c#...#.g.#.###.#",
        "#AB...g....c...g#",
        "#################",
      ],
      patrols: [
        [[1,1], [2,1], [3,1], [4,1], [5,1], [5,2], [5,3], [5,4], [5,3], [5,2], [5,1], [4,1], [3,1], [2,1]],
        [[11,9], [12,9], [13,9], [14,9], [15,9], [15,8], [15,7], [14,7], [13,7], [12,7], [11,7], [11,8]],
      ],
    },
  ];

  const levels = definitions.map(({ name, map, patrols }) => {
    const width = map[0].length;
    const height = map.length;
    const cells = map.join("");
    const homes = [cells.indexOf("A"), cells.indexOf("B")];
    const plate = cells.indexOf("p");
    const door = cells.indexOf("D");
    const carrots = [...cells].flatMap((cell, pos) => cell === "c" ? [pos] : []);
    const patrolTiles = patrols.map((route) => route.map(([x, z]) => z * width + x));

    function step(pos, action, gateOpen) {
      if (pos === null || !Object.hasOwn(directions, action)) return pos;
      const [dz, dx] = directions[action];
      const x = pos % width + dx;
      const z = Math.floor(pos / width) + dz;
      if (x < 0 || x >= width || z < 0 || z >= height) return pos;
      const target = z * width + x;
      return cells[target] === "#" || target === door && !gateOpen ? pos : target;
    }

    const droneRoutes = patrolTiles.map((route) => route.map((pos, phase) => ({
      pos,
      facing: Object.keys(directions).find((direction) => step(pos, direction, false) === route[(phase + 1) % route.length]),
    })));
    const dronesAt = (turn) => droneRoutes.map((route) => route[turn % route.length]);

    function vision(drone, gate) {
      const seen = [drone.pos];
      let pos = drone.pos;
      for (let i = 0; i < 3; i++) {
        const target = step(pos, drone.facing, gate);
        if (target === pos) break;
        if (cells[target] !== "g" && !homes.includes(target)) seen.push(target);
        pos = target;
      }
      return seen;
    }

    const scans = new Map();
    const phaseKey = (turn) => droneRoutes.map((route) => turn % route.length).join("/");
    function dangerAt(turn, gate) {
      const key = phaseKey(turn) + ":" + Number(gate);
      if (!scans.has(key)) {
        const prior = dronesAt(turn - 1).map((drone) => drone.pos);
        const next = dronesAt(turn).flatMap((drone) => vision(drone, gate));
        scans.set(key, [...new Set([...prior, ...next])]);
      }
      return scans.get(key);
    }

    return { name, map, width, height, cells, homes, plate, door, carrots, step, dronesAt, dangerAt, phaseKey };
  });

  function start(levelId = 0) {
    const level = levels[levelId];
    return {
      level: levelId, turn: 0, rabbits: [...level.homes], facing: ["up", "up"], carried: [0, 0],
      drones: level.dronesAt(0), remaining: [...level.carrots], gate: false, result: null,
      message: "Use Hint if you’re unsure where to go.",
    };
  }

  function startSolo(seat = 0, levelId = 0) {
    return toSolo(start(levelId), seat);
  }

  function toSolo(state, seat) {
    if (state.rabbits.length === 1) return state;
    if (state.rabbits[seat] === null) return startSolo(seat, state.level);
    const escaped = !state.remaining.length && levels[state.level].homes.includes(state.rabbits[seat]);
    return {
      ...state, rabbits: [state.rabbits[seat]], facing: [state.facing[seat]], soloSeat: seat,
      carried: [state.carried.reduce((sum, count) => sum + count, 0)], gateTicks: state.gate ? gateDuration : 0,
      result: escaped ? "won" : null,
      message: escaped ? "You made it back with the harvest." : "Use Hint if you’re unsure where to go.",
    };
  }

  function resolve(state, plan) {
    if (state.result || plan.length !== state.rabbits.length || !plan.every((move, i) => state.rabbits[i] === null || actions.includes(move))) return state;
    const level = levels[state.level];
    const solo = state.rabbits.length === 1;
    const projected = state.rabbits.map((pos, i) => level.step(pos, plan[i], true));
    const onPlate = projected.includes(level.plate);
    const gateTicks = onPlate ? gateDuration : Math.max(0, (state.gateTicks ?? 0) - 1);
    const inDoorway = state.rabbits[0] === level.door && projected[0] === level.door;
    const gate = solo ? gateTicks > 0 || inDoorway : onPlate;
    const rabbits = state.rabbits.map((pos, i) => level.step(pos, plan[i], gate));
    const turn = state.turn + 1;
    const danger = level.dangerAt(turn, gate);
    const carried = [...state.carried];
    const remaining = [];
    const caught = rabbits.flatMap((pos, seat) => pos !== null && danger.includes(pos) ? [seat] : []);
    const dropped = [];
    for (const seat of caught) {
      for (let count = 0; count < carried[seat]; count++) dropped.push(rabbits[seat]);
      rabbits[seat] = null;
      carried[seat] = 0;
    }
    for (const carrot of state.remaining) {
      const seat = rabbits.indexOf(carrot);
      if (seat === -1) remaining.push(carrot);
      else carried[seat]++;
    }
    remaining.push(...dropped);
    const survivors = rabbits.filter((pos) => pos !== null);
    const won = !remaining.length && survivors.length > 0 && survivors.every((pos) => level.homes.includes(pos));
    let message = remaining.length ? "Stay off the orange tiles." : "Take the carrots back to blue.";
    if (plan.some((move, i) => rabbits[i] !== null && move !== "wait" && rabbits[i] === state.rabbits[i])) message = "That way is blocked.";
    if (gate !== state.gate) message = gate ? (solo ? "Shortcut open. Cross before the timer runs out." : "The shortcut is open. Your partner can cross.") : "The shortcut closed.";
    if (remaining.length < state.remaining.length) message = remaining.length ? "Carrot secured." : "Harvest secured. Head back to blue.";
    if (caught.length) {
      const caughtName = (state.soloSeat ?? caught[0]) === 0 ? "Cyan" : "Amber";
      message = !survivors.length
        ? (solo ? "A fox drone caught you." : "The drones caught your team.")
        : dropped.length ? `${caughtName} was caught and dropped ${dropped.length} ${dropped.length === 1 ? "carrot" : "carrots"}. You can pick them up.`
          : `${caughtName} was caught. The other rabbit can still finish.`;
    }
    if (won) message = solo || survivors.length === 1 ? "You made it back with the harvest." : "Both rabbits made it back with the harvest.";

    return {
      level: state.level, turn, rabbits, drones: level.dronesAt(turn), remaining, carried, gate, message,
      facing: plan.map((move, i) => move === "wait" || !move ? state.facing[i] : move),
      result: !survivors.length ? "caught" : won ? "won" : null,
      ...(solo ? { soloSeat: state.soloSeat, gateTicks } : {}),
    };
  }

  const preview = (state) => levels[state.level].dangerAt(state.turn + 1, state.gate);

  function cleanName(value) {
    if (typeof value !== "string") return "";
    const clean = value.replace(/[\s\x00-\x1f\x7f-\x9f]+/g, " ").trim();
    return Array.from(clean).slice(0, 20).join("").trim();
  }

  function hint(state) {
    if (state.rabbits.length !== 1 || state.result) return null;
    const level = levels[state.level];
    const queue = [{ state, first: null }];
    const keyFor = (entry) => [level.phaseKey(entry.turn), entry.rabbits[0], entry.remaining.join("/"), entry.gateTicks].join(":");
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

  return { levels, directions, actions, start, startSolo, toSolo, preview, resolve, hint, cleanName };
})();

if (typeof module === "object") module.exports = NeonRules;
