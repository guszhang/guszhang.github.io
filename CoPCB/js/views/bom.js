Views.bom = {
  label: 'BOM & Budget',
  chips: ['Make it cheaper', 'Any stock risks?', 'Open the schematic'],
  boards: 10,
  choice: {},
  mount(world, tools) {
    const box = el('<div class="bom"></div>');
    let rows = [];

    const draw = () => {
      const discount = this.boards >= 100 ? 0.78 : this.boards >= 10 ? 0.9 : 1;
      rows = BOM.map((p, i) => {
        const [mpn, price] = p.alts[this.choice[i] || 0];
        return { ...p, i, mpn, unit: price * discount, ext: price * discount * p.qty };
      });
      const partsCost = rows.reduce((s, r) => s + r.ext, 0);
      const fabFactor = FAB_RULES.reduce((f, r) => f * r.options[r.pick][1], 1);
      const pcb = (this.boards >= 100 ? 1.1 : this.boards >= 10 ? 1.8 : 6) * fabFactor;
      const assembly = 25 / this.boards + 1.4;
      const total = partsCost + pcb + assembly;
      const low = rows.filter(r => r.stock < 1000);

      tools.innerHTML = '<span class="note">Boards</span>'
        + [1, 10, 100].map(n => `<button data-n="${n}" class="${n === this.boards ? 'on' : ''}">${n}</button>`).join('')
        + '<span class="sep"></span><span class="note muted small">Click a row to compare parts · sample prices and stock</span>';

      box.innerHTML = `
        <div class="stats">
          <div class="card stat"><span class="muted">Cost per board</span><b>$${total.toFixed(2)}</b></div>
          <div class="card stat"><span class="muted">Batch of ${this.boards}</span><b>$${(total * this.boards).toFixed(0)}</b></div>
          <div class="card stat"><span class="muted">Stock warnings</span><b style="color:var(--${low.length ? 'warn' : 'accent'})">${low.length}</b></div>
          <div class="card small">
            ${[['Components', partsCost], ['Bare PCB', pcb], ['Assembly', assembly]].map(([n, v]) =>
              `<div class="row" style="border:0;padding:0"><span>${n}</span><span>$${v.toFixed(2)}</span></div><div class="bar"><i style="width:${v / total * 100}%"></i></div>`).join('')}
          </div>
        </div>
        <div class="card">
          <table>
            <tr><th>Refs</th><th>Function</th><th>Part</th><th>Stock</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Ext.</th></tr>
            ${rows.map(r => `<tr data-i="${r.i}" class="${Proposals.current && (Proposals.current.rows || []).includes(r.i) ? 'proposed' : ''}">
              <td>${r.refs}</td><td>${r.role}</td>
              <td class="part">${State.locks.has('bom:' + r.i) ? '🔒 ' : ''}${r.mpn}${r.alts.length > 1 ? ` <span class="tag info">${r.alts.length} options</span>` : ''}</td>
              <td><span class="tag ${r.stock < 1000 ? 'warn' : 'ok'}">${r.stock.toLocaleString()}</span></td>
              <td class="num">${r.qty}</td><td class="num">$${r.unit.toFixed(3)}</td><td class="num">$${r.ext.toFixed(2)}</td></tr>`).join('')}
          </table>
        </div>`;
    };

    const open = i => {
      const r = rows[i], picked = this.choice[i] || 0, locked = State.locks.has('bom:' + i);
      Canvas.bubble({
        anchor: () => box.querySelector(`tr[data-i="${i}"] .part`),
        html: `<div><h2>${r.role}</h2><span class="muted">${r.refs} · qty ${r.qty}</span></div>
          <div><h3>${r.alts.length > 1 ? 'Alternatives' : 'Part'}</h3>
            ${r.alts.map((a, j) => `<button class="alt ${j === picked ? 'on' : ''}" data-alt="${j}" ${locked ? 'disabled' : ''}><span>${a[0]}</span><span>$${a[1]}</span></button>`).join('')}</div>
          ${r.stock < 1000 ? '<p class="small"><span class="tag warn">low stock</span> Consider an alternative.</p>' : ''}
          ${learnBox(r.refs.match(/^[A-Z]\d+/)[0])}
          <button data-lock>${locked ? 'Unlock this part' : '🔒 Lock this choice'}</button>`,
        onClick: e => {
          if ('lock' in e.target.dataset) {
            State.locks[locked ? 'delete' : 'add']('bom:' + i);
          } else {
            const b = e.target.closest('[data-alt]');
            if (!b) return;
            this.choice[i] = +b.dataset.alt;
            Proposals.clear();
            Gates.changed('bom');
          }
          draw();
          open(i);
        },
      });
    };

    box.addEventListener('click', e => {
      const tr = e.target.closest('tr[data-i]');
      if (tr) open(+tr.dataset.i);
    });
    tools.addEventListener('click', e => {
      if (e.target.dataset.n) { this.boards = +e.target.dataset.n; Canvas.closeBubble(); draw(); }
    });
    draw();
    world.append(box);
  },
};
