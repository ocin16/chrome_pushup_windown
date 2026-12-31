import * as bank from './bank.js';

// The worker can be stopped at any moment, so everything lives in storage and
// changes run one at a time.
let queue = Promise.resolve();
const turn = fn => (queue = queue.then(fn, fn));
const load = async () => {
  const { bank: b, settings } = await chrome.storage.local.get(['bank', 'settings']);
  return { b: { ...bank.newBank(), ...b }, set: bank.clean(settings) };
};
const pattern = s => `*://*.${s}/*`;

async function calling(now) {
  const [tabs, { seen = {} }] = await Promise.all([chrome.tabs.query({}), chrome.storage.session.get('seen')]);
  return tabs.some(t => bank.inCall(t, seen[t.id], now));
}
function change(fn) {
  return turn(async () => {
    const { b, set } = await load(), now = Date.now(), call = await calling(now);
    const was = bank.status(b, set, now, call).locked;
    bank.sync(b, set, now); fn?.(b, set, now, call);
    await chrome.storage.local.set({ bank: b });
    const st = bank.status(b, set, now, call);
    badge(st); if (st.locked !== was) tell(set);
    return st;
  });
}
function badge(st) {
  const text = st.locked ? '!' : st.call ? 'II' : String(Math.ceil(st.left));
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: st.locked || st.left <= 1 ? '#c1272d' : '#26302f' });
  chrome.action.setBadgeTextColor({ color: '#ffffff' });
}
async function tell(set) { // ask open tabs to check again
  for (const t of await chrome.tabs.query({})) if (bank.watched(t.url, set.sites)) chrome.tabs.sendMessage(t.id, 'check').catch(() => {});
}

/* ---------- which sites ---------- */
async function register() {
  const { set } = await load(), matches = [];
  for (const s of set.sites) if (await chrome.permissions.contains({ origins: [pattern(s)] })) matches.push(pattern(s));
  await chrome.scripting.unregisterContentScripts({ ids: ['lock'] }).catch(() => {});
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{ id: 'lock', js: ['lock.js'], matches, runAt: 'document_start' }]);
  for (const t of await chrome.tabs.query({ url: matches }))
    chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['lock.js'] }).catch(() => {});
}
const setup = () => { turn(register); change(); chrome.alarms.create('minute', { periodInMinutes: 1 }); };
chrome.runtime.onInstalled.addListener(e => { setup(); if (e.reason === 'install') chrome.tabs.create({ url: 'settings.html' }); });
chrome.runtime.onStartup.addListener(setup);
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
chrome.alarms.onAlarm.addListener(() => change()); // new day, badge

/* ---------- calls ---------- */
const note = (id, fn) => turn(async () => {
  const { seen = {} } = await chrome.storage.session.get('seen');
  seen[id] = fn(seen[id] ?? {}); await chrome.storage.session.set({ seen });
});
chrome.tabs.onUpdated.addListener((id, info, tab) => {
  if (!bank.callSite(tab.url)) return;
  if (info.url) note(id, s => ({ ...s, opened: Date.now() }));
  if (info.audible !== undefined) note(id, s => bank.sound(s, info.audible, Date.now()));
  if (info.url || info.audible !== undefined) load().then(({ set }) => tell(set));
});

/* ---------- messages from the lock, the workout and the settings ---------- */
const own = sender => !!sender.url?.startsWith(chrome.runtime.getURL(''));
const handlers = {
  async tick(m, sender) {
    const { set } = await load();
    if (!bank.watched(sender.tab?.url, set.sites)) return { watched: false };
    const idle = m.active && await chrome.idle.queryState(60);
    const active = m.active && idle !== 'locked' && (m.playing || idle === 'active');
    return { watched: true, ...await change(active ? (b, s, now, call) => bank.tick(b, s, now, { call }) : null) };
  },
  status: () => change(),
  skip: (m, sender) => own(sender) ? change(bank.skip) : null,
  tonight: (m, sender) => own(sender) ? change(bank.tonight) : null,
  calm: (m, sender) => own(sender) ? change(bank.calm) : null,
  extend: (m, sender) => own(sender) ? change(bank.extend) : null,
  async note(m, sender) {
    const lines = Array.isArray(m.lines) ? m.lines.map(l => String(l).trim().slice(0, 200)).filter(Boolean) : [];
    if (!own(sender) || !lines.length) return null;
    return turn(async () => {
      const { notes } = await chrome.storage.local.get('notes'), day = bank.dayKey(Date.now());
      await chrome.storage.local.set({ notes: { day, lines: [...notes?.day === day ? notes.lines : [], ...lines].slice(-30) } });
      return true;
    });
  },
  async finish(m, sender) { // done for tonight: close the site, and the page of our own if there is one
    if (!own(sender)) return null;
    const { back } = await chrome.storage.session.get('back'), tab = sender.tab;
    const ids = tab ? [tab.id] : [];
    if (sender.frameId === 0 && back) ids.push(back);
    await change(bank.finish);
    if (tab && (await chrome.tabs.query({ windowId: tab.windowId })).every(t => ids.includes(t.id))) await chrome.tabs.create({ windowId: tab.windowId });
    for (const id of ids) await chrome.tabs.remove(id).catch(() => {});
  },
  ready(m, sender) { chrome.tabs.sendMessage(sender.tab.id, 'ready').catch(() => {}); },
  async workout(m, sender) {
    if (sender.tab) await chrome.storage.session.set({ back: sender.tab.id });
    const [open] = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).filter(c => c.frameId === 0 && c.documentUrl?.includes('/workout.html'));
    if (open) await chrome.tabs.update(open.tabId, { active: true });
    else await chrome.tabs.create({ url: 'workout.html' });
  },
  rep: (m, sender) => own(sender) ? change((b, s, now) => bank.rep(b, s, now, m.kind)) : null,
  async back(m, sender) {
    if (!own(sender)) return null;
    const { back } = await chrome.storage.session.get('back');
    if (back) await chrome.tabs.update(back, { active: true }).catch(() => {});
    if (sender.tab) chrome.tabs.remove(sender.tab.id);
  },
  async settings(m, sender) { if (!own(sender)) return null; await turn(register); const st = await change(); await tell((await load()).set); return st; },
};
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!Object.hasOwn(handlers, m?.type)) return;
  Promise.resolve(handlers[m.type](m, sender)).then(reply, e => { console.error(e); reply(null); });
  return true;
});
