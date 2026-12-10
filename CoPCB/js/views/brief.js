/* The question sheet is data: whatever the back-end returns is rendered here. */
Views.brief = {
  label: 'Brief',
  chips: ['Why these fab rules?', 'Show the proposed system'],
  description: '',          // typed on the landing page
  sheet: null,              // { title, intro, questions: [...] }
  source: null,             // 'claude' | 'sample'
  note: '',
  answers: {},              // question id -> array of option indexes
  loading: false,
  redraw: null,             // set while the view is on screen
  mount(world) {
    const box = el('<div class="brief"></div>');
    if (!this.sheet) this.useSheet(DEFAULT_SHEET, null);

    const draw = () => {
      const factor = FAB_RULES.reduce((f, r) => f * r.options[r.pick][1], 1);
      const s = this.sheet;
      const badge = this.source === 'claude' ? '<span class="tag ok">written by Claude</span>'
        : this.source === 'sample' ? '<span class="tag warn">sample generator</span>'
          : '<span class="tag info">example</span>';
      box.innerHTML = `
        ${this.description ? `
        <div class="wide card q-head">
          <div><span class="muted small">Your idea</span><br><b>${esc(this.description)}</b>
            ${this.note ? `<br><span class="muted small">${esc(this.note)}</span>` : ''}</div>
          <button data-home>Change</button>
        </div>` : ''}
        ${this.loading ? '<p class="wide muted">Writing your question sheet…</p>' : ''}
        <div class="wide q-head"><div><h2>${esc(s.title)}</h2><p class="muted">${esc(s.intro)}</p></div>${badge}</div>
        ${s.questions.map(q => `
          <div class="card q">
            <b>${esc(q.title)}</b>
            <span class="muted small">${esc(q.why)}${q.multi ? ' Pick any that apply.' : ''}</span>
            <div class="opts">${q.options.map((o, i) => `<button data-q="${esc(q.id)}" data-i="${i}" class="${this.answers[q.id].includes(i) ? 'on' : ''}">${esc(o)}${i === q.recommended ? ' <span title="Recommended">★</span>' : ''}</button>`).join('')}</div>
            <details class="learn" data-learn><summary>New to this?</summary><p>${esc(q.learn)}</p></details>
          </div>`).join('')}
        <div class="card q wide">
          <div class="q-head"><h3 style="margin:0">Manufacturing rules · chosen for you</h3>
            <span class="tag ${factor > 1.01 ? 'warn' : 'ok'}">bare PCB cost × ${factor.toFixed(2)}</span></div>
          <p class="muted small">These depend on what the factory can make. The defaults are the cheapest, so you can leave them.</p>
          ${FAB_RULES.map(r => `
            <div class="row"><span>${r.title}</span>
              <span class="opts">${r.options.map((o, i) => `<button data-r="${r.id}" data-i="${i}" class="${i === r.pick ? 'on' : ''}">${o[0]}</button>`).join('')}</span></div>`).join('')}
        </div>
        ${this.source ? '<p class="wide muted small">Note: the later tabs still show the quad motor controller example, whatever you describe here.</p>' : ''}`;
    };

    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if ('home' in b.dataset) return App.go('home');
      if (b.dataset.q) {
        const q = this.sheet.questions.find(x => x.id === b.dataset.q), i = +b.dataset.i, a = this.answers[q.id];
        this.answers[q.id] = !q.multi ? [i] : a.includes(i) ? a.filter(x => x !== i) : [...a, i];
      } else if (b.dataset.r) {
        FAB_RULES.find(r => r.id === b.dataset.r).pick = +b.dataset.i;
      }
      Gates.changed('brief');
      draw();
    });
    draw();
    world.append(box);
    this.redraw = () => { if (box.isConnected) { draw(); Canvas.fit(); } };
  },
  async generate(description) {
    this.description = description;
    this.note = '';
    this.loading = true;
    try {
      const r = await api('/api/brief', { description });
      if (description !== this.description) return;     // a newer idea replaced this one
      this.useSheet(r.sheet, r.source);
      this.note = r.note ? r.note + ' Showing sample questions instead.' : '';
    } catch (e) {
      if (description !== this.description) return;
      this.note = e.message;
    }
    this.loading = false;
    if (this.redraw) this.redraw();
  },
  useSheet(sheet, source) {
    this.sheet = sheet;
    this.source = source;
    this.answers = Object.fromEntries(sheet.questions.map(q =>
      [q.id, [Math.max(0, Math.min(q.options.length - 1, q.recommended))]]));
  },
};
