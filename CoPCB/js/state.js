/* Shared project state: approval gates, locks, selection and the back-end API. */
const STAGES = ['brief', 'system', 'bom', 'schematic', 'layout', 'delivery', 'manufacture'];

const State = {
  approved: new Set(),
  rejected: new Set(),       // stages marked "not ready"
  locks: new Set(),          // 'ch.U', 'U1', 'bom:0' ...
  selection: [],             // board part ids picked in the layout view
  kicad: null,               // result of the last KiCad build
  stale: true,               // placement changed since that build
};

const Gates = {
  /* Stages that need an explicit sign-off (everything before ordering). */
  list: STAGES.slice(0, -1),
  missingBefore(stage) {
    return STAGES.slice(0, STAGES.indexOf(stage)).filter(s => !State.approved.has(s));
  },
  approve(stage) {
    if (this.missingBefore(stage).length) return false;
    State.rejected.delete(stage);
    State.approved.add(stage);
    App.refreshGates();
    return true;
  },
  /* Not ready: later stages become pending, so their approvals no longer count. */
  reject(stage) {
    State.rejected.add(stage);
    STAGES.slice(STAGES.indexOf(stage)).forEach(s => State.approved.delete(s));
    App.refreshGates();
  },
  /* The earliest "not ready" stage before this one, if any. */
  blocker(stage) {
    return STAGES.slice(0, STAGES.indexOf(stage)).find(s => State.rejected.has(s)) || null;
  },
  reset() {
    State.approved.clear();
    State.rejected.clear();
  },
  /* A change reopens that stage and everything that depended on it. */
  changed(stage) {
    if (stage === 'layout' || STAGES.indexOf(stage) < STAGES.indexOf('layout')) State.stale = true;
    const reopened = STAGES.slice(STAGES.indexOf(stage)).filter(s => State.approved.delete(s));
    if (reopened.length) {
      toast(`Changed after approval: ${reopened.length} step${reopened.length > 1 ? 's' : ''} need re-approval`);
      App.refreshGates();
    }
  },
};

/* Calls the local Python server. Throws with a readable message. */
async function api(path, body) {
  let res;
  try {
    res = await fetch(path, body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Back-end not running. Start it with: python server.py');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) throw new Error((data && data.error) || 'Back-end not running. Start it with: python server.py');
  return data;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* Plain-language explanations for students. */
function learn(ref) {
  const byRef = {
    U1: 'The microcontroller: a tiny computer that runs your code and tells every other part what to do.',
    U2: 'A buck converter: turns 24 V into 5 V by switching very fast, so little energy is wasted as heat.',
    U3: 'A linear regulator: makes a clean 3.3 V from 5 V for the microcontroller. The extra voltage becomes heat.',
    U4: 'A CAN transceiver: converts the microcontroller’s signals into a noise-resistant two-wire bus.',
  };
  if (byRef[ref]) return byRef[ref];
  if (/^U[5-8]$/.test(ref)) return 'A motor driver (H-bridge): four electronic switches that let a small signal run a motor in either direction.';
  const kind = {
    C: 'A capacitor: a small local store of charge. Placed close to a chip, it supplies sudden bursts of current and smooths noise.',
    R: 'A resistor: limits current or sets a value. This kind is often how you tell a chip what limit to use.',
    L: 'An inductor: stores energy in a magnetic field. The buck converter needs it to smooth its switching.',
    J: 'A connector: where wires from the outside world attach. Put them at the board edge.',
  };
  return kind[ref[0]] || 'A component on the board.';
}
const learnBox = ref => `<details class="learn"><summary>What is this?</summary><p>${learn(ref)}</p></details>`;
