/* Bridge between the UI and KiCad (through server.py). */
const KiCad = {
  busy: false,
  placement() {
    return Board.parts().map(p => ({ ref: p.ref, x: p.x, y: p.y, locked: State.locks.has(Board.lockKey(p.id)) }));
  },
  async build() {
    if (this.busy) return null;
    this.busy = true;
    toast('Building the board in KiCad…', 60000);
    try {
      State.kicad = await api('/api/kicad/build', { parts: this.placement() });
      State.stale = false;
      toast(State.kicad.backup ? `Your KiCad edits were saved as ${State.kicad.backup}` : 'KiCad board built', 4000);
      return State.kicad;
    } catch (e) {
      toast(e.message, 5000);
      return null;
    } finally {
      this.busy = false;
    }
  },
  async open() {
    /* Only rebuild when the UI has newer changes, so edits made in KiCad survive. */
    if (State.stale && !await this.build()) return;
    try {
      await api('/api/kicad/open', {});
      toast('Opening KiCad… edit, save, then press Sync', 4000);
    } catch (e) { toast(e.message, 5000); }
  },
  /* Pull positions edited in KiCad back into the UI. */
  async sync() {
    try {
      const { parts } = await api('/api/kicad/read', {});
      const mine = Board.parts();
      let moved = 0;
      for (const k of parts) {
        const p = mine.find(m => m.ref === k.ref);
        if (!p || (p.ch > 0)) continue;           // channels follow the CH1 master
        if (Math.abs(p.x - k.x) > 1 || Math.abs(p.y - k.y) > 1) { Board.move(p.id, k.x, k.y); moved++; }
        State.locks[k.locked ? 'add' : 'delete'](Board.lockKey(p.id));
      }
      if (moved) Gates.changed('layout');
      toast(moved ? `Synced ${moved} moved part(s) from KiCad` : 'Already in step with KiCad');
      return moved;
    } catch (e) { toast(e.message, 5000); return 0; }
  },
  summary(r) {
    return `<h2>KiCad result</h2>
      ${r.image ? `<img class="render-shot" src="${r.image}" alt="Board rendered by KiCad">` : ''}
      <div class="row"><span>Footprints placed</span><span>${r.placed}</span></div>
      <div class="row"><span>Design rule errors</span><span class="tag ${r.errors ? 'warn' : 'ok'}">${r.errors}</span></div>
      <div class="row"><span>Connections not yet routed</span><span class="tag warn">${r.unrouted}</span></div>
      <p class="small muted">Placement and nets only. Copper still needs routing, so these files are not ready to order.</p>
      <a class="button" href="${r.zip}" download>Download Gerbers (.zip)</a>
      <a class="button" href="${r.board}" download>Download KiCad board</a>`;
  },
};
