/* global chrome,fetch,AbortSignal */
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (
    !sender.tab ||
    !sender.url?.startsWith("https://www.tinkercad.com/things/j26pjWaZqnu")
  )
    return;
  (async () => {
    const { pair } = await chrome.storage.session.get("pair");
    if (pair?.tab !== sender.tab.id) return;
    let state = "Bridge unavailable";
    let move;
    try {
      const response = await fetch("http://127.0.0.1:41883/sample", {
        method: "POST",
        headers: { Authorization: pair.code },
        body: JSON.stringify(msg),
        signal: AbortSignal.timeout(2000),
      });
      state = response.ok
        ? "Delivered to broker"
        : response.status === 401
          ? "Pair again"
          : "Reading rejected";
      if (response.status === 200) {
        const target = await response.json();
        const current = (await chrome.storage.session.get("pair")).pair;
        if (current?.tab === pair.tab && current.code === pair.code)
          move = target;
      }
    } catch {
      /* loopback bridge offline */
    }
    await chrome.storage.session.set({ last: { state, time: Date.now() } });
    return move;
  })().then(
    (move) => reply(move ?? null),
    () => reply(false),
  );
  return true;
});
chrome.tabs.onRemoved.addListener(async (id) => {
  const { pair } = await chrome.storage.session.get("pair");
  if (pair?.tab === id) await chrome.storage.session.clear();
});
