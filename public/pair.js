"use strict";

// Exchange complete WebRTC descriptions by hand. No signaling service or relay.
function setupPairing(onConnected) {
  const byId = id => document.getElementById(id);
  const lobby = byId("lobby"), status = byId("lobby-status");
  const input = byId("pair-in"), output = byId("pair-out");
  const start = byId("pair-start"), accept = byId("pair-accept");
  let pending, timer;
  function clear() {
    clearTimeout(timer);
    pending?.close();
    pending = null;
    input.value = output.value = "";
    byId("out-box").hidden = true;
    start.disabled = accept.disabled = false;
    accept.textContent = "Answer invite";
    input.placeholder = "Paste your partner’s invite";
  }
  lobby.addEventListener("close", clear);
  function fail(message) {
    clear();
    status.textContent = message;
  }
  async function pair(description) {
    const host = !description;
    const pc = new RTCPeerConnection({iceServers: []});
    pending = pc;
    start.disabled = accept.disabled = true;
    status.textContent = "Preparing connection…";
    function listen(channel) {
      channel.onopen = () => {
        if (pending !== pc) return;
        pending = null;
        clearTimeout(timer);
        onConnected(pc, channel, host ? 0 : 1);
      };
    }
    if (host) listen(pc.createDataChannel("burrow"));
    else {
      pc.ondatachannel = event => listen(event.channel);
      await pc.setRemoteDescription(description);
    }
    await pc.setLocalDescription(host ? await pc.createOffer() : await pc.createAnswer());
    if (pc.iceGatheringState !== "complete") await new Promise(resolve => {
      const deadline = setTimeout(resolve, 5000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(deadline);
          resolve();
        }
      };
    });
    if (pc !== pending) return;
    if (!pc.localDescription.sdp.includes("a=candidate:")) {
      fail("No network address available. Try another browser or a shared game server.");
      return;
    }
    output.value = "BB1-" + btoa(JSON.stringify(pc.localDescription.toJSON()));
    byId("out-box").hidden = false;
    input.value = "";
    input.placeholder = "Paste the reply here";
    accept.disabled = !host;
    accept.textContent = host ? "Connect" : "Waiting for host";
    status.textContent = host ? "Send your invite privately. Paste their reply below and tap Connect."
      : "Send your reply back. Keep this screen open while your partner connects.";
    timer = setTimeout(() => fail("Pairing expired. Create a new invite on the same Wi-Fi."), 180000);
  }
  start.onclick = () => pair(null).catch(() => fail("Could not start. Try a WebRTC-enabled browser."));
  accept.onclick = async () => {
    let desc;
    try {
      const data = input.value.replace(/\s/g, "");
      if (!data.startsWith("BB1-")) throw Error();
      desc = JSON.parse(atob(data.slice(4)));
      if (desc.type !== (pending ? "answer" : "offer") || typeof desc.sdp !== "string") throw Error();
    } catch {
      status.textContent = pending ? "Paste the complete reply from the second phone." : "Paste the complete invite from the first phone.";
      return;
    }
    try {
      if (!pending) await pair(desc);
      else {
        accept.disabled = true;
        status.textContent = "Connecting…";
        await pending.setRemoteDescription(desc);
        clearTimeout(timer);
        timer = setTimeout(() => fail("Couldn’t connect. Check Wi-Fi or use a shared server."), 20000);
      }
    } catch { fail("Could not pair. Create a fresh invite and try again."); }
  };
  byId("pair-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(output.value); }
    catch { output.focus(); output.select(); status.textContent = "Choose Copy, then send the selected text privately."; }
  };
  byId("pair-reset").onclick = () => { clear(); status.textContent = ""; };
  if (!window.RTCPeerConnection) {
    byId("pair-ui").hidden = true;
    byId("pair-error").hidden = false;
  }
}
