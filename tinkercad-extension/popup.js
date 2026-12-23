/* global chrome,document,setInterval */
const input = document.querySelector("#code"),
  status = document.querySelector("p");
async function update() {
  const { pair, last } = await chrome.storage.session.get(["pair", "last"]);
  status.textContent = !pair
    ? "Disconnected"
    : !last
      ? "Waiting for Tinkercad"
      : Date.now() - last.time > 5000
        ? "Stale · check simulation and Serial Monitor"
        : last.state;
}
const link = document.querySelector("#link");
async function connect(openNew) {
  const code = input.value.trim().toLowerCase();
  if (!/^[a-f0-9]{48}$/.test(code)) {
    status.textContent =
      "Copy all 48 characters from the private pairing code in IoT Nexus.";
    return;
  }
  let tab;
  if (openNew) {
    const url = link.value.trim();
    if (
      !/^https:\/\/www\.tinkercad\.com\/things\/j26pjWaZqnu(?:-[a-z0-9-]+)?\/?\?sharecode=[a-zA-Z0-9_-]+$/.test(
        url,
      )
    ) {
      status.textContent =
        "Paste the original shared tank link including ?sharecode= from Tinkercad.";
      return;
    }
    // Keep the popup alive until the new tab ID is bound to the pairing code.
    tab = await chrome.tabs.create({ url, active: false });
  } else {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const matches =
      tab?.id &&
      (await chrome.tabs
        .sendMessage(tab.id, "identify-tank")
        .catch(() => false));
    if (!matches) {
      status.textContent =
        "No reader found. Paste the original shared tank link below to open it in this browser.";
      document.querySelector("#fallback").open = true;
      return;
    }
  }
  await chrome.storage.session.set({
    pair: { tab: tab.id, code },
    last: null,
  });
  input.value = "";
  link.value = "";
  await update();
  if (openNew) await chrome.tabs.update(tab.id, { active: true });
}
document.querySelector("#pair").onclick = () => connect(false);
document.querySelector("#open").onclick = () => connect(true);
document.querySelector("#stop").onclick = async () => {
  input.value = "";
  link.value = "";
  await chrome.storage.session.clear();
  await update();
};
void update();
setInterval(() => {
  if (!input.value) void update();
}, 1000);
