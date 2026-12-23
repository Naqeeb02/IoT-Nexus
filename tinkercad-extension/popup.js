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
document.querySelector("#pair").onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (
    !tab.url?.startsWith("https://www.tinkercad.com/things/j26pjWaZqnu") ||
    !/^[a-f0-9]{48}$/.test(input.value.trim())
  ) {
    status.textContent =
      "Open the shared water circuit and enter its pairing code.";
    return;
  }
  await chrome.storage.session.set({
    pair: { tab: tab.id, code: input.value.trim() },
    last: null,
  });
  input.value = "";
  await update();
};
document.querySelector("#stop").onclick = async () => {
  await chrome.storage.session.clear();
  await update();
};
void update();
setInterval(() => {
  if (!input.value) void update();
}, 1000);
