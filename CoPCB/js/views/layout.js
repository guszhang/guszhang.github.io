Views.layout = {
  label: 'Layout',
  chips: ['Give these more room', 'Play the layout process', 'Why polygons for power?'],
  step: 6,
  selected: null,
  layers: { top: true, bottom: true, power: true, silk: true },
  timer: null,
  mount(world, tools) {
    const svg = el(`<svg class="board" width="${Board.W + 40}" height="${Board.H + 40}" viewBox="-20 -20 ${Board.W + 40} ${Board.H + 40}"></svg>`);

    const drawBoard = animate => {
      const proposal = Proposals.current;
      svg.innerHTML = Board.render({
        step: this.step, selected: this.selected, picked: State.selection, locks: State.locks,
        ghosts: (proposal && proposal.ghosts) || [], layers: this.layers, animate,
      });
    };
    const drawTools = () => {
      const clashCount = Board.clashes().size;
      const stage = LAYOUT_STEPS[this.step - 1];
      tools.innerHTML = `<button data-play class="primary">${this.timer ? '■ Stop' : '▶ Play'}</button>`
        + LAYOUT_STEPS.map((s, i) => `<button data-step="${i + 1}" class="${i + 1 === this.step ? 'on' : ''}" title="${s.name}: ${s.note}">${i + 1}${i + 1 === this.step ? ' · ' + stage.name : ''}</button>`).join('')
        + '<span class="sep"></span><button data-layers>Layers ▾</button><button data-reset>Reset</button>'
        + '<button data-open title="Detailed editing happens in KiCad">Edit in KiCad ↗</button><button data-sync title="Bring KiCad changes back here">Sync</button>'
        + `<span class="tag ${clashCount ? 'bad' : 'ok'}">${clashCount} overlaps</span>`;
    };
    const layerMenu = () => Canvas.bubble({
      anchor: () => tools.querySelector('[data-layers]'),
      below: true,
      html: '<h3>Layers</h3>' + [['top', 'Top copper'], ['bottom', 'Bottom copper'], ['power', 'Power polygons'], ['silk', 'Silkscreen']]
        .map(([k, n]) => `<button class="alt ${this.layers[k] ? 'on' : ''}" data-layer="${k}"><span>${n}</span><span>${this.layers[k] ? 'shown' : 'hidden'}</span></button>`).join(''),
      onClick: e => {
        const b = e.target.closest('[data-layer]');
        if (!b) return;
        this.layers[b.dataset.layer] = !this.layers[b.dataset.layer];
        drawBoard();
        layerMenu();
      },
    });
    const inspect = () => {
      const part = this.selected && Board.parts().find(p => p.id === this.selected);
      if (!part) return Canvas.closeBubble();
      const key = Board.lockKey(part.id), locked = State.locks.has(key);
      Canvas.bubble({
        anchor: () => svg.querySelector(`[data-drag="${part.id}"]`),
        html: `<div><h2>${part.ref}</h2><span class="muted">at ${(part.x / 10).toFixed(1)}, ${(part.y / 10).toFixed(1)} mm</span></div>
          ${part.key ? '<p><span class="tag ok">linked ×4</span> <span class="small muted">Moving it updates every channel.</span></p>' : ''}
          ${locked ? '<p class="small"><span class="tag warn">locked</span> Neither you nor the agent can move it.</p>' : ''}
          ${learnBox(part.ref)}
          <button data-lock>${locked ? 'Unlock' : '🔒 Lock position'}</button>
          <button data-room>Make room around ${part.ref}</button>`,
        onClick: e => {
          if ('room' in e.target.dataset) Proposals.room([part.id]);
          if ('lock' in e.target.dataset) {
            State.locks[locked ? 'delete' : 'add'](key);
            State.stale = true;
            drawBoard(); inspect();
          }
        },
      });
    };
    const inspectGroup = () => {
      const chosen = Board.parts().filter(p => State.selection.includes(p.id));
      if (!chosen.length) return Canvas.closeBubble();
      const keys = chosen.map(p => Board.lockKey(p.id));
      const allLocked = keys.every(k => State.locks.has(k));
      Canvas.bubble({
        anchor: () => svg.querySelector(`[data-drag="${chosen[chosen.length - 1].id}"]`),
        html: `<div><h2>${chosen.length} parts selected</h2><span class="muted">${chosen.map(p => p.ref).join(', ')}</span></div>
          <button class="primary" data-room>Give these more room</button>
          <button data-lock>${allLocked ? 'Unlock these' : '🔒 Lock these'}</button>
          <button data-explain>Explain these</button>
          <p class="small muted">Or type in the chat box: your message will be about this selection.</p>`,
        onClick: e => {
          const d = e.target.dataset;
          if ('room' in d) Proposals.room(State.selection);
          if ('explain' in d) App.ask('Explain these parts');
          if ('lock' in d) {
            keys.forEach(k => State.locks[allLocked ? 'delete' : 'add'](k));
            State.stale = true;
            drawBoard(); inspectGroup();
          }
        },
      });
    };

    /* Drag on empty board to select a group of parts. */
    const point = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    let boxStart = null;
    const rectOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('[data-drag]')) return;
      boxStart = point(e);
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', e => {
      if (!boxStart) return;
      const r = rectOf(boxStart, point(e));
      let marquee = svg.querySelector('.marquee');
      if (!marquee) {
        marquee = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        marquee.setAttribute('class', 'marquee');
        svg.append(marquee);
      }
      for (const [k, v] of Object.entries({ x: r.x, y: r.y, width: r.w, height: r.h })) marquee.setAttribute(k, v);
    });
    svg.addEventListener('pointerup', e => {
      if (!boxStart) return;
      const r = rectOf(boxStart, point(e));
      boxStart = null;
      State.selection = Board.parts()
        .filter(p => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)
        .map(p => p.id);
      App.refreshContext();
      drawBoard(); inspectGroup();
    });

    const go = (n, animate = true) => {
      this.step = n;
      drawBoard(animate ? n : null);
      drawTools();
    };
    const stop = () => { clearInterval(this.timer); this.timer = null; };
    this.play = () => {
      stop();
      let n = 1;
      this.selected = null;
      Canvas.closeBubble();
      this.timer = setInterval(() => {
        go(++n);
        if (n >= LAYOUT_STEPS.length) { stop(); drawTools(); }
      }, 1500);
      go(1);
    };

    enableDrag(svg, {
      onStart: id => {
        stop();
        this.selected = id;
        State.selection = id ? [id] : [];
        App.refreshContext();
        drawBoard(); drawTools(); inspect();
        if (!id) return null;
        if (State.locks.has(Board.lockKey(id))) { toast('Locked. Unlock it to move.'); return null; }
        return Board.parts().find(p => p.id === id);
      },
      onMove: (id, x, y) => {
        const before = Board.parts().find(p => p.id === id);
        Board.move(id, x, y);
        const after = Board.parts().find(p => p.id === id);
        if (before.x === after.x && before.y === after.y) return;
        Proposals.clear();
        Gates.changed('layout');
        State.stale = true;
        drawBoard(); drawTools(); inspect();
      },
    });
    tools.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if ('play' in d) {
        if (this.timer) { stop(); drawTools(); } else this.play();
      } else if (d.step) {
        stop(); Canvas.closeBubble(); go(+d.step);
      } else if ('layers' in d) {
        layerMenu();
      } else if ('reset' in d) {
        if (State.locks.size) return toast('Unlock parts before resetting');
        Board.reset(); Gates.changed('layout'); State.stale = true;
        Canvas.closeBubble(); this.selected = null; drawBoard(); drawTools();
      } else if ('open' in d) {
        KiCad.open();
      } else if ('sync' in d) {
        KiCad.sync().then(() => { if (svg.isConnected) { drawBoard(); drawTools(); } });
      }
    });
    this.selected = null;
    if (Proposals.current) this.step = LAYOUT_STEPS.length;
    drawBoard(); drawTools();
    world.append(svg);
    return stop;
  },
};
