"use strict";

// One move on release. Leave short taps to the board's existing click handler.
function enableBoardSwipes(board, move) {
  let start = null;
  let ignoreClick = false;
  board.style.touchAction = "pinch-zoom";

  board.addEventListener("pointerdown", (event) => {
    ignoreClick = false;
    start = null;
    if (event.pointerType !== "touch") return;
    if (!event.isPrimary) {
      ignoreClick = true;
      return;
    }
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });

  board.addEventListener("pointercancel", () => {
    start = null;
    ignoreClick = true;
  });

  board.addEventListener("pointerup", (event) => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    const x = Math.abs(dx), y = Math.abs(dy);
    if (Math.max(x, y) < 12) return;
    ignoreClick = true;
    if (Math.max(x, y) < 24 || Math.max(x, y) < 1.2 * Math.min(x, y)) return;
    if (x > y) move(dx > 0 ? "right" : "left");
    else move(dy > 0 ? "down" : "up");
  });

  // Some browsers synthesize a click after a pan with scrolling disabled.
  board.addEventListener("click", (event) => {
    if (ignoreClick && event.detail) {
      event.stopImmediatePropagation();
      ignoreClick = false;
    }
  }, true);
}
