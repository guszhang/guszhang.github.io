Views.system = {
  label: 'System',
  chips: ['Why this microcontroller?', 'Add an encoder input per motor', 'Show me the cost'],
  mount(world, tools) {
    const svg = el('<svg width="1030" height="540" viewBox="0 0 1030 540"></svg>');
    let selected = null;

    const draw = () => {
      svg.innerHTML =
        LINKS.map(l => `<path class="link ${l.kind}" d="${l.d}"/>${l.label ? `<text class="link-label" x="${l.lx}" y="${l.ly}">${l.label}</text>` : ''}`).join('') +
        BLOCKS.map(b => `<g class="block ${b.id === selected ? 'sel' : ''}" data-id="${b.id}">
          <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12"/>
          <text x="${b.x + b.w / 2}" y="${b.y + b.h / 2 - 4}">${b.name}</text>
          <text class="sub" x="${b.x + b.w / 2}" y="${b.y + b.h / 2 + 16}">${b.sub}</text></g>`).join('');
    };

    svg.addEventListener('click', e => {
      const g = e.target.closest('.block');
      selected = g ? g.dataset.id : null;
      draw();
      if (!selected) return;
      const b = BLOCKS.find(x => x.id === selected);
      Canvas.bubble({
        anchor: () => svg.querySelector(`[data-id="${b.id}"]`),
        html: `<div><h2>${b.name}</h2><span class="muted">${b.sub}</span></div>
          <div><h3>In plain words</h3><p>${PLAIN[b.id] || PLAIN.motor}</p></div>
          <div><h3>Why this choice</h3><p>${b.why}</p></div>
          <div><h3>Parts</h3><p>${b.parts}</p></div>
          <button data-sheet="${b.sheet}">Open schematic sheet →</button>
          <button data-bom>Compare alternatives in BOM →</button>`,
        onClick: ev => {
          if (ev.target.dataset.sheet) { Views.schematic.sheet = ev.target.dataset.sheet; App.go('schematic'); }
          if ('bom' in ev.target.dataset) App.go('bom');
        },
      });
    });

    tools.innerHTML = '<span class="note">Click a block for details</span><span class="tag warn">━ power</span><span class="tag info">┅ signal</span>';
    draw();
    world.append(svg);
  },
};
