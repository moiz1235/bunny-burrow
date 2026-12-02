"use strict";

const BurrowArt = (() => {
  const sprites = {
    rabbit: [
      "....ww.....ww....", "....wpw...wpw....", "....wpw...wpw....",
      "....wpw...wpw....", ".....ww...ww.....", ".....wwwwwww.....",
      "....wwwwwwwww....", "...wwwwwwwwwww...", "...wwkwwwwwkww...",
      "...wwwwpwppww....", "..wwwwwwwwww.....", ".swwwwwwwwwww....",
      ".swwwwwwwwwww....", "..sssswwwwww.....", ".....sss.ss......",
    ],
    fox: [
      "....dd......dd...", "....ood....doo...", "....ooooddoooo...",
      "....oopoooopo....", "....ooooooooo....", "....okoookooo....",
      ".....oowwooo.....", "......wwwwo......", "......wkwooo.....",
      "..wo..woooooo....", ".wwoooooooooo....", ".wooooooooooo....",
      "..oo.ddoo.dd.....", "....kk.kk.kk.....",
    ],
    carrot: [
      "........g..g.....", ".......gG.g......", "........gGg......",
      ".........gg......", ".......ooO.......", "......ooOOo......",
      ".....oOOOoo......", ".....OOOoo.......", "....oOOoo........",
      "....OOoo.........", "...OOoo..........", "...Ooo...........",
      "..Ooo............", "..oo.............", "..o..............",
    ],
    burrow: [
      "......ggg........", "....gggggggg.....", "...eEEEEEeeggg...",
      "..eEEEEEEEeeg....", ".eEEEEEEEEEEe....", ".eEEEkkkEEEEe....",
      "eEEEkkkkkEEEEe...", "eEEkkkkkkkEEEe...", "eEkkkkkkkkkEEe...",
      "eeEkkkkkkkEeee...", ".eeeeeeeeeeee....", "...eeeeeeeee.....",
    ],
  };
  const palette = {
    w: "#fff0dc", p: "#d58a91", s: "#b7a9b3", k: "#201a26",
    o: "#dc7545", O: "#ffc065", d: "#9d4d41", g: "#6b9259",
    G: "#a1bc65", e: "#534039", E: "#89674d",
  };

  function drawSprite(context, name, left, top, flip = false) {
    const rows = sprites[name];
    const width = Math.max(...rows.map((row) => row.length));
    rows.forEach((row, y) => {
      [...row].forEach((pixel, x) => {
        if (pixel === ".") return;
        context.fillStyle = palette[pixel];
        context.fillRect(left + (flip ? width - x - 1 : x), top + y, 1, 1);
      });
    });
  }

  const tile = 36;
  const themes = {
    garden: { grass: ["#405d46", "#506e50", "#36553e"], dirt: ["#715240", "#806049", "#4d3a3c"], hedge: ["#253641", "#314b4a", "#486650"], light: "#e9c985", shade: "#241e39" },
    river: { grass: ["#365657", "#467573", "#2c4b54"], dirt: ["#625360", "#807078", "#37384f"], hedge: ["#202f43", "#2c4553", "#42636c"], light: "#a5e8db", shade: "#182141" },
    orchard: { grass: ["#4a4d51", "#5d6960", "#394b4a"], dirt: ["#76515b", "#8e6866", "#4a3a52"], hedge: ["#242a42", "#41374d", "#5e4c5f"], light: "#f7afcb", shade: "#2e1c42" },
  };

  function random(seed) {
    const n = Math.sin(seed * 127.1 + 31.2) * 43758.5453;
    return n - Math.floor(n);
  }

  function point(level, pos) {
    return [pos % level.width * tile, Math.floor(pos / level.width) * tile];
  }

  function tunnel(ctx, x, y, theme) {
    ctx.fillStyle = "#1d202e";
    ctx.fillRect(x + 8, y + 13, 20, 15);
    ctx.fillStyle = theme.dirt[1];
    ctx.fillRect(x + 11, y + 10, 14, 4);
    ctx.fillRect(x + 7, y + 14, 5, 14);
    ctx.fillRect(x + 24, y + 14, 5, 14);
    ctx.fillStyle = theme.light;
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(x + 15 + i, y + 17 + i, 2, 2);
      ctx.fillRect(x + 19 - i, y + 17 + i, 2, 2);
    }
  }

  function landscape(level) {
    const canvas = document.createElement("canvas");
    canvas.width = level.width * tile;
    canvas.height = level.height * tile;
    const ctx = canvas.getContext("2d");
    const theme = themes[level.palette];

    [...level.cells].forEach((kind, pos) => {
      const [x, y] = point(level, pos);
      const wild = ["g", "B", "o"].includes(kind);
      const colors = wild ? theme.grass : theme.dirt;
      const tone = Math.floor(random(pos) * 3);
      ctx.fillStyle = kind === "#" ? theme.hedge[0] : kind === "~" ? "#234656" : colors[0];
      ctx.fillRect(x, y, tile, tile);
      if (kind === "~") return;
      ctx.fillStyle = "#14162239";
      ctx.fillRect(x, y, 1, tile);
      ctx.fillRect(x, y + tile - 2, tile, 2);
      ctx.fillStyle = "#f7d8a020";
      ctx.fillRect(x + 1, y, tile - 2, 1);

      for (let j = 0; j < 22; j++) {
        const seed = pos * 31 + j * 4;
        const px = x + 3 + Math.floor(random(seed) * 29);
        const py = y + 4 + Math.floor(random(seed + 1) * 27);
        ctx.fillStyle = colors[1 + (j % 3 === 0 ? 1 : 0)];
        if (kind === "#") {
          const sizes = [9, 6, 4];
          const size = sizes[j % 3];
          ctx.fillStyle = theme.hedge[(j + tone) % 3];
          ctx.fillRect(px - 2, py, size, 4);
          ctx.fillRect(px, py - 2, size - 3, 8);
          if (j % 8 === 0) {
            ctx.fillStyle = theme.light + "85";
            ctx.fillRect(px + 2, py, 1, 1);
          }
        } else if (wild) {
          ctx.fillRect(px, py - 2, 1, 5);
          ctx.fillRect(px - 2, py, 2, 1);
          if (j % 7 === 0) {
            ctx.fillStyle = theme.light + "99";
            ctx.fillRect(px, py - 3, 2, 1);
          }
        } else {
          ctx.fillRect(px, py, 1 + j % 3, kind === ":" ? 2 : 1);
          if (kind === ":") {
            ctx.fillStyle = "#c7a78388";
            ctx.fillRect(px + 1, py - 1, 2, 1);
          }
        }
      }
      if (kind === "g" && random(pos + 1000) < .42) {
        const px = x + 7 + Math.floor(random(pos + 1300) * 22);
        const py = y + 8 + Math.floor(random(pos + 1700) * 21);
        ctx.fillStyle = theme.light + "a5";
        ctx.fillRect(px - 2, py, 5, 1);
        ctx.fillRect(px, py - 2, 1, 5);
        ctx.fillStyle = theme.hedge[1];
        ctx.fillRect(px, py, 1, 1);
      }
      if (kind === "B") {
        ctx.save();
        ctx.translate(x + 3, y + 7);
        ctx.scale(1.75, 1.75);
        drawSprite(ctx, "burrow", 0, 0);
        ctx.restore();
      }
      if (kind === "o") tunnel(ctx, x, y, theme);
    });
    return canvas;
  }

  function glow(ctx, x, y, radius, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color.slice(0, 7) + "00");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function actor(ctx, name, x, y, direction, lift, theme) {
    const [dx, dy] = Burrow.moves[direction];
    ctx.fillStyle = "#15182792";
    ctx.fillRect(Math.round(x + 7), Math.round(y + 27), 22, 5);
    ctx.fillStyle = name === "fox" ? "#f2a576" : theme.light;
    ctx.fillRect(Math.round(x + 17 + dx * 14), Math.round(y + 17 + dy * 14), 3, 3);
    ctx.save();
    ctx.translate(Math.round(x + 4), Math.round(y + 5 - lift));
    ctx.scale(1.6, 1.6);
    drawSprite(ctx, name, 0, 0, direction === "left" && name === "rabbit" || direction === "right" && name === "fox");
    ctx.restore();
  }

  function scene(board) {
    const ctx = board.getContext("2d");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let level, current, previous, background, transition, contents;
    let active = true;

    function update(nextLevel, next, now) {
      if (level !== nextLevel || !current || next.turn < current.turn) {
        level = nextLevel;
        background = landscape(level);
        board.width = background.width;
        board.height = background.height;
        previous = next;
      } else {
        previous = current;
      }
      current = next;
      transition = now;
      contents = { water: [], trail: [], fireflies: [] };
      [...level.cells].forEach((kind, pos) => {
        if (kind === "~") contents.water.push(pos);
        if ((kind === "g" || kind === "#") && random(pos) < .23) contents.fireflies.push(pos);
      });
      current.foxes.forEach((fox) => {
        let pos = fox.pos;
        for (let step = 1; step <= 3; step++) {
          pos = level.step(pos, fox.facing);
          if (pos === -1) break;
          if (level.cells[pos] !== "g") contents.trail.push({ pos, step, alerted: fox.target !== null });
        }
      });
    }

    function atPosition(from, to, progress) {
      const [x, y] = point(level, from);
      const [nx, ny] = point(level, to);
      if (Math.abs(nx - x) + Math.abs(ny - y) > tile) return [nx, ny];
      return [x + (nx - x) * progress, y + (ny - y) * progress];
    }

    function paint(now) {
      if (!current) return;
      const animated = !reducedMotion.matches;
      const time = animated ? now / 1000 : 0;
      const progress = animated ? Math.min(1, (now - transition) / 145) : 1;
      const theme = themes[level.palette];
      ctx.drawImage(background, 0, 0);

      for (const pos of contents.water) {
        const [x, y] = point(level, pos);
        for (let i = 0; i < 7; i++) {
          const shift = (random(pos + i) * 31 + time * (3 + i % 2)) % 31;
          ctx.fillStyle = i % 2 ? "#4b8491" : "#345d72";
          ctx.fillRect(x + Math.floor(shift), y + 3 + i * 5, 5, 1);
        }
      }

      const light = ctx.createRadialGradient(board.width * .68, 14, 12, board.width * .55, board.height * .36, board.width * .64);
      light.addColorStop(0, theme.light + "16");
      light.addColorStop(.52, theme.shade + "00");
      light.addColorStop(1, theme.shade + "7f");
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, board.width, board.height);

      for (const { pos, step, alerted } of contents.trail) {
        const [x, y] = point(level, pos);
        ctx.globalAlpha = .39 - step * .07;
        ctx.fillStyle = alerted ? "#ff8a6c" : "#ffdb8e";
        ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        ctx.globalAlpha = 1;
      }

      for (const pos of current.carrots) {
        const [x, y] = point(level, pos);
        const bounce = Math.round(Math.sin(time * 3 + pos) * 2);
        glow(ctx, x + 18, y + 18, 16, "#ffd9824a");
        ctx.save();
        ctx.translate(x + 7, y + 7 + bounce);
        ctx.scale(1.35, 1.35);
        drawSprite(ctx, "carrot", 0, 0);
        ctx.restore();
      }
      for (const pos of current.refills) {
        const [x, y] = point(level, pos);
        glow(ctx, x + 18, y + 18, 14, "#aaf7d36b");
        ctx.fillStyle = "#bcf3d0";
        ctx.fillRect(x + 16, y + 11, 4, 14);
        ctx.fillRect(x + 11, y + 16, 14, 4);
      }
      for (const pos of contents.fireflies) {
        const [x, y] = point(level, pos);
        const alpha = Math.max(0, Math.sin(time * 1.25 + pos));
        if (alpha < .25) continue;
        ctx.globalAlpha = alpha * .68;
        glow(ctx, x + 18 + Math.sin(time + pos) * 7, y + 15, 6, theme.light + "a0");
        ctx.globalAlpha = 1;
      }

      if (current.noise) {
        const [x, y] = point(level, current.noise.pos);
        const pulse = animated ? ((now - transition) % 1100) / 1100 : .25;
        ctx.strokeStyle = current.noise.decoy ? "#bce8e5" : "#ffd596";
        ctx.strokeRect(x + 4.5, y + 4.5, tile - 9, tile - 9);
        ctx.globalAlpha = .55 * (1 - pulse);
        ctx.beginPath();
        ctx.arc(x + 18, y + 18, 8 + pulse * (current.noise.radius * 6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      const elapsed = (now - transition) / 420;
      if (animated && elapsed < 1 && previous.carrots.length > current.carrots.length) {
        const [x, y] = point(level, current.rabbit);
        ctx.fillStyle = "#ffdc8f";
        ctx.globalAlpha = 1 - elapsed;
        for (let point = 0; point < 9; point++) {
          const angle = point * Math.PI * 2 / 9;
          const radius = 5 + elapsed * (14 + point % 3 * 4);
          ctx.fillRect(Math.round(x + 18 + Math.cos(angle) * radius), Math.round(y + 18 + Math.sin(angle) * radius), 2, 2);
        }
        ctx.globalAlpha = 1;
      }

      const [x, y] = atPosition(previous.rabbit, current.rabbit, progress);
      actor(ctx, "rabbit", x, y, current.direction,
        previous.rabbit === current.rabbit ? 0 : Math.sin(progress * Math.PI) * 5, theme);
      current.foxes.forEach((fox, i) => {
        const [fx, fy] = atPosition(previous.foxes[i].pos, fox.pos, progress);
        actor(ctx, "fox", fx, fy, fox.facing, 0, theme);
        if (fox.target !== null) {
          ctx.fillStyle = "#ffd28d";
          ctx.fillRect(Math.round(fx + 28), Math.round(fy + 5), 2, 5);
          ctx.fillRect(Math.round(fx + 28), Math.round(fy + 12), 2, 2);
        }
      });
    }

    function frame(now) {
      if (active) paint(now);
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
    return { update, setActive(value) { active = value; } };
  }

  return { drawSprite, scene };
})();
