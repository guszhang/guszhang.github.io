/* Full-screen pannable, zoomable canvas with anchored info bubbles.
   Wheel / pinch zooms around the pointer; right (or middle) drag pans. */
const Canvas = (() => {
  const viewport = document.getElementById('viewport');
  const world = document.getElementById('world');
  const bubbleEl = document.getElementById('bubble');
  const zoomLabel = document.getElementById('zoom-level');

  const MIN = 0.15, MAX = 8;
  const saved = {};            // per-view camera, so tabs remember where you were
  let name = null;
  let cam = { x: 0, y: 0, k: 1, moved: false };
  let bubble = null;

  function apply() {
    world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})`;
    /* Keep grid spacing readable at any zoom level. */
    let g = 20 * cam.k;
    while (g < 14) g *= 5;
    while (g > 70) g /= 5;
    viewport.style.backgroundSize = `${g * 5}px ${g * 5}px, ${g * 5}px ${g * 5}px, ${g}px ${g}px, ${g}px ${g}px`;
    viewport.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
    zoomLabel.textContent = Math.round(cam.k * 100) + '%';
    placeBubble();
  }

  function zoomAt(px, py, factor) {
    const k = Math.max(MIN, Math.min(MAX, cam.k * factor));
    cam.x = px - (px - cam.x) * (k / cam.k);
    cam.y = py - (py - cam.y) * (k / cam.k);
    cam.k = k;
    cam.moved = true;
    apply();
  }

  function pan(dx, dy) {
    cam.x += dx;
    cam.y += dy;
    cam.moved = true;
    apply();
  }

  /* Centre the content in the space not covered by the overlays. */
  function fit() {
    const content = world.firstElementChild;
    if (!content) return;
    /* SVG elements have no offsetWidth, so read their width/height attributes. */
    const w = content.width ? content.width.baseVal.value : content.offsetWidth;
    const h = content.height ? content.height.baseVal.value : content.offsetHeight;
    const top = Math.max(70, document.getElementById('tools').getBoundingClientRect().bottom) + 16, bottom = 80, side = 24;
    const availW = innerWidth - side * 2, availH = innerHeight - top - bottom;
    cam.k = Math.max(MIN, Math.min(1.6, availW / w, availH / h));
    cam.x = side + (availW - w * cam.k) / 2;
    cam.y = top + (availH - h * cam.k) / 2;
    cam.moved = false;
    apply();
  }

  /* ---------- bubbles ---------- */
  /* anchor: function returning the element to point at (re-queried because views redraw).
     below: place under the anchor (for toolbar buttons) instead of beside it. */
  function showBubble({ anchor, html, below = false, onClick, onChange }) {
    bubble = { anchor, below, onClick, onChange };
    bubbleEl.innerHTML = `<button class="bubble-x" title="Close">×</button>${html}`;
    bubbleEl.classList.add('show');
    placeBubble();
  }

  function closeBubble() {
    bubble = null;
    bubbleEl.classList.remove('show');
  }

  function placeBubble() {
    if (!bubble) return;
    const target = bubble.anchor();
    if (!target) return closeBubble();
    const r = target.getBoundingClientRect();
    const w = bubbleEl.offsetWidth, h = bubbleEl.offsetHeight, gap = 14;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const offscreen = r.right < 0 || r.left > innerWidth || r.bottom < 0 || r.top > innerHeight;
    bubbleEl.style.visibility = offscreen ? 'hidden' : 'visible';
    let x, y, side;
    if (bubble.below) {
      x = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8);
      y = r.bottom + gap;
      side = 'bottom';
    } else {
      side = 'right';
      x = r.right + gap;
      if (x + w > innerWidth - 8) { x = r.left - gap - w; side = 'left'; }
      if (x < 8) { x = clamp(r.left, 8, innerWidth - w - 8); side = 'none'; }
      y = clamp(r.top + r.height / 2 - h / 2, 8, innerHeight - h - 72);
      if (side === 'none') y = clamp(r.bottom + gap, 8, innerHeight - h - 72);
    }
    bubbleEl.dataset.side = side;
    bubbleEl.style.left = x + 'px';
    bubbleEl.style.top = y + 'px';
    bubbleEl.style.setProperty('--ax', clamp(r.left + r.width / 2 - x, 14, w - 14) + 'px');
    bubbleEl.style.setProperty('--ay', clamp(r.top + r.height / 2 - y, 14, h - 14) + 'px');
  }

  bubbleEl.addEventListener('click', e => {
    if (e.target.closest('.bubble-x')) return closeBubble();
    if (bubble && bubble.onClick) bubble.onClick(e);
  });
  bubbleEl.addEventListener('change', e => { if (bubble && bubble.onChange) bubble.onChange(e); });

  /* ---------- view switching ---------- */
  function clear(next) {
    if (name) saved[name] = cam;
    name = next;
    closeBubble();
    world.innerHTML = '';
    /* Replace the toolbar node so the previous view's listeners go with it. */
    const bar = document.getElementById('tools');
    const fresh = bar.cloneNode(false);
    bar.replaceWith(fresh);
    return { world, tools: fresh };
  }

  function show() {
    const prev = saved[name];
    if (prev && prev.moved) { cam = prev; apply(); }
    else { cam = { x: 0, y: 0, k: 1, moved: false }; fit(); }
  }

  /* ---------- input ---------- */
  const wheel = e => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : 1;
    /* Trackpad pinch arrives as ctrl+wheel with small deltas. */
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0015)));
  };
  viewport.addEventListener('wheel', wheel, { passive: false });
  bubbleEl.addEventListener('wheel', wheel, { passive: false });
  /* Stop the browser zooming the whole page when pinching over an overlay. */
  document.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

  const touches = new Map();
  let panFrom = null;

  viewport.addEventListener('contextmenu', e => e.preventDefault());
  viewport.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (e.button === 2 || e.button === 1) {
      e.preventDefault();
      panFrom = { x: e.clientX, y: e.clientY, id: e.pointerId };
      viewport.setPointerCapture(e.pointerId);
      viewport.classList.add('panning');
    } else {
      closeBubble();           // capture phase: a view may open a new one right after
    }
  }, true);

  viewport.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) {
      const before = [...touches.values()].map(p => ({ ...p }));
      const prev = { ...touches.get(e.pointerId) };
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const after = [...touches.values()];
        const dist = p => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const mid = p => [(p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2];
        const [ax, ay] = mid(before), [bx, by] = mid(after);
        pan(bx - ax, by - ay);
        zoomAt(bx, by, dist(after) / (dist(before) || 1));
      } else if (!e.target.closest('[data-drag], button')) {
        pan(e.clientX - prev.x, e.clientY - prev.y);
      }
    } else if (panFrom && e.pointerId === panFrom.id) {
      pan(e.clientX - panFrom.x, e.clientY - panFrom.y);
      panFrom.x = e.clientX;
      panFrom.y = e.clientY;
    }
  }, true);

  const end = e => {
    touches.delete(e.pointerId);
    if (panFrom && e.pointerId === panFrom.id) {
      panFrom = null;
      viewport.classList.remove('panning');
    }
  };
  viewport.addEventListener('pointerup', end, true);
  viewport.addEventListener('pointercancel', end, true);

  document.getElementById('zoom-in').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 1.25));
  document.getElementById('zoom-out').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 0.8));
  document.getElementById('zoom-fit').addEventListener('click', fit);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeBubble();
    if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && e.target.tagName !== 'INPUT') fit();
  });
  addEventListener('resize', () => (cam.moved ? apply() : fit()));

  return { clear, show, fit, bubble: showBubble, closeBubble, reposition: placeBubble };
})();
