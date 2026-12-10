/* All content here is made-up sample data for the UI prototype.
   Prices and stock levels are illustrative, not live supplier data. */

/* Shown before the user generates their own sheet. Same shape the back-end returns. */
const DEFAULT_SHEET = {
  title: 'Motor controller', intro: 'The agent asks only what changes the design. ★ marks the recommended answer.',
  questions: [
    { id: 'motors', title: 'What does the board drive?', why: 'Sets the driver chip family.', recommended: 0, multi: false,
      learn: 'A motor driver is a set of electronic switches that let a small signal control a large current.',
      options: ['4 × brushed DC', '2 × stepper', '1 × brushless'] },
    { id: 'current', title: 'Continuous current per motor?', why: 'Drives copper width, heat and connector rating.', recommended: 1, multi: false,
      learn: 'Look for the rated current on the motor datasheet. More current means more heat.',
      options: ['Up to 1 A', 'About 2 A', '5 A or more'] },
    { id: 'supply', title: 'Input supply?', why: 'Decides the regulator and capacitor voltage ratings.', recommended: 1, multi: false,
      learn: 'Chips need a steady low voltage. A regulator makes it from your higher supply.',
      options: ['12 V', '24 V', '48 V'] },
    { id: 'host', title: 'How will you control it?', why: 'Selects connectors and transceivers.', recommended: 0, multi: true,
      learn: 'USB is easiest for a laptop. CAN is a rugged bus used in cars and robots.',
      options: ['USB-C', 'CAN bus', 'Wi-Fi'] },
  ],
};

/* Fab rules the agent chooses for the user; cost factor applies to bare PCB price. */
const FAB_RULES = [
  { id: 'layers', title: 'Layer count', options: [['2 layers', 1], ['4 layers', 1.9]], pick: 0 },
  { id: 'track', title: 'Minimum track / gap', options: [['0.20 mm', 1], ['0.127 mm', 1.15], ['0.09 mm', 1.6]], pick: 0 },
  { id: 'drill', title: 'Minimum drill', options: [['0.30 mm', 1], ['0.20 mm', 1.3], ['0.15 mm', 1.8]], pick: 0 },
  { id: 'copper', title: 'Outer copper weight', options: [['1 oz', 1], ['2 oz', 1.45]], pick: 0 },
];

const PLAIN = {
  in: 'Where power comes in. It protects the board if you connect the supply backwards.',
  buck: 'Steps 24 V down to 5 V efficiently.',
  ldo: 'Steps 5 V down to a very steady 3.3 V.',
  usb: 'Plug in your laptop here to load code.',
  mcu: 'The brain: a small computer running your program.',
  can: 'Lets the board chat with other boards over two wires.',
  motor: 'One electronic switch box per motor. All four are copies, so you only need to understand one.',
};

const BLOCKS = [
  { id: 'in', name: '24 V Input', sub: 'Fuse + reverse polarity', x: 40, y: 60, w: 180, h: 70,
    why: 'Protects against swapped supply leads.', parts: 'J1, F1, Q1', sheet: 'power' },
  { id: 'buck', name: 'Buck 5 V', sub: 'TPS54202 · 2 A', x: 290, y: 60, w: 180, h: 70,
    why: '28 V input rating, cheap and well stocked.', parts: 'U2, L1, C1–C3', sheet: 'power' },
  { id: 'ldo', name: 'LDO 3.3 V', sub: 'AMS1117-3.3', x: 540, y: 60, w: 180, h: 70,
    why: 'Quiet rail for the microcontroller.', parts: 'U3, C4, C5', sheet: 'power' },
  { id: 'usb', name: 'USB-C', sub: 'Config + firmware', x: 290, y: 220, w: 180, h: 70,
    why: 'DFU flashing with no extra programmer.', parts: 'J2', sheet: 'mcu' },
  { id: 'mcu', name: 'MCU', sub: 'STM32G431CB', x: 540, y: 200, w: 180, h: 110,
    why: 'Enough timers for 8 PWM lines, with built-in CAN-FD.', parts: 'U1', sheet: 'mcu' },
  { id: 'can', name: 'CAN Transceiver', sub: 'SN65HVD230', x: 790, y: 220, w: 180, h: 70,
    why: '3.3 V part, so no level shifting.', parts: 'U4, J3', sheet: 'mcu' },
  ...[0, 1, 2, 3].map(i => ({
    id: 'm' + i, name: `Motor CH${i + 1}`, sub: 'DRV8871 · 2 A limit', x: 160 + i * 210, y: 420, w: 180, h: 80,
    why: 'Integrated H-bridge with current limit. All four channels are identical.',
    parts: `U${5 + i}, C${10 + i * 2}–C${11 + i * 2}, R${10 + i}, J${4 + i}`, sheet: 'motor',
  })),
];

