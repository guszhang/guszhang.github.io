/* Open marketplace: every profile in vendors/ bids on the same design. */
Views.manufacture = {
  label: 'Manufacture',
  chips: ['Who is cheapest?', 'How can a manufacturer join?'],
  assembly: true,
  chosen: null,
  mount(world, tools) {
    const box = el('<div class="market"><p class="muted">Collecting bids…</p></div>');
    let bids = [];

    /* The rules chosen in the Brief, as numbers. */
    const rule = id => { const r = FAB_RULES.find(x => x.id === id); return r.options[r.pick]; };
    const quote = v => {
      const qty = Views.bom.boards, c = v.capabilities, p = v.pricing;
      const problems = [];
      if (parseInt(rule('layers')[0], 10) > c.maxLayers) problems.push(`at most ${c.maxLayers} layers`);
      if (parseFloat(rule('track')[0]) < c.minTrack) problems.push(`tracks no finer than ${c.minTrack} mm`);
      if (parseFloat(rule('drill')[0]) < c.minDrill) problems.push(`drills no smaller than ${c.minDrill} mm`);
      if (parseInt(rule('copper')[0], 10) > c.maxCopper) problems.push(`copper up to ${c.maxCopper} oz`);
      if (this.assembly && p.assemblyPerBoard === undefined) problems.push('does not assemble boards');
      const factor = FAB_RULES.reduce((f, r) => f * r.options[r.pick][1], 1);
      const total = p.setup + p.perBoard * factor * qty + p.shipping
        + (this.assembly && p.assemblyPerBoard !== undefined ? p.assemblySetup + p.assemblyPerBoard * qty : 0);
      return { ...v, problems, total, qty };
    };

    const draw = () => {
      tools.innerHTML = '<span class="note">Boards</span>'
        + [1, 10, 100].map(n => `<button data-n="${n}" class="${n === Views.bom.boards ? 'on' : ''}">${n}</button>`).join('')
        + `<span class="sep"></span><button data-assembly class="${this.assembly ? 'on' : ''}">With assembly</button>`;
      const quotes = bids.map(quote).sort((a, b) => (a.problems.length > 0) - (b.problems.length > 0) || a.total - b.total);
      const able = quotes.filter(q => !q.problems.length);
      const fastest = Math.min(...able.map(q => q.leadDays));
      box.innerHTML = `
        <div><h2>Bids for your board</h2><p class="muted">100 × 70 mm · ${rule('layers')[0]} · ${rule('track')[0]} tracks. Component cost is not included.</p></div>
        <div class="bids">
          ${quotes.map((q, i) => `
            <div class="card bid ${q.problems.length ? 'off' : ''} ${this.chosen === q.id ? 'chosen' : ''}">
              <div class="q-head"><b>${esc(q.name)}</b>${q.default ? '<span class="tag info">default</span>' : ''}</div>
              <span class="muted small">${esc(q.note)}</span>
              ${q.problems.length
                ? `<p class="small"><span class="tag bad">can’t make this</span><br>${q.problems.join(', ')}</p>`
                : `<div class="price">$${q.total.toFixed(0)}<small> for ${q.qty}</small></div>
                   <div>${q.leadDays} days
                     ${i === 0 ? '<span class="tag ok">cheapest</span>' : ''}
                     ${q.leadDays === fastest ? '<span class="tag ok">fastest</span>' : ''}</div>`}
              <button data-vendor="${esc(q.id)}" ${q.problems.length ? 'disabled' : ''}>Choose</button>
            </div>`).join('')}
          <div class="card bid join"><b>Are you a manufacturer?</b>
            <span class="muted small">Join by adding a short profile of what you can make and what you charge.</span>
            <code>vendors/your-company.json</code></div>
        </div>
        <p class="muted small">All prices are sample data. No order is ever sent from this prototype.</p>`;
    };

    const order = id => {
      const q = quote(bids.find(b => b.id === id));
      const missing = Gates.missingBefore('manufacture');
      Canvas.bubble({
        anchor: () => box.querySelector(`[data-vendor="${id}"]`),
        html: `<h2>${esc(q.name)}</h2>
          <div class="row"><span>Boards</span><span>${q.qty}</span></div>
          <div class="row"><span>Estimated total</span><span>$${q.total.toFixed(2)}</span></div>
          <div class="row"><span>Delivery</span><span>${q.leadDays} days</span></div>
          ${missing.length
            ? `<p class="small"><span class="tag warn">not ready</span> Approve first: ${missing.map(s => Views[s].label).join(', ')}.</p>
               <button data-goto="${missing[0]}">Go to ${Views[missing[0]].label} →</button>`
            : '<button class="primary" data-order>Place order (demo)</button>'}`,
        onClick: e => {
          if (e.target.dataset.goto) App.go(e.target.dataset.goto);
          if ('order' in e.target.dataset) toast('Demo only: no order was sent');
        },
      });
    };

    tools.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.n) Views.bom.boards = +b.dataset.n;
      else if ('assembly' in b.dataset) this.assembly = !this.assembly;
      Canvas.closeBubble();
      draw();
    });
    box.addEventListener('click', e => {
      const id = e.target.dataset.vendor;
      if (!id) return;
      this.chosen = id;
      draw();
      order(id);
    });

    world.append(box);
    api('/api/vendors').then(v => {
      bids = v;
      if (box.isConnected) { draw(); Canvas.fit(); }
    }).catch(e => { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; });
  },
};
