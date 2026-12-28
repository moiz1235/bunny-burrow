"use strict";

(() => {
  const { campaign, moves, create, advance } = Burrow;
  const el = (id) => document.getElementById(id);
  const board = el("board");
  const scene = BurrowArt.scene(board);
  const diorama = el("diorama");
  const viewButton = el("view-mode");
  let threeD = null;
  let use3D = false;
  const buttons = [...document.querySelectorAll("[data-action]")];
  const keyActions = {
    ArrowUp: "up", ArrowLeft: "left", ArrowDown: "down", ArrowRight: "right",
    w: "up", a: "left", s: "down", d: "right", q: "wait", " ": "thump",
  };
  const storageKey = "bunny-burrow-campaign";
  let best = [];
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored)) best = stored.slice(0, campaign.length);
  } catch {
    // Browser storage is optional when running from a local file.
  }
  let chapter = 0;
  let level, state, icons;

  function selectView(useDiorama, focus = false) {
    use3D = Boolean(threeD && useDiorama);
    document.body.classList.toggle("diorama-mode", use3D);
    diorama.hidden = !use3D;
    board.hidden = use3D;
    viewButton.setAttribute("aria-pressed", String(use3D));
    viewButton.title = use3D ? "Switch to pixel art" : "Switch to 3D";
    threeD?.setActive(use3D);
    scene.setActive(!use3D);
    if (state) render();
    if (focus) (use3D ? diorama : board).focus({ preventScroll: true });
  }

  try {
    threeD = BurrowDiorama.scene(diorama, (available) => {
      viewButton.disabled = !available;
      if (!available) selectView(false);
    });
    viewButton.hidden = false;
    selectView(true);
  } catch {
    // The pixel-art board uses the same rules on devices without WebGL 2.
  }

  viewButton.addEventListener("click", () => selectView(!use3D, true));

  function drawIcon(canvas, name) {
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, 20, 20);
    BurrowArt.drawSprite(context, name, 2, 2);
  }

  for (const canvas of document.querySelectorAll("[data-icon]")) drawIcon(canvas, canvas.dataset.icon);

  const stageButtons = campaign.map(({ name }, index) => {
    const button = document.createElement("button");
    button.type = "button";
    const number = document.createElement("span");
    number.className = "chapter-number";
    number.textContent = String(index + 1).padStart(2, "0");
    const title = document.createElement("span");
    title.textContent = name;
    const marker = document.createElement("span");
    marker.className = "chapter-marker";
    marker.setAttribute("aria-hidden", "true");
    button.append(number, title, marker);
    button.addEventListener("click", () => start(index, true));
    el("chapter-list").append(button);
    return { button, marker };
  });

  function updateStages() {
    stageButtons.forEach(({ button, marker }, index) => {
      const locked = index > 0 && !best[index - 1];
      button.disabled = locked;
      if (index === chapter) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
      marker.textContent = best[index] ? "✓" : locked ? "Locked" : "";
      button.title = best[index] ? `Best: ${best[index]} turns` : locked ? "Finish the previous level to unlock" : "";
    });
  }

  function start(index, focus = false) {
    chapter = index;
    level = campaign[index];
    state = create(level);
    el("board-name").textContent = level.name;
    el("scene-art").dataset.theme = level.art;
    el("scene-caption").textContent = level.blurb;
    el("gravel-legend").hidden = !level.cells.includes(":");
    el("tunnel-legend").hidden = !level.tunnels.length;
    el("outcome").hidden = true;
    icons = level.carrots.map(() => {
      const icon = document.createElement("canvas");
      icon.width = icon.height = 20;
      drawIcon(icon, "carrot");
      return icon;
    });
    el("carrots").replaceChildren(...icons);
    updateStages();
    render();
    if (focus) (use3D ? diorama : board).focus({ preventScroll: true });
  }

  function act(action) {
    const next = advance(level, state, action);
    if (next === state) return;
    state = next;
    if (state.result === "won" && (!best[chapter] || state.turn < best[chapter])) {
      best[chapter] = state.turn;
      try { localStorage.setItem(storageKey, JSON.stringify(best)); } catch {
        // Progress still works for this session.
      }
      updateStages();
    }
    render();
    if (state.result) el("continue").focus({ preventScroll: true });
  }

  function render() {
    const now = performance.now();
    if (use3D) threeD.update(level, state, now);
    else scene.update(level, state, now);
    const collected = icons.length - state.carrots.length;
    icons.forEach((icon, i) => icon.classList.toggle("collected", i < collected));
    el("turn").textContent = String(state.turn).padStart(2, "0");
    el("total").textContent = `${collected} / ${icons.length}`;
    el("charges").textContent = state.charges;
    buttons.forEach((button) => {
      button.disabled = Boolean(state.result) || button.dataset.action === "thump" && !state.charges;
    });
    el("status").textContent = state.message;
    const tracking = state.foxes.filter((fox) => fox.target !== null).length;
    el("alert").textContent = state.result ? "Run ended" : tracking ? `${tracking} tracking` : "Patrolling";
    el("alert").classList.toggle("tracking", tracking > 0 && !state.result);
    const describe = (pos) => `column ${pos % level.width + 1}, row ${Math.floor(pos / level.width) + 1}`;
    const patrol = state.foxes.map((fox, index) => `Fox ${index + 1} at ${describe(fox.pos)} facing ${fox.facing}.`);
    const label = `${level.name}. Rabbit at ${describe(state.rabbit)}. ${patrol.join(" ")}`;
    (use3D ? diorama : board).setAttribute("aria-label", label);

    if (!state.result) return;
    const won = state.result === "won";
    const complete = won && chapter === campaign.length - 1;
    drawIcon(el("result-icon"), won ? "carrot" : "fox");
    el("result-title").textContent = complete ? "Orchard cleared!" : won ? "Home safe!" : "Fox got you!";
    el("result-copy").textContent = won ? `Harvest delivered in ${state.turn} turns. Best: ${best[chapter]}.` : "Watch the direction markers and use grass to stay hidden.";
    el("continue").textContent = complete ? "Back to the garden" : won ? "Next level →" : "Try again";
    el("replay").hidden = !won;
    el("outcome").hidden = false;
  }

  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || state.result || el("guide").open) return;
    const action = keyActions[event.key] ?? keyActions[event.key.toLowerCase()];
    if (!action || action === "thump" && event.target.tagName === "BUTTON") return;
    event.preventDefault();
    act(action);
  });
  for (const button of buttons) {
    button.addEventListener("click", () => act(button.dataset.action));
  }
  function hopTo(pos) {
    if (pos < 0) return;
    const action = Object.keys(moves).find((key) => level.step(state.rabbit, key) === pos);
    if (action) act(action);
  }
  enableBoardSwipes(board, act);
  enableBoardSwipes(diorama, act);
  board.addEventListener("click", (event) => {
    const bounds = board.getBoundingClientRect();
    const x = Math.floor((event.clientX - bounds.left) / bounds.width * level.width);
    const y = Math.floor((event.clientY - bounds.top) / bounds.height * level.height);
    if (x >= 0 && x < level.width && y >= 0 && y < level.height) hopTo(y * level.width + x);
  });
  diorama.addEventListener("click", (event) => hopTo(threeD.cellAt(event)));
  el("help").addEventListener("click", () => el("guide").showModal());
  el("reset").addEventListener("click", () => start(chapter, true));
  el("replay").addEventListener("click", () => start(chapter, true));
  el("continue").addEventListener("click", () => {
    const index = state.result === "won" ? (chapter + 1) % campaign.length : chapter;
    start(index, true);
  });

  const lastUnlocked = campaign.findLastIndex((_, i) => i === 0 || best[i - 1]);
  start(lastUnlocked);
})();