const LINKS = [
  { kind: 'power', d: 'M220 95 H290', label: '24 V', lx: 255, ly: 85 },
  { kind: 'power', d: 'M470 95 H540', label: '5 V', lx: 505, ly: 85 },
  { kind: 'power', d: 'M630 130 V200', label: '3.3 V', lx: 658, ly: 170 },
  { kind: 'power', d: 'M130 130 V380 H880', label: 'VM 24 V · up to 8 A', lx: 215, ly: 370 },
  ...[0, 1, 2, 3].map(i => ({ kind: 'power', d: `M${220 + i * 210} 380 V420` })),
  { kind: 'signal', d: 'M470 255 H540', label: 'USB', lx: 505, ly: 245 },
  { kind: 'signal', d: 'M720 255 H790', label: 'CAN', lx: 755, ly: 245 },
  ...[0, 1, 2, 3].map(i => ({ kind: 'signal', d: `M${582 + i * 32} 310 V${340 + i * 8} H${280 + i * 210} V420` })),
  { kind: 'signal', d: 'M790 352', label: '8 × PWM', lx: 760, ly: 332 },
];

const BOM = [
  { refs: 'U1', qty: 1, role: 'Microcontroller', stock: 18400,
    alts: [['STM32G431CBT6', 2.84], ['STM32F103C8T6', 1.62], ['GD32F303CBT6', 1.35]] },
  { refs: 'U5–U8', qty: 4, role: 'Motor driver', stock: 9200,
    alts: [['DRV8871DDAR', 1.18], ['TB67H451AFNG', 0.74], ['DRV8874PWPR', 1.95]] },
  { refs: 'U2', qty: 1, role: 'Buck regulator', stock: 52000, alts: [['TPS54202DDCR', 0.31], ['MP2338GTL', 0.27]] },
  { refs: 'U3', qty: 1, role: '3.3 V LDO', stock: 210000, alts: [['AMS1117-3.3', 0.09], ['AP2112K-3.3', 0.14]] },
  { refs: 'U4', qty: 1, role: 'CAN transceiver', stock: 640, alts: [['SN65HVD230DR', 0.72], ['TJA1051T/3', 0.55]] },
  { refs: 'L1', qty: 1, role: '15 µH inductor', stock: 33000, alts: [['SWPA6045S150MT', 0.11]] },
  { refs: 'C10,12,14,16', qty: 4, role: '100 µF 50 V bulk cap', stock: 14800, alts: [['EEEFK1H101P', 0.26]] },
  { refs: 'C1–C5, C11…', qty: 11, role: 'MLCC assortment', stock: 900000, alts: [['0603 X7R kit', 0.012]] },
  { refs: 'R1–R3, R10–R13', qty: 7, role: '0603 resistors', stock: 1200000, alts: [['0603 1% kit', 0.003]] },
  { refs: 'J4–J7', qty: 4, role: 'Motor terminal 2P', stock: 7600, alts: [['KF301-5.0-2P', 0.13]] },
  { refs: 'J1', qty: 1, role: 'Power terminal', stock: 5100, alts: [['KF7.62-2P', 0.22]] },
  { refs: 'J2', qty: 1, role: 'USB-C receptacle', stock: 88000, alts: [['TYPE-C-31-M-12', 0.17]] },
  { refs: 'J3', qty: 1, role: 'CAN header', stock: 41000, alts: [['B3B-XH-A', 0.06]] },
];

