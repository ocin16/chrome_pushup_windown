// Runs on the chosen sites: reports watching time and puts the workout over the page.
globalThis.__repLock?.stop();
globalThis.__repLock = (() => {
  let host = null, box = null, frame = null, timer = 0, ending = 0, waiting = 0, resume = [];
  const locked = () => !!box;
  const media = () => [...document.querySelectorAll('video,audio')];
  const going = v => !v.paused && !v.ended;
  const playing = () => media().some(v => going(v) && v.readyState > 2 && !(v.muted && v.offsetHeight < 200));
  async function send(type, extra) {
    if (!chrome.runtime?.id) return stop(); // the extension was removed or updated
    try { return await chrome.runtime.sendMessage({ type, ...extra }); } catch { return null; }
  }
  async function check() {
    const pip = !!document.pictureInPictureElement, on = playing();
    const active = document.visibilityState === 'visible' ? document.hasFocus() || on : pip && on;
    const st = await send('tick', { active, playing: on });
    if (!st) return;
    if (st.locked) lock(st.phase);
    else if (locked() && st.won) ending ||= setTimeout(unlock, 3400); // leave time for the success screen
    else unlock();
  }
  function lock(phase) {
    clearTimeout(ending); ending = 0;
    if (!box) {
      resume = media().filter(going); resume.forEach(v => v.pause());
      if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
      host = document.createElement('div');
      const root = host.attachShadow({ mode: 'closed' }), css = new CSSStyleSheet();
      css.replaceSync(`dialog{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;padding:0;overflow:hidden;background:${phase === 'day' ? '#a8bcb5' : '#26302f'};outline:0}
        dialog[open]{display:grid;place-content:center}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
        button{font:500 26px/1 Futura,system-ui,sans-serif;min-height:68px;padding:0 48px;border:0;border-radius:34px;background:#c1272d;color:#fff;cursor:pointer}`);
      root.adoptedStyleSheets = [css];
      box = document.createElement('dialog');
      box.oncancel = e => e.preventDefault();
      box.onclose = () => { if (box?.isConnected) box.showModal(); };
      for (const k of ['keydown', 'keyup', 'keypress']) box.addEventListener(k, e => { e.stopPropagation(); if (e.key === 'Escape') e.preventDefault(); });
      frame = document.createElement('iframe');
      // The address of the frame changes every session, so the rights are given to the extension by name.
      frame.allow = ['camera', 'autoplay', 'screen-wake-lock'].map(p => `${p} chrome-extension://${chrome.runtime.id}`).join('; ');
      frame.src = chrome.runtime.getURL('workout.html');
      box.append(frame); root.append(box);
      // A few sites refuse frames. Then the workout opens in its own tab.
      waiting = setTimeout(() => {
        const b = document.createElement('button'); b.textContent = { day: 'Do your set to keep watching', evening: 'Time to wind down', bed: 'The websites have gone to bed' }[phase]; b.onclick = () => send('workout');
        box?.replaceChildren(b);
      }, 4000);
    }
    if (!host.isConnected) document.documentElement.append(host);
    if (!box.open) { box.showModal(); frame.focus(); }
  }
  function unlock() {
    clearTimeout(ending); clearTimeout(waiting); ending = 0;
    if (!box) return;
    box = null; host.remove(); host = frame = null;
    if (document.visibilityState === 'visible') resume.forEach(v => v.play?.().catch(() => {}));
    resume = [];
  }
  const onPlay = e => { if (locked()) { if (!resume.includes(e.target)) resume.push(e.target); e.target.pause?.(); } };
  const onSee = () => check(), onMsg = m => { if (m === 'check') check(); if (m === 'ready') clearTimeout(waiting); };
  function stop() {
    clearInterval(timer); unlock(); document.removeEventListener('play', onPlay, true); document.removeEventListener('visibilitychange', onSee);
    try { chrome.runtime.onMessage.removeListener(onMsg); } catch {}
  }
  document.addEventListener('play', onPlay, true); document.addEventListener('visibilitychange', onSee);
  chrome.runtime.onMessage.addListener(onMsg);
  timer = setInterval(check, 5000); check();
  return { stop };
})();
