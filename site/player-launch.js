// Opening a game page loads its own menu. A preview alone is not a play:
// save progress only after somebody actually interacts with the game.
export function canLoadGameMenu(game, hosted) {
  return game.how === 'local' || (game.how === 'mounted' && hosted && Boolean(game.web));
}

export function watchGameActivation(frame, onActivate, { lifecycle = globalThis, onDispose = () => {} } = {}) {
  const inputs = ['pointerdown', 'keydown', 'touchstart'];
  let active = false;
  let disposed = false;
  let gameDocument = null;
  let gamepadTimer = null;

  function detach() {
    for (const input of inputs) gameDocument?.removeEventListener(input, activate, true);
    gameDocument = null;
    if (gamepadTimer !== null) lifecycle.clearInterval(gamepadTimer);
    gamepadTimer = null;
  }
  function activate(event) {
    if (active || disposed || event?.isTrusted === false) return;
    active = true;
    detach();
    onActivate();
  }
  function gamepadInput() {
    const page = frame.ownerDocument || lifecycle.document;
    if (active || disposed || !gameDocument || frame.hidden || page?.visibilityState !== 'visible'
      || !page.hasFocus() || page.activeElement !== frame) return;
    try {
      const pressed = Array.from(lifecycle.navigator.getGamepads() || []).some(pad => pad && pad.connected && (
        pad.buttons.some(button => button.pressed || button.value > 0.2)
        || pad.axes.some(axis => Math.abs(axis) > 0.2)
      ));
      if (pressed) activate();
    } catch { /* Controller access may be disabled by browser permissions. */ }
  }
  function ready() {
    detach();
    if (active || disposed) return;
    try {
      gameDocument = frame.contentDocument;
      for (const input of inputs) gameDocument?.addEventListener(input, activate, { capture: true, passive: true });
      // Controller input has no DOM event. Match the engagement timer's focus
      // and drift rules, sampling only until this game receives its first input.
      if (gameDocument && typeof lifecycle.navigator?.getGamepads === 'function') {
        gamepadTimer = lifecycle.setInterval(gamepadInput, 1000);
      }
    } catch { /* Other providers retain their explicit load button. */ }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    detach();
    frame.removeEventListener('load', ready);
    lifecycle.removeEventListener?.('pagehide', leave);
    lifecycle.removeEventListener?.('pageshow', restore);
    onDispose();
  }
  function leave(event) {
    // A cached page's timers are frozen by the browser and resume on return.
    // Keep its play clock and activation state so Back never awards another play.
    if (!event.persisted) dispose();
  }
  function restore(event) {
    if (event.persisted) ready();
  }
  frame.addEventListener('load', ready);
  lifecycle.addEventListener?.('pagehide', leave);
  lifecycle.addEventListener?.('pageshow', restore);
  return {
    activate: () => activate(),
    reset() { active = false; detach(); },
    dispose,
  };
}
