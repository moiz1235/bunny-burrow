"use strict";

(() => {
  const rules = NeonRules;
  const el = (id) => document.getElementById(id);
  const lobby = el("lobby");
  const seats = [el("seat-a"), el("seat-b")];
  const plans = [el("plan-a"), el("plan-b")];
  const controls = [...document.querySelectorAll("[data-move]")];
  const playKeys = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    w: "up", s: "down", a: "left", d: "right", " ": "wait",
  };
  const moves = { up: "↑ Up", right: "→ Right", down: "↓ Down", left: "← Left", wait: "Wait" };
  const sessionKey = "neon-room-v3";
  let state = rules.startSolo();
  let draft = [null, null];
  let selected = 0;
  let mode = "solo";
  let room = null;
  let socket = null;
  let peer = [false, false];
  let locked = [false, false];
  let sending = false;
  let round = 0;
  let notice = "";
  let hint = null;
  let connection = "";
  const threeCanvas = el("neon-board");
  const flatCanvas = el("flat-board");
  const viewButton = el("view-mode");
  const flatView = NeonView.fallback(flatCanvas);
  let canvas = flatCanvas;
  let view;
  let threeView;

  function selectView(use3D, focus = false) {
    const show3D = Boolean(use3D && threeView);
    threeCanvas.hidden = !show3D;
    flatCanvas.hidden = show3D;
    canvas = show3D ? threeCanvas : flatCanvas;
    view = show3D ? threeView : flatView;
    threeView?.setActive(show3D);
    viewButton.textContent = show3D ? "3D" : "2D";
    viewButton.setAttribute("aria-pressed", String(show3D));
    viewButton.title = threeView ? (show3D ? "Switch to 2D" : "Switch to 3D") : "3D is unavailable on this device";
    viewButton.disabled = !threeView;
    render();
    if (focus) focusBoard();
  }

  function focusBoard() {
    canvas.focus({ preventScroll: true });
  }
  function saveSession(value) {
    try {
      if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
      else sessionStorage.removeItem(sessionKey);
    } catch {
      // Reconnect still works while this tab stays open.
    }
  }
  function loadSession() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(sessionKey));
      return saved?.code && saved?.token ? saved : null;
    } catch {
      return null;
    }
  }

  const online = () => mode === "coop" && socket?.readyState === WebSocket.OPEN && peer.every(Boolean);
  const canPlan = () => !state.result && (mode === "solo" || online() && !locked[selected] && !sending);
  const send = (data) => socket?.readyState === WebSocket.OPEN && (socket.send(JSON.stringify(data)), true);

  function setState(next) {
    state = next;
    notice = "";
    hint = null;
    if (next.result) requestAnimationFrame(() => {
      if (!el("replay").disabled) el("replay").focus({ preventScroll: true });
    });
  }

  function render() {
    view?.update(state, selected, hint?.tile ?? null);
    const coop = mode === "coop";
    el("mode").textContent = coop ? `Co-op · ${selected === 0 ? "Cyan" : "Amber"}` : "Solo";
    el("mission").textContent = coop ? "Grab three carrots. Avoid orange tiles. Bring both rabbits back to blue." : "Grab three carrots. Avoid orange tiles. Go back to blue.";
    el("gate-help").textContent = coop
      ? "Stand on the purple switch so your partner can cross."
      : "Step on the purple switch, then cross before the gate closes.";
    el("seats").hidden = !coop;
    el("planner-title").textContent = coop ? "Plan a turn" : "Move your rabbit";
    el("turn").textContent = String(state.turn).padStart(2, "0");
    el("harvest").textContent = `${rules.carrots.length - state.remaining.length}/${rules.carrots.length}`;
    el("gate").textContent = state.gate ? (state.gateTicks ? `Gate open · ${state.gateTicks} turns` : "Gate open") : "Gate closed";
    el("gate-led").classList.toggle("open", state.gate);
    el("room-panel").hidden = !coop;
    el("room-code").textContent = room?.code ?? "—";
    el("connection").textContent = connection;
    el("reconnect").hidden = !room || socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING;
    el("copy").disabled = !room;
    el("status").textContent = notice || state.message;
    el("help").textContent = coop
      ? "Choose one move, then select Lock move."
      : "Use arrow keys or tap a nearby square.";
    el("hint").disabled = Boolean(state.result);
    el("hint-text").hidden = !hint;
    el("hint-text").textContent = hint?.text ?? "";

    seats.forEach((button, index) => {
      button.setAttribute("aria-current", String(index === selected));
      plans[index].textContent = locked[index] ? "Locked" :
        draft[index] ? moves[draft[index]] : index !== selected ? "Partner" : "Choose move";
    });
    controls.forEach((button) => {
      button.disabled = !canPlan();
      const direction = button.dataset.move;
      if (direction !== "wait") button.setAttribute("aria-label", `${coop ? "Plan" : "Move"} ${direction}`);
    });
    el("commit").hidden = !coop;
    el("commit").disabled = !coop || !canPlan() || !draft[selected];
    el("restart").disabled = coop && (!state.result || !online());
    el("result").hidden = !state.result;
    el("replay").disabled = coop && !online();
    if (state.result) {
      el("result-title").textContent = state.result === "won" ? "Harvest secured" : "Drone alert";
      el("result-copy").textContent = state.result === "won" ? `${coop ? "Both rabbits escaped" : "You escaped"} in ${state.turn} turns.` : state.message;
    }
    const positions = state.rabbits.map((pos, index) => `${(state.soloSeat ?? index) === 0 ? "Cyan" : "Amber"} at column ${pos % rules.width + 1}, row ${Math.floor(pos / rules.width) + 1}`);
    canvas.setAttribute("aria-label", `Greenhouse board. ${positions.join(". ")}.`);
  }

  function choose(action) {
    if (!canPlan()) return;
    notice = "";
    hint = null;
    if (mode === "solo") setState(rules.resolve(state, [action]));
    else draft[selected] = action;
    render();
  }

  function showHint() {
    if (state.result) return;
    if (mode === "solo") {
      const next = rules.hint(state);
      if (!next) hint = { text: "The drone can catch you from this square. Restart and steer clear of orange tiles." };
      else if (next.move === "wait") hint = { text: "Wait one turn for the drones to move." };
      else hint = { tile: next.tile, text: `Move ${next.move} onto the yellow ring.` };
    } else if (!online()) {
      hint = { text: "Share the room code with a friend, or choose Continue solo." };
    } else if (!state.remaining.length) {
      hint = { text: "Both rabbits need to get back to the blue squares." };
    } else if (!state.gate) {
      hint = { tile: rules.plate, text: "One rabbit can stand on the purple switch to let the other cross." };
    } else {
      hint = { text: "Keep the switch held while your partner crosses. Stay off orange squares." };
    }
    render();
    focusBoard();
  }

  function commit() {
    if (mode !== "coop" || !canPlan()) return;
    if (el("commit").disabled) {
      notice = `Choose a move for ${selected === 0 ? "Cyan" : "Amber"} or press Space to wait.`;
      render();
      return;
    }
    sending = send({ type: "plan", action: draft[selected], turn: state.turn, round });
    if (!sending) connection = "The connection dropped. Reconnect or continue solo.";
    render();
    if (!state.result) focusBoard();
  }

  function reset() {
    if (mode === "solo") {
      setState(rules.startSolo(state.soloSeat));
      draft = [null, null];
      selected = 0;
      render();
      focusBoard();
    } else if (online() && state.result) {
      send({ type: "restart", round });
    }
  }

  function stopSocket(leave) {
    const old = socket;
    if (leave) send({ type: "leave" });
    socket = null;
    old?.close();
  }

  function solo() {
    if (mode === "coop") {
      stopSocket(Boolean(room));
      saveSession(null);
      room = null;
      mode = "solo";
      setState(rules.toSolo(state, selected));
      draft = [null, null];
      selected = 0;
    } else if (socket) {
      stopSocket(false);
    }
    if (lobby.open) lobby.close();
    notice = "Solo mode. Make a move to advance the turn.";
    render();
    if (state.result) el("replay").focus({ preventScroll: true });
    else focusBoard();
  }

  function connect(request) {
    if (!["http:", "https:"].includes(location.protocol)) {
      el("lobby-status").textContent = "Co-op needs a running game server. Solo works from this file.";
      return;
    }
    stopSocket(false);
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    el("lobby-status").textContent = "Connecting…";
    connection = "Connecting…";
    let live;
    try { live = new WebSocket(`${protocol}//${location.host}/neon/socket`); }
    catch {
      el("lobby-status").textContent = "Co-op unavailable. You can play solo.";
      return;
    }
    socket = live;
    render();
    const timeout = setTimeout(() => {
      if (socket === live && live.readyState < WebSocket.CLOSING) live.close();
    }, 6000);
    live.addEventListener("open", () => send(request));
    live.addEventListener("message", ({ data }) => {
      if (socket !== live) return;
      const packet = JSON.parse(data);
      clearTimeout(timeout);
      if (packet.type === "session") {
        const isResume = request.type === "resume";
        if (!isResume) {
          draft = [null, null];
          peer = [false, false];
          locked = [false, false];
        }
        room = { code: packet.code, token: packet.token, seat: packet.seat };
        selected = packet.seat;
        mode = "coop";
        if (state.rabbits.length === 1) setState(rules.start());
        sending = false;
        if (lobby.open) lobby.close();
      } else if (packet.type === "state") {
        if (state.turn !== packet.state.turn || round !== packet.round) draft = [null, null];
        if (JSON.stringify(packet.state) !== JSON.stringify(state)) setState(packet.state);
        round = packet.round;
        peer = packet.connected;
        locked = packet.ready;
        sending = false;
        saveSession({ ...room, snapshot: state });
        connection = peer.every(Boolean) ? "Both rabbits connected." : packet.occupied.every(Boolean)
          ? "Partner disconnected. Wait for them to reconnect or continue solo."
          : "Waiting for your partner. Share the room code.";
      } else if (packet.type === "error") {
        stopSocket(false);
        el("lobby-status").textContent = packet.message;
        connection = packet.message;
        if (request.type === "resume") {
          saveSession(null);
          room = null;
        }
      } else if (packet.type === "ended") {
        stopSocket(false);
        saveSession(null);
        room = null;
        peer = [false, false];
        connection = packet.message;
      }
      render();
    });
    live.addEventListener("close", () => {
      clearTimeout(timeout);
      if (socket !== live) return;
      sending = false;
      peer = [false, false];
      connection = "Connection lost. Reconnect or continue solo from this turn.";
      el("lobby-status").textContent = "Co-op unavailable. Try again or play solo.";
      render();
    });
  }

  el("coop").addEventListener("click", () => {
    if (mode === "coop" && room) {
      el("room-panel").scrollIntoView({ block: "nearest" });
      return;
    }
    el("lobby-status").textContent = "";
    lobby.showModal();
  });
  el("solo").addEventListener("click", solo);
  el("fallback").addEventListener("click", solo);
  el("lobby-solo").addEventListener("click", solo);
  el("create").addEventListener("click", () => connect({ type: "create" }));
  el("join-form").addEventListener("submit", (event) => {
    event.preventDefault();
    connect({ type: "join", code: el("join-code").value.trim().toUpperCase() });
  });
  el("reconnect").addEventListener("click", () => {
    if (room) connect({ type: "resume", code: room.code, token: room.token });
  });
  el("copy").addEventListener("click", async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      el("copy").textContent = "Copied";
      setTimeout(() => { el("copy").textContent = "Copy code"; }, 1400);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(el("room-code"));
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  });
  viewButton.addEventListener("click", () => selectView(view !== threeView, true));
  el("hint").addEventListener("click", showHint);
  controls.forEach((button) => button.addEventListener("click", (event) => {
    choose(button.dataset.move);
    if (event.detail > 0) focusBoard();
  }));
  el("commit").addEventListener("click", commit);
  el("replay").addEventListener("click", reset);
  el("restart").addEventListener("click", reset);

  for (const board of [el("neon-board"), el("flat-board")]) {
    board.addEventListener("click", (event) => {
      const cell = view.cellAt(event);
      const start = state.rabbits[selected];
      if (cell === start) return choose("wait");
      const move = Object.keys(rules.directions).find((direction) => rules.step(start, direction, true) === cell);
      if (move) choose(move);
    });
  }
  document.addEventListener("keydown", (event) => {
    if (lobby.open || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (mode === "coop" && event.key === "Enter" && event.target.tagName !== "BUTTON") {
      event.preventDefault();
      commit();
      return;
    }
    const action = playKeys[event.key] ?? playKeys[event.key.toLowerCase()];
    if (!action || action === "wait" && event.target.tagName === "BUTTON") return;
    event.preventDefault();
    choose(action);
  });

  try {
    threeView = NeonView.three(threeCanvas, () => {
      threeView = null;
      selectView(false, document.activeElement === threeCanvas);
    });
  } catch {
    // Use the 2D board on devices without WebGL 2.
  }
  selectView(true);
  const saved = loadSession();
  if (saved) {
    room = { code: saved.code, token: saved.token, seat: saved.seat };
    mode = "coop";
    selected = saved.seat;
    state = saved.snapshot?.rabbits?.length === 2 && Array.isArray(saved.snapshot.drones) ? saved.snapshot : rules.start();
    connect({ type: "resume", code: saved.code, token: saved.token });
  }
})();
