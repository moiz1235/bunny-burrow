"use strict";

(() => {
  const rules = NeonRules;
  const el = (id) => document.getElementById(id);
  const lobby = el("lobby");
  const profile = el("profile");
  const seats = [el("seat-a"), el("seat-b")];
  const nameLabels = [el("name-a"), el("name-b")];
  const plans = [el("plan-a"), el("plan-b")];
  const controls = [...document.querySelectorAll("[data-move]")];
  const playKeys = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    w: "up", s: "down", a: "left", d: "right", " ": "wait",
  };
  const moves = { up: "↑ Up", right: "→ Right", down: "↓ Down", left: "← Left", wait: "Wait" };
  const sessionKey = "neon-room-v4";
  const nameKey = "neon-player-name";
  const query = new URLSearchParams(location.search);
  const demoView = query.get("demo");
  const isDemo = demoView === "2d" || demoView === "3d";
  const demoLevel = isDemo && query.get("level") === "2" ? 1 : 0;
  let state = rules.startSolo(0, demoLevel);
  let demoTimer = null;
  let draft = [null, null];
  let selected = 0;
  let mode = "solo";
  let room = null;
  let socket = null;
  let peer = [false, false];
  let names = ["", ""];
  let profileName = "";
  try { profileName = rules.cleanName(localStorage.getItem(nameKey)); } catch {}
  let locked = [false, false];
  let sending = false;
  let round = 0;
  let notice = "";
  let hint = null;
  let connection = "";
  const threeCanvas = el("neon-board");
  const flatCanvas = el("flat-board");
  const viewButton = el("view-mode");
  let flatView;
  let viewLevel;
  let prefer3D = demoView !== "2d";
  let canvas = flatCanvas;
  let view;
  let threeView;

  function selectView(use3D, focus = false) {
    prefer3D = use3D;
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
    view.update(state, selected, hint?.tile ?? null);
    if (focus) focusBoard();
  }

  function buildViews(level) {
    threeView?.dispose();
    threeView = null;
    viewLevel = level;
    flatView = NeonView.fallback(flatCanvas, level);
    try {
      threeView = NeonView.three(threeCanvas, level, () => {
        threeView?.dispose();
        threeView = null;
        selectView(false, document.activeElement === threeCanvas);
      });
    } catch {
      // Use the 2D board on devices without WebGL 2.
    }
    selectView(prefer3D);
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

  let direct = null;
  function directMessage(data, seat) {
    if (data.type === "rename") names[seat] = rules.cleanName(data.name);
    if (data.round === round) {
      if (data.type === "plan" && !state.result && data.turn === state.turn &&
          !locked[seat] && state.rabbits[seat] !== null && rules.actions.includes(data.action)) {
        direct.plans[seat] = data.action;
        locked[seat] = true;
        if (state.rabbits.every((pos, i) => pos === null || locked[i])) {
          setState(rules.resolve(state, direct.plans));
          direct.plans = [null, null];
          locked = [false, false];
          draft = [null, null];
        }
      } else if (data.type === "restart" && state.result) {
        round++;
        setState(rules.start(state.level + Number(data.next && canAdvance())));
        direct.plans = [null, null];
        locked = [false, false];
        draft = [null, null];
      }
    }
    render();
  }

  function sendDirect(data) {
    if (direct.channel.readyState !== "open") return false;
    try { direct.channel.send(JSON.stringify(data)); }
    catch { return false; }
    directMessage(data, selected);
    return true;
  }

  if (!["http:", "https:"].includes(location.protocol)) el("server-room").hidden = true;
  setupPairing((pc, channel, seat) => {
    stopSocket(false);
    saveSession(null);
    room = null;
    direct = { pc, channel, plans: [null, null] };
    mode = "coop";
    selected = seat;
    round = 0;
    sending = false;
    names = ["", ""];
    peer = [true, true];
    locked = [false, false];
    draft = [null, null];
    setState(rules.start());
    connection = "Both phones connected. Keep the game open.";
    lobby.close();
    channel.onmessage = ({data}) => {
      if (direct?.channel !== channel || typeof data !== "string" || data.length > 1024) return;
      let packet;
      try { packet = JSON.parse(data); } catch { return; }
      if (packet && typeof packet === "object") directMessage(packet, 1 - seat);
    };
    channel.onclose = () => {
      if (direct?.channel !== channel) return;
      peer = [false, false];
      connection = "Link closed. Continue solo or open Co-op room to pair again.";
      pc.close();
      render();
    };
    pc.onconnectionstatechange = () => {
      if (direct?.pc === pc && pc.connectionState === "failed") channel.close();
    };
    sendDirect({type: "rename", name: profileName});
    render();
  });

  const roomOpen = () => mode === "coop" && (direct ? direct.channel.readyState === "open" : socket?.readyState === WebSocket.OPEN);
  const online = () => roomOpen() && state.rabbits.every((pos, seat) => pos === null || peer[seat]);
  const canPlan = () => demoTimer === null && !state.result && state.rabbits[selected] !== null && (mode === "solo" || online() && !locked[selected] && !sending);
  const canAdvance = () => state.result === "won" && state.level + 1 < rules.levels.length;
  const canRestartRoom = () => roomOpen() && peer.every(Boolean);
  const canContinueAlone = () => state.result === "won" && online() && state.rabbits[selected] !== null && !canRestartRoom();
  const send = (data) => direct ? sendDirect(data) : socket?.readyState === WebSocket.OPEN && (socket.send(JSON.stringify(data)), true);
  const nameFor = (seat) => (mode === "solo" || seat === selected ? profileName : names[seat]) || (seat === 0 ? "Cyan" : "Amber");

  function setState(next) {
    state = next;
    notice = "";
    hint = null;
    if (next.result) requestAnimationFrame(() => {
      if (!el("replay").disabled) el("replay").focus({ preventScroll: true });
    });
  }

  function render() {
    const level = rules.levels[state.level];
    if (viewLevel !== level) buildViews(level);
    view?.update(state, selected, hint?.tile ?? null);
    const coop = mode === "coop";
    el("mode").textContent = coop ? `Co-op · ${nameFor(selected)}` : profileName ? `Solo · ${profileName}` : "Solo";
    el("level-title").textContent = `LEVEL ${state.level + 1} / ${rules.levels.length} · ${level.name}`;
    el("mission").textContent = `Grab ${level.carrots.length} carrots. Avoid orange tiles. Go back to blue.`;
    el("gate-help").textContent = coop
      ? "Stand on the purple switch so your partner can cross."
      : "Step on the purple switch, then cross before the gate closes.";
    el("seats").hidden = !coop;
    el("planner-title").textContent = coop && state.rabbits[selected] === null ? "Spectating" : coop ? "Plan a turn" : "Move your rabbit";
    el("turn").textContent = String(state.turn).padStart(2, "0");
    el("harvest").textContent = `${level.carrots.length - state.remaining.length}/${level.carrots.length}`;
    el("gate").textContent = state.gate ? (state.gateTicks ? `Gate open · ${state.gateTicks} turns` : "Gate open") : "Gate closed";
    el("gate-led").classList.toggle("open", state.gate);
    el("room-panel").hidden = !coop;
    document.querySelector(".room-strip").hidden = Boolean(direct);
    el("room-code").textContent = room?.code ?? "—";
    el("connection").textContent = connection;
    el("reconnect").hidden = !room || socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING;
    el("copy").disabled = !room;
    el("fallback").textContent = coop && state.rabbits[selected] === null ? "Leave room" : "Continue solo";
    el("status").textContent = notice || state.message;
    el("help").textContent = coop
      ? state.rabbits[selected] === null ? "Your partner can finish the run." : "Swipe or choose a move, then select Lock move."
      : "Swipe on the board, tap a nearby square or use the arrows.";
    el("hint").disabled = Boolean(state.result) || demoTimer !== null;
    el("watch-demo").hidden = !isDemo || coop;
    el("watch-demo").textContent = demoTimer === null ? "Watch demo" : "Take over";
    el("hint-text").hidden = !hint;
    el("hint-text").textContent = hint?.text ?? "";

    seats.forEach((button, index) => {
      button.setAttribute("aria-current", String(index === selected));
      nameLabels[index].textContent = nameFor(index);
      const load = state.carried[index] ? ` · ${state.carried[index]} 🥕` : "";
      plans[index].textContent = state.rabbits[index] === null ? "Caught" : (locked[index] ? "Locked" :
        draft[index] ? moves[draft[index]] : index !== selected ? "Partner" : "Choose move") + load;
    });
    controls.forEach((button) => {
      button.disabled = !canPlan();
      const direction = button.dataset.move;
      if (direction !== "wait") button.setAttribute("aria-label", `${coop ? "Plan" : "Move"} ${direction}`);
    });
    el("commit").hidden = !coop;
    el("commit").disabled = !coop || !canPlan() || !draft[selected];
    el("restart").disabled = coop && (!state.result || !canRestartRoom());
    el("result").hidden = !state.result;
    el("replay").disabled = coop && !canRestartRoom() && !canContinueAlone();
    if (state.result) {
      el("result-title").textContent = state.result === "won" ? "Harvest secured" : "Drone alert";
      const survivors = state.rabbits.filter((pos) => pos !== null).length;
      const finish = coop ? survivors === 1 ? "The surviving rabbit escaped" : "Both rabbits escaped" : "You escaped";
      el("result-copy").textContent = state.result === "won" ? `${finish} in ${state.turn} turns.` : state.message;
      el("replay").textContent = canAdvance() ? "Next level" : "Play again";
    }
    const positions = state.rabbits.map((pos, index) => {
      const name = nameFor(state.soloSeat ?? index);
      return pos === null ? `${name} was caught` : `${name} at column ${pos % level.width + 1}, row ${Math.floor(pos / level.width) + 1}`;
    });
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
    } else if (state.rabbits[selected] === null) {
      hint = { text: "Your partner can pick up any carrots you dropped and finish the run." };
    } else if (!online()) {
      hint = { text: "Share the room code with a friend, or choose Continue solo." };
    } else if (!state.remaining.length) {
      hint = { text: "Every surviving rabbit needs to get back to blue." };
    } else if (state.rabbits.includes(null)) {
      hint = { text: "Pick up the remaining carrots, including any your partner dropped. You can finish on your own." };
    } else if (!state.gate) {
      hint = { tile: rules.levels[state.level].plate, text: "One rabbit can stand on the purple switch to let the other cross." };
    } else {
      hint = { text: "Keep the switch held while your partner crosses. Stay off orange squares." };
    }
    render();
    focusBoard();
  }

  function stopDemo() {
    clearTimeout(demoTimer);
    demoTimer = null;
    hint = null;
  }

  function demoStep() {
    const next = rules.hint(state);
    if (!next || state.carried[0] > 0 || state.turn >= 18) {
      stopDemo();
      notice = state.carried[0] > 0 ? "First carrot collected. Your turn!" : "Your turn!";
      render();
      return;
    }
    hint = next.move === "wait" ? { text: "Wait for a gap in the patrol." }
      : { tile: next.tile, text: `Move ${next.move} onto the yellow ring.` };
    demoTimer = setTimeout(() => {
      setState(rules.resolve(state, [next.move]));
      demoStep();
    }, 370);
    render();
  }

  function commit() {
    if (mode !== "coop" || !canPlan()) return;
    if (el("commit").disabled) {
      notice = `Choose a move for ${selected === 0 ? "Cyan" : "Amber"} or press Space to wait.`;
      render();
      return;
    }
    const submitted = send({ type: "plan", action: draft[selected], turn: state.turn, round });
    sending = submitted && !direct;
    if (!submitted) connection = "The connection dropped. Reconnect or continue solo.";
    render();
    if (!state.result) focusBoard();
  }

  function reset(next = false) {
    stopDemo();
    if (canContinueAlone()) solo();
    if (mode === "solo") {
      setState(rules.startSolo(state.soloSeat, state.level + Number(next)));
      draft = [null, null];
      selected = 0;
      render();
      focusBoard();
    } else if (canRestartRoom() && state.result) {
      send({ type: "restart", next, round });
    }
  }

  function stopSocket(leave) {
    if (direct) {
      const oldPeer = direct.pc;
      direct = null;
      oldPeer.close();
    }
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
    live.addEventListener("open", () => send({ ...request, name: profileName }));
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
          names = ["", ""];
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
        names = packet.names ?? ["", ""];
        sending = false;
        saveSession({ ...room, snapshot: state, name: profileName });
        connection = state.rabbits.includes(null) && !state.result ? "The surviving rabbit can keep going." : peer.every(Boolean) ? "Both rabbits connected." : packet.occupied.every(Boolean)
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
    if (demoTimer !== null) {
      stopDemo();
      render();
    }
    if (direct && !roomOpen()) solo();
    if (mode === "coop" && (room || direct)) {
      el("room-panel").scrollIntoView({ block: "nearest" });
      return;
    }
    el("lobby-status").textContent = "";
    lobby.showModal();
  });
  el("solo").addEventListener("click", solo);
  el("watch-demo").addEventListener("click", () => {
    if (demoTimer !== null) {
      stopDemo();
      render();
      focusBoard();
      return;
    }
    setState(rules.startSolo(state.soloSeat, state.level));
    demoStep();
  });
  el("edit-name").addEventListener("click", () => {
    el("display-name").value = profileName;
    profile.showModal();
  });
  el("profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    profileName = rules.cleanName(el("display-name").value);
    try { localStorage.setItem(nameKey, profileName); } catch {}
    if (direct) sendDirect({ type: "rename", name: profileName });
    if (mode === "coop" && room) {
      saveSession({ ...room, snapshot: state, name: profileName });
      send({ type: "rename", name: profileName });
    }
    profile.close();
    render();
    focusBoard();
  });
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
  el("replay").addEventListener("click", () => reset(canAdvance()));
  el("restart").addEventListener("click", () => reset());

  for (const board of [el("neon-board"), el("flat-board")]) {
    enableBoardSwipes(board, choose);
    board.addEventListener("click", (event) => {
      const cell = view.cellAt(event);
      const start = state.rabbits[selected];
      if (cell === start) return choose("wait");
      const move = Object.keys(rules.directions).find((direction) => viewLevel.step(start, direction, true) === cell);
      if (move) choose(move);
    });
  }
  document.addEventListener("keydown", (event) => {
    if (lobby.open || profile.open || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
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

  render();
  const saved = isDemo || el("server-room").hidden ? null : loadSession();
  if (saved) {
    room = { code: saved.code, token: saved.token, seat: saved.seat };
    if (typeof saved.name === "string") profileName = rules.cleanName(saved.name);
    mode = "coop";
    selected = saved.seat;
    state = saved.snapshot?.rabbits?.length === 2 && Array.isArray(saved.snapshot.drones) ? saved.snapshot : rules.start();
    connect({ type: "resume", code: saved.code, token: saved.token });
  }
})();
