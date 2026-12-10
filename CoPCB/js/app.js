const App = (() => {
  const $ = id => document.getElementById(id);
  const order = STAGES;
  const gate = $('gate'), context = $('context'), mask = $('mask'), homeInput = $('home-input');
  const tabs = $('tabs'), chat = $('chat');
  const input = $('chat-input'), messages = $('messages'), chips = $('chips');
  let current = null, cleanup = null;

  function go(name) {
    if (!order.includes(name)) name = 'home';
    if (cleanup) cleanup();
    current = name;
    const { world, tools } = Canvas.clear(name);
    const atHome = name === 'home';
    document.body.classList.toggle('at-home', atHome);
    if (atHome) {
      cleanup = null;
      homeInput.value = Views.brief.description;
      setTimeout(() => homeInput.focus(), 0);
    } else {
      cleanup = Views[name].mount(world, tools) || null;
      Canvas.show();
    }
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    chips.innerHTML = (atHome ? [] : Views[name].chips).map(c => `<button type="button">${c}</button>`).join('');
    history.replaceState(null, '', '#' + name);
    if (Proposals.current && Proposals.current.view !== name) Proposals.clear();
    refreshGates();
    refreshContext();
  }

  /* ---------- approval gates ---------- */
  function refreshGates() {
    tabs.querySelectorAll('button').forEach(b => {
      const v = b.dataset.view;
      b.classList.toggle('done', State.approved.has(v));
      b.classList.toggle('rejected', State.rejected.has(v));
      b.classList.toggle('pending', !!Gates.blocker(v));
    });
    if (current === 'home') { gate.innerHTML = ''; mask.classList.remove('show'); return; }

    const label = Views[current].label, blocker = Gates.blocker(current);
    const reviewable = Gates.list.includes(current);
    const ok = State.approved.has(current), no = State.rejected.has(current);
    const off = blocker ? 'disabled' : '';
    gate.innerHTML = `
      <button class="arrow" data-back title="Back">←</button>
      ${reviewable ? `
        <button class="tick ${ok ? 'on' : ''}" data-approve ${off} title="${label} is ready" aria-pressed="${ok}">✓</button>
        <button class="cross ${no ? 'on' : ''}" data-reject ${off} title="${label} is not ready" aria-pressed="${no}">✕ Not ready</button>` : ''}
      <button class="arrow" data-forward title="Next" ${order.indexOf(current) === order.length - 1 ? 'disabled' : ''}>→</button>`;

    mask.classList.toggle('show', !!blocker);
    if (blocker) {
      Canvas.closeBubble();
      mask.innerHTML = `<div class="card"><h2>${label} is pending</h2>
        <p class="muted"><b>${Views[blocker].label}</b> is marked not ready. Sort that out first.</p>
        <button class="primary" data-goto="${blocker}">← Go to ${Views[blocker].label}</button></div>`;
    }
  }
  gate.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, i = order.indexOf(current);
    if ('back' in d) go(i === 0 ? 'home' : order[i - 1]);
    else if ('forward' in d) go(order[i + 1]);
    else if ('approve' in d) {
      if (!Gates.approve(current)) toast(`Tick ${Views[Gates.missingBefore(current)[0]].label} first`);
    } else if ('reject' in d) Gates.reject(current);
  });
  mask.addEventListener('click', e => { if (e.target.dataset.goto) go(e.target.dataset.goto); });

  /* ---------- landing page ---------- */
  $('home-form').addEventListener('submit', e => {
    e.preventDefault();
    const text = homeInput.value.trim();
    if (!text) return homeInput.focus();
    const isNew = text !== Views.brief.description;
    if (isNew) {
      Gates.reset();
      Views.brief.generate(text);
    }
    go('brief');
  });

  /* ---------- what the chat is talking about ---------- */
  function refreshContext() {
    const refs = current === 'layout' ? Board.parts().filter(p => State.selection.includes(p.id)).map(p => p.ref) : [];
    context.innerHTML = refs.length ? `<span>📌 About ${refs.slice(0, 6).join(', ')}${refs.length > 6 ? ` +${refs.length - 6}` : ''}</span><button type="button" title="Clear selection">×</button>` : '';
  }
  context.addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') return;
    State.selection = [];
    go(current);
  });

  tabs.innerHTML = order.map((k, i) => `<button data-view="${k}"><span class="n">${i + 1}</span>${Views[k].label}<span class="tick">✓</span></button>`).join('');
  tabs.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) go(b.dataset.view);
  });

  /* ---------- chat dock ---------- */
  const open = () => { chat.classList.add('open'); messages.scrollTop = messages.scrollHeight; };
  const close = () => { chat.classList.remove('open'); input.blur(); };
  input.addEventListener('focus', open);
  input.addEventListener('click', open);
  $('chat-close').addEventListener('click', close);
  document.addEventListener('pointerdown', e => { if (!chat.contains(e.target)) close(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  function say(text, who = 'agent') {
    const m = document.createElement('div');
    m.className = 'msg ' + who;
    m.textContent = text;
    messages.append(m);
    messages.scrollTop = messages.scrollHeight;
  }

  /* Scripted replies: [pattern, text or function, action]. A real agent would go here. */
  const selected = () => Board.parts().filter(p => State.selection.includes(p.id));
  const script = [
    [/more room|spread|space out/i, () => {
      if (!selected().length) { go('layout'); return 'Select the parts first: drag a box around them on the board.'; }
      return Proposals.room(State.selection) ? 'Here is a proposal. Accept or reject it; nothing has moved yet.' : 'I could not find a move that works.';
    }],
    [/explain these/i, () => selected().length
      ? selected().filter((p, i, all) => all.findIndex(x => x.ref[0] === p.ref[0]) === i).map(p => `${p.ref}: ${learn(p.ref)}`).join('\n\n')
      : 'Select some parts on the board first.'],
    [/what does (\w+) do/i, m => learn(m[1].toUpperCase())],
    [/cheap|save money/i, () => Proposals.cheaper() ? 'Here is a cheaper option. Review the caveats before accepting.' : 'I found nothing cheaper that is not locked.'],
    [/kicad/i, 'Opening the board in KiCad for detailed editing.', () => { go('layout'); KiCad.open(); }],
    [/join/i, 'A manufacturer joins by adding a JSON profile to the vendors folder. See vendors/README.md.', () => go('manufacture')],
    [/who.*cheapest|manufactur|order|bid/i, 'Here are the bids. They are sample figures.', () => go('manufacture')],
    [/play|animat|replay/i, 'Playing the layout process from the first channel onwards.', () => { go('layout'); Views.layout.play(); }],
    [/polygon/i, 'The motor supply can carry about 8 A in total. A wide copper area has less resistance and spreads heat better than a track.'],
    [/fab rule|why.*rule/i, 'I picked 0.20 mm tracks and 0.30 mm drills because nothing here needs finer features, and tighter rules usually cost more.'],
    [/microcontroller|mcu|stm32/i, 'The STM32G431 has enough timers for 8 PWM lines and built-in CAN-FD.', () => go('system')],
    [/cost|price|budget/i, 'The biggest levers are the motor driver and MCU. Ask me to make it cheaper for a proposal.', () => go('bom')],
    [/stock/i, 'One part is low in the sample data: the CAN transceiver. TJA1051T/3 is the listed alternative.', () => go('bom')],
    [/ilim|r10/i, 'R10 sets the driver current limit. 32.4 kΩ gives roughly 2 A.'],
    [/hot|thermal|evaluat/i, 'Here is the thermal view. The motor drivers dominate; U5 is the hottest in this mock-up.', () => { Views.delivery.mode = 'thermal'; go('delivery'); }],
    [/gerber|export/i, 'Use "KiCad export" in the toolbar to build the board and download Gerbers.', () => go('delivery')],
    [/tidy|arrange/i, 'Restored the tidy arrangement of this sheet.', () => { SHEETS[Views.schematic.sheet].symbols = JSON.parse(Views.schematic.original)[Views.schematic.sheet].symbols; go('schematic'); }],
    [/schematic/i, 'Opening the schematic.', () => go('schematic')],
    [/layout/i, 'Opening the layout editor.', () => go('layout')],
    [/system|block|proposed/i, 'Here is the proposed system.', () => go('system')],
  ];

  function ask(text) {
    open();
    say(text, 'user');
    const hit = script.find(([re]) => re.test(text));
    setTimeout(() => {
      if (!hit) return say('This prototype only has scripted replies. Try one of the suggestions below.');
      const [re, reply, action] = hit;
      say(typeof reply === 'function' ? reply(text.match(re)) : reply);
      if (action) action();
    }, 350);
  }

  $('chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    ask(text);
  });
  chips.addEventListener('click', e => { if (e.target.tagName === 'BUTTON') ask(e.target.textContent); });

  say('Hi! Tell me what you want to build in the Brief, then approve each step. I only propose changes; you decide.');
  /* Run after this function returns, so views can safely refer to App. */
  queueMicrotask(() => go(location.hash.slice(1)));

  return { go, ask, refreshGates, refreshContext };
})();
