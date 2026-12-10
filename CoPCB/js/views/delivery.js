/* The DC and thermal maps are a cosmetic mock-up, not a field solver. */
Views.delivery = {
  label: 'Deliver & Evaluate',
  chips: ['Which part runs hottest?', 'Export manufacturing files', 'Back to layout'],
  mode: 'render',
  amps: 1.5,
  tilt: true,
  mount(world, tools) {
    const render = el(`<div class="render">
      <svg class="board" width="${Board.W + 40}" height="${Board.H + 40}" viewBox="-20 -20 ${Board.W + 40} ${Board.H + 40}"></svg>
      <canvas width="250" height="175"></canvas>
    </div>`);
    const svg = render.querySelector('svg'), canvas = render.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    let timer = null;

    const heat = () => {
      const img = ctx.createImageData(canvas.width, canvas.height);
      const parts = Board.parts();
      const sources = parts.filter(p => p.key === 'U').map((p, i) => [p.x, p.y, [1, 0.92, 0.95, 0.85][i], 80]);
      const reg = parts.find(p => p.id === 'U3');
      sources.push([reg.x, reg.y, 0.45, 60]);
      const stops = [[23, 48, 107], [31, 166, 160], [230, 216, 74], [232, 65, 44]];
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const bx = x * 4, by = y * 4;
          let v;
          if (this.mode === 'thermal') {
            v = sources.reduce((s, [sx, sy, p, r]) => s + p * Math.exp(-((bx - sx) ** 2 + (by - sy) ** 2) / (2 * r * r)), 0) * (this.amps / 2) ** 2;
          } else {
            const onBus = Math.exp(-((by - 365) ** 2) / 1200) + Math.exp(-((bx - 60) ** 2) / 1200) * (by > 60 && by < 380);
            v = Math.min(1, onBus) * (0.15 + bx / 1000 * 0.85) * (this.amps / 2);
          }
          const t = Math.max(0, Math.min(0.999, v)) * 3, k = Math.floor(t), f = t - k;
          const o = (y * canvas.width + x) * 4;
          for (let c = 0; c < 3; c++) img.data[o + c] = stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f;
          img.data[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    const row = (name, value, tag, text) => `<div class="row"><span>${name}</span><span>${value} <span class="tag ${tag}">${text}</span></span></div>`;
    const part = id => () => svg.querySelector(`[data-drag="${id}"]`);

    /* Result bubble pinned to the part where the worst case occurs. */
    const result = () => {
      const dc = this.mode === 'dc';
      const temp = 25 + 31 * this.amps ** 2 / 2.25;
      const drop = 38 * this.amps;
      Canvas.bubble({
        anchor: part(dc ? 'ch3.U' : 'ch0.U'),
        html: `<h2>${dc ? 'Worst voltage drop' : 'Hottest part'}</h2>
          ${dc
            ? row('U8 (CH4), far end', `${drop.toFixed(0)} mV`, drop > 60 ? 'warn' : 'ok', drop > 60 ? 'check' : 'pass')
            : row('U5 (CH1) driver', `${temp.toFixed(0)} °C`, temp > 70 ? 'warn' : 'ok', temp > 70 ? 'check' : 'pass')}
          <div class="legend"></div>
          <p class="small muted">Illustrative numbers. A real solver (FastRC) would plug in here.</p>`,
      });
    };

    const draw = () => {
      const analysing = this.mode !== 'render';
      tools.innerHTML = [['render', 'Board render'], ['dc', 'DC drop'], ['thermal', 'Thermal']]
        .map(([k, n]) => `<button data-mode="${k}" class="${k === this.mode ? 'on' : ''}">${n}</button>`).join('')
        + '<span class="sep"></span>'
        + (analysing
          ? `<span class="note small">Per motor <b id="amp">${this.amps.toFixed(1)} A</b></span><input type="range" min="0.2" max="2" step="0.1" value="${this.amps}">`
          : `<button data-tilt class="${this.tilt ? 'on' : ''}">3D tilt</button><button data-replay class="primary">▶ Replay design</button>`)
        + '<span class="sep"></span><button data-summary>Summary</button><button data-exports>KiCad export ▾</button>';
      render.classList.toggle('tilt', this.tilt && !analysing);
      canvas.style.display = analysing ? 'block' : 'none';
      Canvas.closeBubble();
      if (analysing) { heat(); result(); }
    };

    const board = (step, animate) => { svg.innerHTML = Board.render({ step, animate }); };
    this.replay = () => {
      clearInterval(timer);
      this.mode = 'render';
      let n = 1;
      board(1, 1); draw();
      timer = setInterval(() => {
        board(++n, n);
        toast(LAYOUT_STEPS[n - 1].name);
        if (n >= LAYOUT_STEPS.length) clearInterval(timer);
      }, 1500);
    };

    const summary = () => {
      const clashes = Board.clashes().size;
      Canvas.bubble({
        anchor: () => tools.querySelector('[data-summary]'),
        below: true,
        html: `<h3>Design summary</h3>
          ${row('Board size', '100 × 70 mm', 'info', '2 layer')}
          ${row('Design rules', '0.20 / 0.30 mm', 'ok', 'sample')}
          ${row('Overlaps', clashes, clashes ? 'bad' : 'ok', clashes ? 'fix' : 'clear')}`,
      });
    };
    const exportMenu = () => Canvas.bubble({
      anchor: () => tools.querySelector('[data-exports]'),
      below: true,
      html: State.kicad && !State.stale ? KiCad.summary(State.kicad) : `<h2>Build with KiCad</h2>
        <p class="small muted">Creates a real KiCad board from your placement, runs its design check and exports Gerbers.</p>
        <button class="primary" data-build>Build now</button>`,
      onClick: async e => {
        if (!('build' in e.target.dataset)) return;
        e.target.disabled = true;
        e.target.textContent = 'Building…';
        if (await KiCad.build() && tools.isConnected) exportMenu();
        else Canvas.closeBubble();
      },
    });

    tools.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.mode) { this.mode = d.mode; clearInterval(timer); board(6); draw(); }
      else if ('tilt' in d) { this.tilt = !this.tilt; draw(); }
      else if ('replay' in d) this.replay();
      else if ('summary' in d) summary();
      else if ('exports' in d) exportMenu();
    });
    tools.addEventListener('input', e => {
      this.amps = +e.target.value;
      tools.querySelector('#amp').textContent = `${this.amps.toFixed(1)} A`;
      heat(); result();
    });
    svg.addEventListener('click', e => {
      const g = e.target.closest('[data-drag]');
      if (!g) return;
      const p = Board.parts().find(x => x.id === g.dataset.drag);
      Canvas.bubble({
        anchor: part(p.id),
        html: `<h2>${p.ref}</h2><p class="muted">at ${(p.x / 10).toFixed(1)}, ${(p.y / 10).toFixed(1)} mm</p>`,
      });
    });

    board(6);
    world.append(render);
    draw();
    /* The result bubble needs the board to be positioned first. */
    requestAnimationFrame(() => Canvas.reposition());
    const settle = () => Canvas.reposition();
    render.addEventListener('transitionend', settle);
    return () => clearInterval(timer);
  },
};
