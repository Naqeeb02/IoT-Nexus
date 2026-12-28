/* global chrome,document,crypto,setInterval,location,DOMPoint,MouseEvent,window */
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message === "identify-tank")
    reply(/^\/things\/j26pjWaZqnu(?:[-/]|$)/.test(location.pathname));
});
// Tinkercad draws a separate interaction layer over the ultrasonic SVG.
// Require a selected sensor and hit-test its visible target before dragging.
function selectedTarget() {
  const line = document.querySelector(
    ".cgfx__sensor-ultrasonic-distance .cgfx__target_line",
  );
  const matrix = line?.getScreenCTM();
  if (!matrix || !line.getClientRects().length) return;
  const center = new DOMPoint(
    line.x2.baseVal.value,
    line.y2.baseVal.value,
  ).matrixTransform(matrix);
  const circle = document.elementFromPoint(center.x, center.y);
  if (!circle?.matches("circle.cgfx__hitarea_interaction.cgfx__inspector"))
    return;
  return { circle, center, matrix };
}
let moved;
function drag(move) {
  if (
    !move ||
    move.id === moved ||
    !Number.isFinite(move.distance) ||
    move.distance < 10 ||
    move.distance > 100 ||
    !(Math.abs(Date.now() - Date.parse(move.timestamp)) < 1500)
  )
    return;
  const target = selectedTarget();
  if (!target) return;
  const { circle, center, matrix } = target;
  // Original HC-SR04 inspector geometry in local SVG units, independent of zoom.
  const end = new DOMPoint(0, -(98 + 0.9 * move.distance)).matrixTransform(
    matrix,
  );
  function mouse(type, point) {
    circle.dispatchEvent(
      new MouseEvent(type, {
        clientX: Math.round(point.x),
        clientY: Math.round(point.y),
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: type === "mouseup" ? 0 : 1,
      }),
    );
  }
  mouse("mousedown", center);
  try {
    mouse("mousemove", center);
    mouse("mousemove", end);
    mouse("mousemove", end);
  } finally {
    mouse("mouseup", end);
  }
  moved = move.id;
}
// Tinkercad retains a rolling Serial Monitor window.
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
      controllable: !!selectedTarget(),
      moved,
    })
    .then(drag)
    .catch(() => {})
    .finally(() => {
      pending = false;
    });
}, 100);
