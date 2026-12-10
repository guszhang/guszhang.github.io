/* The agent never edits directly: it proposes, the user accepts or rejects. */
const Proposals = (() => {
  const card = document.getElementById('proposal');
  let current = null;

  function show(p) {
    current = p;
    card.innerHTML = `<h3>Proposed change</h3><b>${p.title}</b>
      <p class="small muted">${p.why}</p>
      ${p.lines.map(l => `<div class="row small"><span>${l[0]}</span><span>${l[1]}</span></div>`).join('')}
      <div class="actions"><button class="primary" data-accept>Accept</button><button data-reject>Reject</button></div>`;
    card.classList.add('show');
  }

  function clear() {
    current = null;
    card.classList.remove('show');
  }

  card.addEventListener('click', e => {
    if (!current) return;
    const p = current;
    if ('accept' in e.target.dataset) {
      clear();
      p.apply();
      Gates.changed(p.view);
      App.go(p.view);
      toast('Change applied');
    } else if ('reject' in e.target.dataset) {
      clear();
      App.go(p.view);
      toast('Change rejected. Nothing was modified.');
    }
  });

  /* Spread the chosen parts apart (or push neighbours away from a single part). */
  function makeRoom(ids) {
    const parts = Board.parts();
    let targets = parts.filter(p => ids.includes(p.id));
    if (!targets.length) return null;
    const cx = targets.reduce((s, p) => s + p.x, 0) / targets.length;
    const cy = targets.reduce((s, p) => s + p.y, 0) / targets.length;
    if (targets.length === 1) {
      const t = targets[0];
      targets = parts.filter(p => p.id !== t.id && p.ch === t.ch && Math.hypot(p.x - t.x, p.y - t.y) < 140);
    }
    const seen = new Set(), moves = [];
    let skipped = 0;
    for (const p of targets) {
      const key = Board.lockKey(p.id);
      if (seen.has(key)) continue;
      seen.add(key);
      if (State.locks.has(key)) { skipped++; continue; }
      const d = Math.hypot(p.x - cx, p.y - cy) || 1;
      const to = Board.preview(p.id, p.x + Math.round((p.x - cx) / d * 4) * 5, p.y + Math.round((p.y - cy) / d * 4) * 5);
      if (to.x !== p.x || to.y !== p.y) moves.push({ id: p.id, ref: p.ref, key: p.key, w: p.w, h: p.h, fromX: p.x, fromY: p.y, ...to });
    }
    return { moves, skipped };
  }

  function room(ids) {
    const result = makeRoom(ids);
    if (!result || !result.moves.length) {
      toast(result && result.skipped ? 'Those parts are locked' : 'No room to move there');
      return false;
    }
    /* Show the ghost on every linked channel, not only the one selected. */
    const parts = Board.parts();
    const ghosts = result.moves.flatMap(m => !m.key ? [m] : parts.filter(p => p.key === m.key).map(p => (
      { w: p.w, h: p.h, fromX: p.x, fromY: p.y, x: p.x + m.x - m.fromX, y: p.y + m.y - m.fromY })));
    Canvas.closeBubble();
    show({
      view: 'layout',
      title: 'Give these parts more room',
      why: `Dashed outlines show the new positions.${result.skipped ? ` ${result.skipped} locked part(s) stay where they are.` : ''}`,
      lines: result.moves.map(m => [m.ref + (m.key ? ' (×4)' : ''), `${(Math.hypot(m.x - m.fromX, m.y - m.fromY) / 10).toFixed(1)} mm`]),
      ghosts,
      apply: () => result.moves.forEach(m => Board.move(m.id, m.x, m.y)),
    });
    App.go('layout');
    return true;
  }

  function cheaper() {
    const swaps = [];
    BOM.forEach((p, i) => {
      if (State.locks.has('bom:' + i)) return;
      const now = Views.bom.choice[i] || 0;
      const best = p.alts.reduce((b, a, j) => a[1] < p.alts[b][1] ? j : b, now);
      if (best !== now) swaps.push({ i, from: p.alts[now], to: p.alts[best], qty: p.qty });
    });
    if (!swaps.length) { toast('No cheaper unlocked alternatives'); return false; }
    const saving = swaps.reduce((s, w) => s + (w.from[1] - w.to[1]) * w.qty, 0);
    show({
      view: 'bom',
      title: `Save about $${saving.toFixed(2)} per board`,
      why: 'Cheapest listed alternatives. Pinouts and features differ and have not been checked, so the schematic would need review. Locked parts are left alone.',
      lines: swaps.map(w => [w.to[0], `−$${((w.from[1] - w.to[1]) * w.qty).toFixed(2)}`]),
      rows: swaps.map(w => w.i),
      apply: () => swaps.forEach(w => { Views.bom.choice[w.i] = BOM[w.i].alts.indexOf(w.to); }),
    });
    App.go('bom');
    return true;
  }

  return { show, clear, room, cheaper, get current() { return current; } };
})();
