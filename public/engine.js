"use strict";

const Burrow = (() => {
  const moves = { up: [0, -1], left: [-1, 0], down: [0, 1], right: [1, 0] };
  const levels = [
    {
      name: "Bramble Garden", art: "burrow", palette: "garden",
      blurb: "Learn the fox’s patrol and use the grass to slip past.",
      map: [
        "############",
        "#gg.ggg.gC.#",
        "#g##g#gg.#g#",
        "#..gg#..g.g#",
        "#g#g...#ggg#",
        "#cgg##.gc.g#",
        "#B.ggg...g.#",
        "############",
      ],
      patrols: [[[10, 1], [8, 3], [10, 5], [6, 6]]],
      charges: 2,
    },
    {
      name: "Moonwater Crossing", art: "moonwater", palette: "river",
      blurb: "Gravel carries sound. Use the tunnels to cross the stream quietly.",
      map: [
        "##############",
        "#g.cg~gg...gg#",
        "#g#g.~g#g#gg.#",
        "#g+g:~g..g#gc#",
        "#.g::::#g.gg.#",
        "#g##g~ggg#gg.#",
        "#gg.g~g###gog#",
        "#B.g.ogcgg.gg#",
        "##############",
      ],
      patrols: [[[10, 1], [12, 4], [10, 7], [6, 4], [4, 3]]],
      charges: 2,
    },
    {
      name: "Foxglove Orchard", art: "foxglove", palette: "orchard",
      blurb: "Two foxes patrol the orchard. Wait for a gap or send both after a decoy.",
      map: [
        "###############",
        "#cg.gg#gcg.ggg#",
        "#gg#g.#g#:#g#.#",
        "#g+g:ggg#gg.c.#",
        "##g#:##g#.ggog#",
        "#ggg:g.g#gg####",
        "#g##g:ggg:g.gg#",
        "#ggog#gg#gggcg#",
        "#B.gggg.ggggg.#",
        "###############",
      ],
      patrols: [
        [[10, 1], [12, 3], [10, 5], [12, 7], [9, 8]],
        [[2, 1], [4, 3], [4, 6], [6, 8], [6, 3]],
      ],
      charges: 2,
    },
  ];

  function prepare(level) {
    const width = level.map[0].length;
    const source = level.map.join("");
    const cells = source.replaceAll("C", "g");
    const cellAt = ([x, y]) => y * width + x;
    const all = (kind) => [...cells].flatMap((cell, pos) => cell === kind ? [pos] : []);
    const home = cells.indexOf("B");
    const tunnels = all("o");
    const paths = new Map();

    function step(pos, direction) {
      const [dx, dy] = moves[direction];
      const x = pos % width + dx;
      const y = Math.floor(pos / width) + dy;
      if (x < 0 || x >= width || y < 0 || y >= level.map.length) return -1;
      const next = y * width + x;
      return "#~".includes(cells[next]) ? -1 : next;
    }

    function path(from, target) {
      if (!paths.has(from)) {
        const routes = new Map([[from, { next: from, distance: 0 }]]);
        const queue = [from];
        for (const pos of queue) {
          const route = routes.get(pos);
          for (const direction of Object.keys(moves)) {
            const next = step(pos, direction);
            if (next === -1 || next === home || routes.has(next)) continue;
            routes.set(next, { next: pos === from ? next : route.next, distance: route.distance + 1 });
            queue.push(next);
          }
        }
        paths.set(from, routes);
      }
      return paths.get(from).get(target) ?? { next: from, distance: Infinity };
    }

    return {
      ...level, width, height: level.map.length, cells, home, tunnels, step, path,
      carrots: [...source].flatMap((cell, pos) => "cC".includes(cell) ? [pos] : []), refills: all("+"), patrols: level.patrols.map((route) => route.map(cellAt)),
    };
  }

  const campaign = levels.map(prepare);

  function create(level) {
    return {
      rabbit: level.home, direction: "up", turn: 0, charges: level.charges,
      carrots: level.carrots, refills: level.refills, noise: null, result: null,
      message: "The burrow is safe. Watch where the fox is looking.",
      foxes: level.patrols.map((route) => ({ pos: route[0], waypoint: 1, facing: "left", target: null })),
    };
  }

  function canSee(level, fox, rabbit) {
    if (rabbit === level.home || level.cells[rabbit] === "g") return false;
    let pos = fox.pos;
    for (let distance = 0; distance < 3; distance++) {
      pos = level.step(pos, fox.facing);
      if (pos === -1) return false;
      if (pos === rabbit) return true;
    }
    return false;
  }

  function facingOf(from, to, width, fallback) {
    const offset = to - from;
    if (offset === -width) return "up";
    if (offset === width) return "down";
    if (offset === -1) return "left";
    if (offset === 1) return "right";
    return fallback;
  }

  function advance(level, previous, action) {
    if (previous.result) return previous;
    const state = { ...previous, noise: null };
    if (action === "wait") {
      state.message = "You hold still and let the patrol pass.";
    } else if (action === "thump") {
      if (!state.charges) return previous;
      let target = state.rabbit;
      for (let distance = 0; distance < 3; distance++) {
        const next = level.step(target, state.direction);
        if (next === -1 || next === level.home) break;
        target = next;
      }
      if (target === state.rabbit) return { ...previous, message: "Face a clear tile to throw your thump." };
      state.charges--;
      state.noise = { pos: target, radius: 8, decoy: true };
      state.message = "Thump! Nearby foxes investigate the decoy.";
    } else {
      if (!Object.hasOwn(moves, action)) return previous;
      state.direction = action;
      const destination = level.step(state.rabbit, action);
      if (destination === -1) {
        return { ...previous, direction: action, message: "The way is blocked. Turning in place costs no turn." };
      }
      state.rabbit = destination;
      const kind = level.cells[destination];
      if (kind === "o") {
        state.rabbit = level.tunnels.find((pos) => pos !== destination);
        state.message = "You slip through the tunnel without making a sound.";
      } else if (kind === "g") {
        state.message = "The tall grass hides you.";
      } else if (kind === "B") {
        state.message = "Safe in the burrow. There are still carrots out there.";
      } else {
        const gravel = kind === ":";
        state.noise = { pos: destination, radius: gravel ? 6 : 3, decoy: false };
        state.message = gravel ? "Crunch! Gravel carries sound farther." : "Your hop makes a little noise.";
      }
      if (state.carrots.includes(state.rabbit)) {
        state.carrots = state.carrots.filter((pos) => pos !== state.rabbit);
        state.message = state.carrots.length ? "Carrot picked. Keep an eye on the patrol." : "Harvest complete. Head back to the burrow!";
      }
      if (state.refills.includes(state.rabbit) && state.charges < 3) {
        state.refills = state.refills.filter((pos) => pos !== state.rabbit);
        state.charges++;
        state.message = "You found another decoy thump.";
      }
    }

    state.turn++;
    if (state.foxes.some((fox) => fox.pos === state.rabbit)) state.result = "caught";
    if (!state.result && !state.carrots.length && state.rabbit === level.home) state.result = "won";
    if (!state.result) {
      const occupied = new Set(state.foxes.map((fox) => fox.pos));
      state.foxes = state.foxes.map((fox, index) => {
        const route = level.patrols[index];
        const seesRabbit = canSee(level, fox, state.rabbit);
        const hearsNoise = state.noise && level.path(fox.pos, state.noise.pos).distance <= state.noise.radius;
        let target = fox.target;
        if (seesRabbit) target = state.rabbit;
        else if (hearsNoise) target = state.noise.pos;

        const next = level.path(fox.pos, target ?? route[fox.waypoint]).next;
        occupied.delete(fox.pos);
        const pos = occupied.has(next) ? fox.pos : next;
        occupied.add(pos);
        let waypoint = fox.waypoint;
        if (target !== null && target === pos) target = null;
        else if (target === null && pos === route[waypoint]) waypoint = (waypoint + 1) % route.length;
        return { pos, target, waypoint, facing: facingOf(fox.pos, pos, level.width, fox.facing) };
      });
      if (state.foxes.some((fox) => fox.pos === state.rabbit)) state.result = "caught";
    }
    if (state.result === "won") state.message = "You brought the harvest home.";
    if (state.result === "caught") state.message = "The fox caught you.";
    return state;
  }

  return { campaign, moves, create, advance };
})();
