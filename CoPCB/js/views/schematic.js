Views.schematic = {
  label: 'Schematic',
  chips: ['Tidy up this sheet', 'Explain the ILIM resistor', 'Go to layout'],
  sheet: 'motor',
  selected: null,
  original: JSON.stringify(SHEETS),
  mount(world, tools) {
    const svg = el('<svg width="1120" height="480" viewBox="0 0 1120 480"></svg>');
    const find = id => SHEETS[this.sheet].symbols.find(s => s.id === id);

    /* Absolute pin position plus outward direction (-1 left, 1 right, 0 vertical). */
    const pinPos = ref => {
      const [id, name] = ref.split('.');
      const s = find(id);
      if (s.type !== 'ic') return name === 'a' ? [s.x, s.y, 0] : [s.x, s.y + 60, 0];
      let i = s.left.findIndex(p => p[0] === name);
      if (i >= 0) return [s.x - 20, s.y + 22 + i * 28, -1];
      i = s.right.findIndex(p => p[0] === name);
      return [s.x + s.w + 20, s.y + 22 + i * 28, 1];
    };

    const flag = (x, y, net, dir) => {
      if (net === 'GND') {
        return `<g class="flag"><path d="M${x} ${y} ${dir ? `h${dir * 10}` : ''} v10 m-9 0 h18 m-14 5 h10 m-7 5 h4"/></g>`;
      }
      if (!dir) return '';
      return `<g class="flag"><path d="M${x} ${y} h${dir * 14}"/><text x="${x + dir * 18}" y="${y + 4}" text-anchor="${dir < 0 ? 'end' : 'start'}">${net}</text></g>`;
    };
    const rail = (x, y, net, up) => net === 'GND' ? flag(x, y, net, 0)
      : `<g class="flag"><path d="M${x} ${y} v${up ? -10 : 10} m-9 0 h18"/><text x="${x}" y="${y + (up ? -15 : 24)}" text-anchor="middle">${net}</text></g>`;

    const symbol = s => {
      const sel = s.id === this.selected ? ' sel' : '';
      if (s.type === 'ic') {
        const h = Math.max(s.left.length, s.right.length) * 28 + 16;
        let out = `<g class="sym${sel}" data-drag="${s.id}"><rect class="body" x="${s.x}" y="${s.y}" width="${s.w}" height="${h}" rx="4"/>
          <text x="${s.x}" y="${s.y - 20}">${s.id}</text><text class="val" x="${s.x}" y="${s.y - 6}">${s.value}</text>`;
        [[s.left, -1], [s.right, 1]].forEach(([pins, dir]) => pins.forEach(([name, net], i) => {
          const edge = dir < 0 ? s.x : s.x + s.w, y = s.y + 22 + i * 28;
          out += `<path class="stub" d="M${edge} ${y} h${dir * 20}"/><text class="pin" x="${edge - dir * 6}" y="${y + 4}" text-anchor="${dir < 0 ? 'start' : 'end'}">${name}</text>`;
          if (net) out += flag(edge + dir * 20, y, net, dir);
        }));
        return out + '</g>';
      }
      const glyph = s.type === 'cap'
        ? `M${s.x} ${s.y} v25 m-14 0 h28 m-28 10 h28 m-14 0 v25`
        : `M${s.x} ${s.y} v12 M${s.x} ${s.y + 48} v12 M${s.x - 8} ${s.y + 12} h16 v36 h-16 z`;
      return `<g class="sym${sel}" data-drag="${s.id}"><rect class="hit" x="${s.x - 18}" y="${s.y}" width="36" height="60"/>
        <path class="glyph" d="${glyph}"/>
        <text x="${s.x + 20}" y="${s.y + 27}">${s.id}</text><text class="val" x="${s.x + 20}" y="${s.y + 42}">${s.value}</text>
        ${s.top ? rail(s.x, s.y, s.top, true) : ''}${s.bottom ? rail(s.x, s.y + 60, s.bottom, false) : ''}</g>`;
    };

    const wire = ([a, b]) => {
      const [x1, y1, d1] = pinPos(a), [x2, y2, d2] = pinPos(b);
      if (!d1 && !d2) return `M${x1} ${y1} H${x2} V${y2}`;
      if (!d2) return `M${x1} ${y1} H${x2} V${y2}`;
      if (!d1) return `M${x1} ${y1} V${y2} H${x2}`;
      const mx = (x1 + x2) / 2;
      return `M${x1} ${y1} H${mx} V${y2} H${x2}`;
    };

    const drawCanvas = () => {
      const sh = SHEETS[this.sheet];
      svg.innerHTML = sh.wires.map(w => `<path class="wire" d="${wire(w)}"/>`).join('') + sh.symbols.map(symbol).join('');
    };

    const drawTools = () => {
      tools.innerHTML = Object.entries(SHEETS).map(([k, s]) => `<button data-sheet="${k}" class="${k === this.sheet ? 'on' : ''}">${s.name}</button>`).join('')
        + '<span class="sep"></span><button data-tidy>Auto-arrange</button><button data-checks>Checks <span class="tag warn">1 note</span></button>';
    };

    const inspect = () => {
      const s = this.selected && find(this.selected);
      if (!s) return Canvas.closeBubble();
      const pins = s.type === 'ic' ? [...s.left, ...s.right] : [['top', s.top], ['bottom', s.bottom]];
      Canvas.bubble({
        anchor: () => svg.querySelector(`[data-drag="${s.id}"]`),
        html: `<div><h2>${s.id}</h2><span class="muted">${s.value}</span></div>
          <div style="overflow:auto"><h3>Connections</h3>${pins.map(([n, net]) => `<div class="row"><span>${n}</span><span class="muted">${net || 'wired'}</span></div>`).join('')}</div>
          ${learnBox(s.id)}
          <button data-ask="${s.id}">Ask the agent about ${s.id}</button>`,
        onClick: e => { if (e.target.dataset.ask) App.ask(`What does ${e.target.dataset.ask} do?`); },
      });
    };

    enableDrag(svg, {
      snap: 10,
      onStart: id => {
        this.selected = id;
        drawCanvas(); inspect();
        return id ? find(id) : null;
      },
      onMove: (id, x, y) => { Object.assign(find(id), { x, y }); drawCanvas(); Canvas.reposition(); },
    });
    tools.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.sheet) {
        this.sheet = b.dataset.sheet;
        this.selected = null;
        Canvas.closeBubble();
      } else if ('tidy' in b.dataset) {
        SHEETS[this.sheet].symbols = JSON.parse(this.original)[this.sheet].symbols;
        Canvas.closeBubble();
        toast('Sheet re-arranged');
      } else if ('checks' in b.dataset) {
        return Canvas.bubble({
          anchor: () => tools.querySelector('[data-checks]'),
          below: true,
          html: `<h3>Electrical checks</h3>
            <div class="row"><span>Unconnected pins</span><span class="tag ok">0</span></div>
            <div class="row"><span>Missing decoupling</span><span class="tag ok">0</span></div>
            <div class="row"><span>Notes</span><span class="tag warn">1</span></div>
            <p class="small muted">These results are placeholders.</p>`,
        });
      }
      drawCanvas(); drawTools();
    });
    this.selected = null;
    drawCanvas(); drawTools();
    world.append(svg);
  },
};
