const Views = {};

function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function toast(text, ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}

/* Drag support for SVG items marked [data-drag]. Coordinates are in viewBox units.
   The svg element persists across redraws, so listeners are attached once. */
function enableDrag(svg, { onStart, onMove, snap = 5 }) {
  let active = null;
  const point = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());

  svg.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;           // right/middle drag pans the canvas
    const target = e.target.closest('[data-drag]');
    const id = target ? target.dataset.drag : null;
    const origin = onStart(id);
    if (!origin) return;
    const p = point(e);
    active = { id, dx: p.x - origin.x, dy: p.y - origin.y };
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', e => {
    if (!active) return;
    const p = point(e);
    const round = v => Math.round(v / snap) * snap;
    onMove(active.id, round(p.x - active.dx), round(p.y - active.dy));
  });
  const stop = () => { active = null; };
  svg.addEventListener('pointerup', stop);
  svg.addEventListener('pointercancel', stop);
}