/* Schematic sheets. Pins listed as [name, netFlag?]. */
const SHEETS = {
  motor: { name: 'Motor channel ×4', symbols: [
    { id: 'U5', type: 'ic', value: 'DRV8871', x: 380, y: 150, w: 150,
      left: [['IN1', 'M1_IN1'], ['IN2', 'M1_IN2'], ['ILIM'], ['GND', 'GND']],
      right: [['VM'], ['OUT1'], ['OUT2'], ['PGND', 'GND']] },
    { id: 'R10', type: 'res', value: '32.4 kΩ', x: 250, y: 330, bottom: 'GND' },
    { id: 'C10', type: 'cap', value: '100 µF 50 V', x: 660, y: 70, top: '+24V', bottom: 'GND' },
    { id: 'C11', type: 'cap', value: '100 nF', x: 780, y: 70, top: '+24V', bottom: 'GND' },
    { id: 'J4', type: 'ic', value: 'Motor 1', x: 720, y: 210, w: 90, left: [['1'], ['2']], right: [] },
  ], wires: [['U5.ILIM', 'R10.a'], ['U5.OUT1', 'J4.1'], ['U5.OUT2', 'J4.2'], ['U5.VM', 'C10.a'], ['C10.a', 'C11.a']] },

  power: { name: 'Power', symbols: [
    { id: 'J1', type: 'ic', value: '24 V in', x: 80, y: 150, w: 90, left: [], right: [['+', '+24V'], ['−', 'GND']] },
    { id: 'U2', type: 'ic', value: 'TPS54202', x: 330, y: 130, w: 140,
      left: [['VIN', '+24V'], ['EN', '+24V'], ['GND', 'GND']], right: [['SW'], ['BOOT'], ['FB']] },
    { id: 'L1', type: 'res', value: '15 µH', x: 580, y: 140, bottom: '+5V' },
    { id: 'C3', type: 'cap', value: '22 µF', x: 690, y: 150, top: '+5V', bottom: 'GND' },
    { id: 'U3', type: 'ic', value: 'AMS1117-3.3', x: 420, y: 350, w: 140,
      left: [['IN', '+5V'], ['GND', 'GND']], right: [['OUT']] },
    { id: 'C5', type: 'cap', value: '10 µF', x: 680, y: 340, top: '+3V3', bottom: 'GND' },
  ], wires: [['U2.SW', 'L1.a'], ['U3.OUT', 'C5.a']] },

  mcu: { name: 'MCU & comms', symbols: [
    { id: 'U1', type: 'ic', value: 'STM32G431CB', x: 360, y: 80, w: 180,
      left: [['VDD', '+3V3'], ['USB_DP'], ['USB_DM'], ['NRST'], ['GND', 'GND']],
      right: [['CAN_TX'], ['CAN_RX'], ['PA8', 'M1_IN1'], ['PA9', 'M1_IN2'], ['PB4', 'M2_IN1'], ['PB5', 'M2_IN2'], ['PB6', 'M3_IN1'], ['PB7', 'M3_IN2']] },
    { id: 'J2', type: 'ic', value: 'USB-C', x: 90, y: 100, w: 100, left: [], right: [['D+'], ['D−'], ['GND', 'GND']] },
    { id: 'U4', type: 'ic', value: 'SN65HVD230', x: 720, y: 80, w: 140,
      left: [['TXD'], ['RXD'], ['VCC', '+3V3']], right: [['CANH'], ['CANL']] },
    { id: 'J3', type: 'ic', value: 'CAN bus', x: 980, y: 90, w: 90, left: [['H'], ['L']], right: [] },
  ], wires: [['J2.D+', 'U1.USB_DP'], ['J2.D−', 'U1.USB_DM'], ['U1.CAN_TX', 'U4.TXD'], ['U1.CAN_RX', 'U4.RXD'], ['U4.CANH', 'J3.H'], ['U4.CANL', 'J3.L']] },
};

const LAYOUT_STEPS = [
  { name: 'Group placement', note: 'Optimise one motor channel by itself.' },
  { name: 'Replicate groups', note: 'Copy the channel ×4 and place the other blocks.' },
  { name: 'Local routing', note: 'Short top-layer links, no vias.' },
  { name: 'Power polygons', note: 'High-current paths as copper areas.' },
  { name: 'Signal routing', note: 'Remaining nets, vias where needed.' },
  { name: 'Pour & silkscreen', note: 'Ground fill and labels.' },
];
