/* Board model (units: 0.1 mm, board is 100 × 70 mm) and SVG renderer. */
const Board = (() => {
  const W = 1000, H = 700;
  const CH_X = [30, 270, 510, 750], CH_Y = 390, CH_W = 220, CH_H = 290;

  /* Pad helpers: each pad is [dx, dy, w, h] relative to the part centre. */
  const two = (gap, w, h) => [[0, -gap, w, h], [0, gap, w, h]];
  const dual = (n, pitch, span) => {
    const pads = [];
    for (let i = 0; i < n; i++) pads.push([-span, (i - (n - 1) / 2) * pitch, 16, 8]);
    for (let i = n - 1; i >= 0; i--) pads.push([span, (i - (n - 1) / 2) * pitch, 16, 8]);
    return pads;
  };
  const thru = (n, pitch) => Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * pitch, 0, 24, 24, true]);

  /* One channel, relative to the channel origin. Edits here apply to all four. */
  const template = {
    U:   { x: 110, y: 120, w: 70, h: 66, pads: dual(4, 14, 34), prefix: i => 'U' + (5 + i) },
    CB:  { x: 45,  y: 60,  w: 54, h: 66, pads: two(22, 30, 14), prefix: i => 'C' + (10 + i * 2) },
    CD:  { x: 178, y: 80,  w: 22, h: 40, pads: two(11, 16, 11), prefix: i => 'C' + (11 + i * 2) },
    R:   { x: 40,  y: 160, w: 22, h: 40, pads: two(11, 16, 11), prefix: i => 'R' + (10 + i) },
    J:   { x: 110, y: 240, w: 120, h: 70, pads: thru(2, 54), prefix: i => 'J' + (4 + i) },
  };

  const fixed = {
    J1: { x: 75,  y: 120,  w: 80,  h: 120, pads: [[0, -30, 28, 28, true], [0, 30, 28, 28, true]] },
    U2: { x: 230, y: 90,  w: 50,  h: 50,  pads: dual(3, 16, 26) },
    L1: { x: 320, y: 90,  w: 66,  h: 66,  pads: [[-22, 0, 18, 44], [22, 0, 18, 44]] },
    C3: { x: 320, y: 175, w: 40,  h: 22,  pads: [[-11, 0, 11, 16], [11, 0, 11, 16]] },
    U3: { x: 230, y: 235, w: 70,  h: 50,  pads: dual(3, 15, 36) },
    U1: { x: 530, y: 190, w: 110, h: 110, pads: [...dual(6, 15, 56), ...[-37, -22, -7, 8, 23, 38].flatMap(d => [[d, -56, 8, 16], [d, 56, 8, 16]])] },
    J2: { x: 530, y: 58,  w: 96,  h: 56,  pads: [-30, -12, 12, 30].map(d => [d, 22, 10, 22]) },
    U4: { x: 780, y: 140, w: 56,  h: 56,  pads: dual(4, 13, 30) },
    J3: { x: 925, y: 140, w: 70,  h: 110, pads: [[0, -32, 22, 22, true], [0, 0, 22, 22, true], [0, 32, 22, 22, true]] },
  };

  const initial = JSON.stringify({ template: strip(template), fixed: strip(fixed) });
  function strip(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v.x, v.y]])); }
  function reset() {
    const s = JSON.parse(initial);
    for (const [k, [x, y]] of Object.entries(s.template)) Object.assign(template[k], { x, y });
    for (const [k, [x, y]] of Object.entries(s.fixed)) Object.assign(fixed[k], { x, y });
  }

  function parts() {
    const list = Object.entries(fixed).map(([ref, p]) => ({ id: ref, ref, ...p }));
    CH_X.forEach((cx, i) => {
      for (const [key, p] of Object.entries(template)) {
        list.push({ ...p, id: `ch${i}.${key}`, ref: p.prefix(i), ch: i, key, x: cx + p.x, y: CH_Y + p.y });
      }
    });
    return list;
  }

  function move(id, x, y) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const m = id.match(/^ch(\d)\.(\w+)$/);
    if (m) {
      const p = template[m[2]];
      p.x = clamp(x - CH_X[+m[1]], p.w / 2, CH_W - p.w / 2);
      p.y = clamp(y - CH_Y, p.h / 2, CH_H - p.h / 2);
    } else {
      const p = fixed[id];
      p.x = clamp(x, p.w / 2, W - p.w / 2);
      p.y = clamp(y, p.h / 2, H - p.h / 2);
    }
  }

  function clashes(list) {
    const bad = new Set();
    list.forEach((a, i) => list.slice(i + 1).forEach(b => {
      if (Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h) {
        bad.add(a.id); bad.add(b.id);
      }
    }));
    return bad;
  }

  /* Route: vertical, 45°, then horizontal. */
  function route([x1, y1], [x2, y2]) {
    const dx = x2 - x1, dy = y2 - y1, d = Math.min(Math.abs(dx), Math.abs(dy));
    const sx = Math.sign(dx), sy = Math.sign(dy);
    if (Math.abs(dy) > Math.abs(dx)) {
      const my = y1 + sy * (Math.abs(dy) - d);
      return `M${x1} ${y1} V${my} L${x2} ${y2}`;
    }
    return `M${x1} ${y1} L${x1 + sx * d} ${y2} H${x2}`;
  }

  /* Linked channel parts share one lock. */
  const lockKey = id => id.replace(/^ch\d\./, 'ch.');

  /* Where a part would land if moved (after clamping), without changing the board. */
  function preview(id, x, y) {
    const m = id.match(/^ch(\d)\.(\w+)$/);
    const target = m ? template[m[2]] : fixed[id];
    const saved = { x: target.x, y: target.y };
    move(id, x, y);
    const after = parts().find(p => p.id === id);
    Object.assign(target, saved);
    return { x: after.x, y: after.y };
  }

  function render({ step = 6, selected = null, picked = [], locks = new Set(), ghosts = [], layers = {}, animate = null, linked = true } = {}) {
    const list = parts();
    const by = Object.fromEntries(list.map(p => [p.id, p]));
    const pad = (id, n) => [by[id].x + by[id].pads[n][0], by[id].y + by[id].pads[n][1]];
    const bad = clashes(list);
    const show = { top: true, bottom: true, power: true, silk: true, ...layers };
    const cls = s => animate === s ? ' appear' : '';
    const trace = (d, s, w = 5, layer = 'top') => show[layer]
      ? `<path class="trace ${layer}${animate === s ? ' draw' : ''}" pathLength="1" stroke-width="${w}" d="${d}"/>` : '';
    let out = `<rect class="substrate" width="${W}" height="${H}" rx="18"/>`;
    [[16, 16], [W - 16, 16], [16, H - 16], [W - 16, H - 16]].forEach(([x, y]) => {
      out += `<circle class="pad" cx="${x}" cy="${y}" r="11"/><circle class="hole" cx="${x}" cy="${y}" r="6"/>`;
    });

    if (step >= 6) out += `<rect class="gnd${cls(6)}" x="8" y="8" width="${W - 16}" height="${H - 16}" rx="12"/>`;

    if (step >= 4 && show.power) {
      const poly = (pts, color) => `<polygon class="poly${cls(4)}" fill="${color}" stroke="${color}" points="${pts.map(p => p.join(',')).join(' ')}"/>`;
      /* VM bus fed from the input terminal, with one drop per channel. */
      const [jx, jy] = pad('J1', 0);
      out += poly([[jx - 22, jy - 18], [jx + 22, jy - 18], [jx + 22, 345], [975, 345], [975, 385], [jx - 22, 385]], '#e8912c');
      CH_X.forEach((cx, i) => {
        const [ax, ay] = pad(`ch${i}.CB`, 0);
        out += poly([[ax - 18, 380], [ax + 18, 380], [ax + 18, ay + 8], [ax - 18, ay + 8]], '#e8912c');
        /* Motor outputs. */
        [[4, 0, '#c65bd0'], [6, 1, '#7a78e8']].forEach(([uPin, jPin, color]) => {
          const [ux, uy] = pad(`ch${i}.U`, uPin), [tx, ty] = pad(`ch${i}.J`, jPin);
          const mid = jPin ? Math.max(ux + 34, tx) : ux + 14;
          out += poly([[ux - 4, uy - 6], [mid + 12, uy - 6], [mid + 12, ty - 40], [tx + 14, ty], [tx - 14, ty], [mid - 6, ty - 40], [mid - 6, uy + 6], [ux - 4, uy + 6]], color);
        });
      });
    }

    if (step >= 3) {
      CH_X.forEach((_, i) => {
        const id = k => `ch${i}.${k}`;
        out += trace(route(pad(id('R'), 0), pad(id('U'), 2)), 3);
        out += trace(route(pad(id('CD'), 0), pad(id('U'), 7)), 3, 9);
        out += trace(route(pad(id('CB'), 0), pad(id('CD'), 0)), 3, 9);
      });
      out += trace(route(pad('U2', 4), pad('L1', 0)), 3, 12);
      out += trace(route(pad('L1', 1), pad('C3', 1)), 3, 12);
      out += trace(route(pad('C3', 0), pad('U3', 3)), 3, 9);
      out += trace(route(pad('U4', 6), pad('J3', 0)), 3, 6);
      out += trace(route(pad('U4', 5), pad('J3', 1)), 3, 6);
    }

    let vias = '';
    if (step >= 5) {
      CH_X.forEach((_, i) => {
        [1, 0].forEach((uPin, k) => {
          const [mx, my] = pad('U1', 13 + i * 2 + k * 2);
          const [ux, uy] = pad(`ch${i}.U`, uPin);
          const bus = 275 + i * 14 + k * 7;
          const a = [mx, bus], b = [ux - 24 - k * 12, 325];
          out += trace(`M${mx} ${my} V${a[1]}`, 5, 4);
          out += trace(`M${a[0]} ${a[1]} L${b[0]} ${bus} V${b[1]}`, 5, 4, 'bottom');
          out += trace(`M${b[0]} ${b[1]} V${uy} H${ux}`, 5, 4);
          vias += `<circle class="via${cls(5)}" cx="${a[0]}" cy="${a[1]}" r="6"/><circle class="via${cls(5)}" cx="${b[0]}" cy="${b[1]}" r="6"/>`;
        });
      });
      out += trace(route(pad('J2', 1), pad('U1', 12)), 5);
      out += trace(route(pad('J2', 2), pad('U1', 16)), 5);
      out += trace(route(pad('U1', 11), pad('U4', 0)), 5);
      out += trace(route(pad('U1', 10), pad('U4', 3)), 5);
      out += trace(route(pad('U3', 4), pad('U1', 4)), 5, 8);
    }
    out += vias;

    CH_X.forEach((cx, i) => {
      const ghost = step < 2 && i > 0;
      out += `<rect class="group-box${ghost ? ' ghost' : ''}" x="${cx}" y="${CH_Y}" width="${CH_W}" height="${CH_H}" rx="10"/>`;
      if (step < 6) out += `<text class="group-label" x="${cx + 92}" y="${CH_Y + 22}">CH${i + 1}${ghost ? ' (copy)' : i === 0 ? ' · master' : ''}</text>`;
    });

    const sel = selected && by[selected];
    list.forEach(p => {
      if (step < 2 && !(p.ch === 0)) return;
      const isSel = p.id === selected || picked.includes(p.id);
      const isLocked = locks.has(lockKey(p.id));
      const isTwin = linked && sel && sel.key && p.key === sel.key && !isSel;
      const fly = animate === 2 && p.ch > 0;
      out += `<g class="${fly ? 'fly' : animate === 2 && p.ch === undefined ? 'appear' : ''}" style="--from-x:${fly ? CH_X[0] - CH_X[p.ch] : 0}px">`;
      out += `<g class="part${isSel ? ' sel' : ''}${isTwin ? ' linked' : ''}${bad.has(p.id) ? ' clash' : ''}${isLocked ? ' locked' : ''}" data-drag="${p.id}" transform="translate(${p.x} ${p.y})">`;
      out += `<rect class="courtyard" x="${-p.w / 2}" y="${-p.h / 2}" width="${p.w}" height="${p.h}" rx="5"/>`;
      p.pads.forEach(([x, y, w, h, hole]) => {
        out += hole
          ? `<circle class="pad" cx="${x}" cy="${y}" r="${w / 2}"/><circle class="hole" cx="${x}" cy="${y}" r="${w / 4}"/>`
          : `<rect class="pad" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="2"/>`;
      });
      if (isLocked) out += `<text class="lock" x="${p.w / 2 - 2}" y="${-p.h / 2 + 6}">🔒</text>`;
      out += '</g></g>';
    });

    if (step >= 6 && show.silk) {
      list.forEach(p => {
        out += `<text class="silk${cls(6)}" text-anchor="middle" x="${p.x}" y="${p.key === 'J' ? p.y - 22 : p.y + 4}">${p.ref}</text>`;
      });
      CH_X.forEach((cx, i) => { out += `<text class="silk big${cls(6)}" x="${cx + 92}" y="${CH_Y + 24}">M${i + 1}</text>`; });
      out += `<text class="silk big${cls(6)}" x="640" y="42">QUAD-MC revA</text><text class="silk big${cls(6)}" x="40" y="212">24V IN</text>`;
    }
    /* Proposed moves: dashed outline at the new spot with a line from the old one. */
    ghosts.forEach(g => {
      out += `<g class="ghost"><line x1="${g.fromX}" y1="${g.fromY}" x2="${g.x}" y2="${g.y}"/>`
        + `<rect x="${g.x - g.w / 2}" y="${g.y - g.h / 2}" width="${g.w}" height="${g.h}" rx="5"/>`
        + `<circle cx="${g.fromX}" cy="${g.fromY}" r="4"/></g>`;
    });
    return out;
  }

  return { W, H, parts, move, reset, preview, lockKey, clashes: () => clashes(parts()), render };
})();
