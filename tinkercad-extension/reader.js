/* global chrome,document,crypto,setInterval,location */
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message === "identify-tank")
    reply(/^\/things\/j26pjWaZqnu(?:[-/]|$)/.test(location.pathname));
});
// Read only the circuit's serial output. Tinkercad retains a rolling window.
let node,
  previous = "",
  partial = "",
  pending = false;
setInterval(() => {
  const element = document.querySelector(
    ".js-code_editor__serial-monitor__content",
  );
  const text = element?.textContent ?? "";
  if (element !== node || !text) {
    node = element;
    previous = text;
    partial = "";
    return;
  }
  if (text === previous) return;
  let n = Math.min(previous.length, text.length);
  while (n && !text.startsWith(previous.slice(-n))) n--;
  if (previous && !n) {
    previous = text;
    partial = "";
    return;
  }
  const parts = (partial + text.slice(n)).split(/\r?\n/);
  previous = text;
  partial = parts.pop().slice(-160);
  const line = parts.at(-1);
  if (
    pending ||
    !line ||
    line.length > 150 ||
    !/^(Distance: |Error\. Distance \(cm\): )/.test(line)
  )
    return;
  pending = true;
  chrome.runtime
    .sendMessage({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      line,
    })
    .catch(() => {})
    .finally(() => {
      pending = false;
    });
}, 100);
