/* ==========================================================================
   TOLL MASTER — The Smart Toll Puzzle
   --------------------------------------------------------------------------
   Data structures demonstrated in this file:
     • Queue (FIFO)   — the arriving vehicle line, vehicles leave front first.
     • Stack (LIFO)   — undo history, each GO pushes a full state snapshot.
     • Greedy planner — fills every round with the best legal load to reach the
                        minimum number of rounds ("par").

   Rules
     Gate capacity .......... 2 units / round
     Small car .............. 1 unit  · 1 pass
     Long truck ............. 2 units · 2 passes (parks in the waiting bay
                              between the two passes)
     Legal rounds ........... [2 cars] or [1 truck]
     FIFO ................... a vehicle may only be loaded when every vehicle
                              ahead of it in the queue has already loaded.
   ========================================================================== */

'use strict';

/* ------------------------------------------------------------------ config */

const GATE_CAPACITY = 2;

const VEHICLE = {
  small: { size: 1, passes: 1, label: 'Car' },
  long: { size: 2, passes: 2, label: 'Truck' },
};

/** Cartoon paint jobs, cycled per vehicle. */
const PALETTE = [
  '#ef476f', '#ffb703', '#06d6a0', '#118ab2',
  '#8338ec', '#fb5607', '#2ec4b6', '#e63946',
  '#3d9bf3', '#f45d9d', '#8ac926', '#f9a03f',
];

/* ------------------------------------------------------- Vehicle (model) */

class Vehicle {
  /**
   * @param {object} spec
   * @param {string} spec.id      unique id
   * @param {'small'|'long'} spec.type
   * @param {string} spec.color   css colour
   * @param {number} [spec.passesDone] restored progress (used by undo)
   */
  constructor({ id, type, color, passesDone = 0 }) {
    this.id = id;
    this.type = type;
    this.color = color;
    this.size = VEHICLE[type].size;      // gate units consumed per pass
    this.passesNeeded = VEHICLE[type].passes;
    this.passesDone = passesDone;
  }

  get passesLeft() { return this.passesNeeded - this.passesDone; }
  get done() { return this.passesLeft <= 0; }

  /** Plain object snapshot so the undo stack never shares live references. */
  serialize() {
    return { id: this.id, type: this.type, color: this.color, passesDone: this.passesDone };
  }
}

/* ------------------------------------------------------------ Queue (FIFO) */

class Queue {
  /** @param {Vehicle[]} items front-first */
  constructor(items = []) {
    this.items = items.slice();
  }

  get size() { return this.items.length; }
  get isEmpty() { return this.items.length === 0; }
  get front() { return this.items[0] ?? null; }

  /** Add to the back of the line. */
  enqueue(vehicle) {
    this.items.push(vehicle);
    return vehicle;
  }

  /** Remove and return the front vehicle. */
  dequeue() {
    return this.items.shift() ?? null;
  }

  peek(index = 0) { return this.items[index] ?? null; }

  /** Remove one vehicle by id (used when it passes or parks). */
  removeById(id) {
    const index = this.items.findIndex((v) => v.id === id);
    if (index === -1) return null;
    return this.items.splice(index, 1)[0];
  }

  indexOf(id) { return this.items.findIndex((v) => v.id === id); }

  toArray() { return this.items.slice(); }
}

/* ------------------------------------------------------------- Stack (LIFO) */

class Stack {
  constructor() { this.items = []; }

  get size() { return this.items.length; }
  get isEmpty() { return this.items.length === 0; }

  push(value) { this.items.push(value); }
  pop() { return this.items.pop() ?? null; }
  peek() { return this.items[this.items.length - 1] ?? null; }
  clear() { this.items.length = 0; }
}

/* ------------------------------------------------------- Greedy round planner */

/**
 * Plans the minimum possible number of rounds for a vehicle line.
 *
 * Greedy rule: at every round take as many units from the queue front as the
 * gate allows (2 cars, or 1 truck). When the queue front cannot fill the gate
 * and parked trucks are waiting, serve a parked truck instead so the round is
 * never half wasted. A truck that still owes a pass is parked rather than
 * dropped, exactly like the human player's options.
 */
class GreedySolver {
  /** @param {string[]} types queue order, front first */
  static plan(types) {
    const queue = types.map((type) => ({
      type,
      size: VEHICLE[type].size,
      passesLeft: VEHICLE[type].passes,
    }));
    return this.simulate(queue);
  }

  /** @returns {number} round count of the greedy plan */
  static simulate(queue) {
    const waiting = [];           // parked trucks (FIFO)
    let rounds = 0;
    let guard = 0;

    while ((queue.length || waiting.length) && guard++ < 1000) {
      rounds++;

      const frontFill = this.fillFromFront(queue);

      // Half-full front? A parked truck uses the whole gate — do that instead.
      if (waiting.length && frontFill < GATE_CAPACITY) {
        const truck = waiting.shift();
        truck.passesLeft -= 1;
        if (truck.passesLeft > 0) waiting.push(truck);
        continue;
      }

      // Otherwise load the maximum legal prefix of the queue.
      let used = 0;
      while (queue.length && used + queue[0].size <= GATE_CAPACITY) {
        const vehicle = queue.shift();
        used += vehicle.size;
        vehicle.passesLeft -= 1;
        if (vehicle.passesLeft > 0) waiting.push(vehicle);
      }
    }
    return rounds;
  }

  /** How many units the queue front can fill this round (2 cars / 1 truck). */
  static fillFromFront(queue) {
    let used = 0;
    for (const vehicle of queue) {
      if (used + vehicle.size > GATE_CAPACITY) break;
      used += vehicle.size;
    }
    return used;
  }
}

/* --------------------------------------------------------------- Levels */

const LEVELS = [
  {
    id: 1,
    name: 'Basic',
    tip: 'Two cars share the gate. A truck needs a whole round to itself.',
    types: ['small', 'small', 'small', 'long', 'small', 'small'],
  },
  {
    id: 2,
    name: 'Strategy',
    tip: 'Long trucks split around the queue — park them and keep the gate full.',
    types: ['small', 'small', 'long', 'small', 'small', 'small', 'long', 'small'],
  },
  {
    id: 3,
    name: 'Advanced',
    tip: 'Heavy traffic: juggle the waiting bay, filler cars and your undo stack.',
    types: [
      'long', 'small', 'small', 'long', 'small', 'long',
      'small', 'small', 'long', 'small', 'small', 'small',
    ],
  },
];

/* ------------------------------------------------------------- TollGame */

class TollGame {
  constructor(level) {
    this.level = level;
    this.par = GreedySolver.plan(level.types);
    this.reset();
  }

  /** Rebuild a fresh game state for the current level. */
  reset() {
    const vehicles = this.level.types.map((type, index) => new Vehicle({
      id: `v${this.level.id}-${index}`,
      type,
      color: PALETTE[index % PALETTE.length],
    }));

    this.queue = new Queue(vehicles);
    this.waiting = [];                    // parked long trucks
    this.selected = new Set();            // vehicle ids loaded for this round
    this.undoStack = new Stack();
    this.round = 0;
    this.finished = false;
  }

  /* ------------------------------- queries ------------------------------- */

  allVehicles() { return [...this.queue.toArray(), ...this.waiting]; }

  vehicleById(id) {
    return this.queue.items.find((v) => v.id === id)
      || this.waiting.find((v) => v.id === id)
      || null;
  }

  isSelected(id) { return this.selected.has(id); }

  /** Selected vehicles in gateway order: queue order first, then the bay. */
  selectedVehicles() {
    const picked = [];
    this.queue.items.forEach((v) => { if (this.selected.has(v.id)) picked.push(v); });
    this.waiting.forEach((v) => { if (this.selected.has(v.id)) picked.push(v); });
    return picked;
  }

  selectedUnits() {
    return this.selectedVehicles().reduce((units, v) => units + v.size, 0);
  }

  passesLeftTotal() {
    return this.allVehicles().reduce((total, v) => total + v.passesLeft, 0);
  }

  remainingCount() { return this.allVehicles().length; }

  /**
   * Can this vehicle be loaded into the current round?
   * @returns {{ok: boolean, message?: string}}
   */
  canSelect(vehicle) {
    const used = this.selectedUnits();
    const free = GATE_CAPACITY - used;

    if (this.finished) return { ok: false, message: 'This level is already cleared.' };

    if (vehicle.size > free) {
      return {
        ok: false,
        message: used === 0
          ? `A ${VEHICLE[vehicle.type].label.toLowerCase()} needs ${vehicle.size} of the 2 gate units.`
          : `Only ${free} unit${free === 1 ? '' : 's'} free. A ${vehicle.type === 'long' ? 'truck' : 'car'} needs ${vehicle.size}.`,
      };
    }

    // Parked vehicles are already past the front of the line — always legal.
    if (this.waiting.includes(vehicle)) return { ok: true };

    // FIFO: nothing may skip the vehicles still ahead of it.
    const index = this.queue.indexOf(vehicle.id);
    for (let i = 0; i < index; i += 1) {
      if (!this.selected.has(this.queue.items[i].id)) {
        return {
          ok: false,
          message: 'FIFO rule: the vehicles ahead of this one must pass first.',
        };
      }
    }
    return { ok: true };
  }

  /* ------------------------------ selection ------------------------------ */

  /** Toggle one vehicle in / out of the round. */
  toggle(vehicle) {
    if (this.selected.has(vehicle.id)) {
      this.deselect(vehicle);
      return { ok: true, action: 'deselect' };
    }
    const check = this.canSelect(vehicle);
    if (!check.ok) return check;

    this.selected.add(vehicle.id);
    return { ok: true, action: 'select' };
  }

  /** Dropping a vehicle also drops everything behind it (keeps FIFO intact). */
  deselect(vehicle) {
    this.selected.delete(vehicle.id);
    if (this.waiting.includes(vehicle)) return;

    const index = this.queue.indexOf(vehicle.id);
    if (index === -1) return;
    for (let i = index + 1; i < this.queue.size; i += 1) {
      this.selected.delete(this.queue.items[i].id);
    }
  }

  clearSelection() { this.selected.clear(); }

  /* -------------------------------- undo -------------------------------- */

  /** Deep, plain-object copy of the full playable state. */
  snapshot() {
    return {
      queue: this.queue.toArray().map((v) => v.serialize()),
      waiting: this.waiting.map((v) => v.serialize()),
      round: this.round,
    };
  }

  restore(snapshot) {
    const rebuild = (spec) => new Vehicle(spec);
    this.queue = new Queue(snapshot.queue.map(rebuild));
    this.waiting = snapshot.waiting.map(rebuild);
    this.selected.clear();
    this.round = snapshot.round;
    this.finished = false;
  }

  /** @returns {boolean} true when a round was rewound */
  undo() {
    if (this.undoStack.isEmpty) return false;
    this.restore(this.undoStack.pop());
    return true;
  }

  /* ----------------------------- round engine ---------------------------- */

  /**
   * Resolve the current selection as one toll round.
   * State changes immediately; the UI replays them as animations afterwards.
   * @returns {{ok: boolean, message?: string, chosen?: Vehicle[], exiting?: Vehicle[],
   *            parking?: Vehicle[], units?: number, wasted?: number, round?: number}}
   */
  processRound() {
    if (this.finished) return { ok: false, message: 'This level is already cleared.' };

    const chosen = this.selectedVehicles();
    if (!chosen.length) return { ok: false, message: 'Load the gate before pressing GO.' };

    const units = chosen.reduce((sum, v) => sum + v.size, 0);
    if (units > GATE_CAPACITY) return { ok: false, message: 'That load is too heavy for the gate.' };

    // Stack: remember the exact state so UNDO can rewind this whole round.
    this.undoStack.push(this.snapshot());

    const exiting = [];
    const parking = [];

    for (const vehicle of chosen) {
      vehicle.passesDone += 1;
      this.queue.removeById(vehicle.id);
      this.waiting = this.waiting.filter((v) => v.id !== vehicle.id);

      if (vehicle.done) {
        exiting.push(vehicle);            // cleared the plaza
      } else {
        this.waiting.push(vehicle);       // parked for its second pass
        parking.push(vehicle);
      }
    }

    this.selected.clear();
    this.round += 1;
    this.finished = this.remainingCount() === 0;

    return {
      ok: true,
      chosen,
      exiting,
      parking,
      units,
      wasted: GATE_CAPACITY - units,
      round: this.round,
    };
  }

  /* -------------------------------- score -------------------------------- */

  result() {
    const extra = Math.max(0, this.round - this.par);
    const stars = extra === 0 ? 3 : extra <= 2 ? 2 : 1;
    return {
      rounds: this.round,
      par: this.par,
      extra,
      stars,
      score: Math.max(100, 1000 - extra * 140),
    };
  }
}

/* ------------------------------------------------------------ SoundKit */

/** Tiny WebAudio synth — no asset files, no dependencies. */
class SoundKit {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  tone(freq, duration, { type = 'sine', gain = 0.05, delay = 0, slideTo = null } = {}) {
    if (this.muted || !this.ctx) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);

    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(amp).connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  select() { this.tone(660, 0.08, { type: 'triangle', gain: 0.05 }); }
  deselect() { this.tone(420, 0.08, { type: 'triangle', gain: 0.035 }); }
  reject() { this.tone(190, 0.17, { type: 'sawtooth', gain: 0.045, slideTo: 120 }); }
  drive() { this.tone(230, 0.3, { type: 'sine', gain: 0.035, slideTo: 330 }); }
  barrier() { this.tone(300, 0.22, { type: 'square', gain: 0.025, slideTo: 520 }); }
  pass() { this.tone(740, 0.1, { type: 'triangle', gain: 0.035, delay: 0.02 }); }
  park() { this.tone(320, 0.18, { type: 'triangle', gain: 0.045, slideTo: 210 }); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.26, { type: 'triangle', gain: 0.055, delay: i * 0.11 })); }
}

/* --------------------------------------------------------- vehicle markup */

/** Shared body art; percentages keep it crisp at every size. */
function vehicleMarkup(type) {
  if (type === 'small') {
    return `
      <span class="body"></span>
      <span class="cabin"><span class="glass"></span></span>
      <span class="wheel left"></span>
      <span class="wheel right"></span>
      <span class="light"></span>`;
  }
  return `
    <span class="cargo"></span>
    <span class="cab"><span class="glass"></span></span>
    <span class="wheel w1"></span>
    <span class="wheel w2"></span>
    <span class="wheel w3"></span>
    <span class="light"></span>`;
}

/* ------------------------------------------------------------------ TollUI */

class TollUI {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      home: $('homeScreen'),
      game: $('gameScreen'),
      scene: $('scene'),
      queueLane: $('queueLane'),
      waitingBay: $('waitingBay'),
      waitingSlots: $('waitingSlots'),
      bayEmpty: $('bayEmpty'),
      gate: $('gate'),
      levelNo: $('levelNo'),
      levelName: $('levelName'),
      roundValue: $('roundValue'),
      parValue: $('parValue'),
      passesValue: $('passesValue'),
      capacityText: $('capacityText'),
      capacityPips: $('capacityPips'),
      capacityHint: $('capacityHint'),
      goBtn: $('goBtn'),
      undoBtn: $('undoBtn'),
      undoCount: $('undoCount'),
      restartBtn: $('restartBtn'),
      backBtn: $('backBtn'),
      soundBtn: $('soundBtn'),
      playBtn: $('playBtn'),
      toasts: $('toasts'),
      fx: $('fxLayer'),
      modal: $('modal'),
      modalEyebrow: $('modalEyebrow'),
      modalTitle: $('modalTitle'),
      modalStars: $('modalStars'),
      resRounds: $('resRounds'),
      resBest: $('resBest'),
      resScore: $('resScore'),
      modalNote: $('modalNote'),
      replayBtn: $('replayBtn'),
      nextBtn: $('nextBtn'),
      menuBtn: $('menuBtn'),
    };

    this.game = null;
    this.levelIndex = 0;
    this.busy = false;
    this.sound = new SoundKit();

    this.bindEvents();
  }

  /* -------------------------------- wiring ------------------------------- */

  bindEvents() {
    const { el } = this;

    el.playBtn.addEventListener('click', () => {
      this.sound.init();
      this.startLevel(0);
    });

    el.backBtn.addEventListener('click', () => {
      if (this.busy) return;
      this.showScreen('home');
    });

    el.restartBtn.addEventListener('click', () => {
      if (this.busy || !this.game) return;
      this.game.reset();
      this.renderAll();
      this.toast('Level restarted.', 'info');
    });

    el.soundBtn.addEventListener('click', () => {
      this.sound.init();
      const muted = !this.sound.muted;
      this.sound.muted = muted;
      el.soundBtn.textContent = muted ? '🔇' : '🔊';
      el.soundBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
      if (!muted) this.sound.select();
    });

    el.undoBtn.addEventListener('click', () => this.undoRound());
    el.goBtn.addEventListener('click', () => this.playRound());

    // One delegated click handler covers queue, bay and any re-render.
    el.scene.addEventListener('click', (event) => {
      const node = event.target.closest('.vehicle');
      if (!node || this.busy || !this.game) return;
      this.toggleVehicle(node);
    });

    el.replayBtn.addEventListener('click', () => {
      this.closeModal();
      this.game.reset();
      this.renderAll();
    });
    el.nextBtn.addEventListener('click', () => {
      this.closeModal();
      if (this.levelIndex + 1 < LEVELS.length) this.startLevel(this.levelIndex + 1);
      else this.startLevel(this.levelIndex);
    });
    el.menuBtn.addEventListener('click', () => {
      this.closeModal();
      this.showScreen('home');
    });
  }

  /* -------------------------------- screens ------------------------------ */

  showScreen(name) {
    const { el } = this;
    const onHome = name === 'home';
    el.home.classList.toggle('is-active', onHome);
    el.game.classList.toggle('is-active', !onHome);
    if (onHome) this.closeModal();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  startLevel(index) {
    this.levelIndex = index;
    this.game = new TollGame(LEVELS[index]);
    this.busy = false;
    this.closeModal();
    this.showScreen('game');
    this.renderAll();
    this.toast(`Level ${this.game.level.id} · ${this.game.level.name} — par is ${this.game.par} rounds.`, 'info');
  }

  /* -------------------------------- render ------------------------------- */

  renderAll() {
    if (!this.game) return;
    this.renderQueue();
    this.renderWaiting();
    this.updateHUD();
  }

  makeVehicleNode(vehicle, { popIn = false } = {}) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = `vehicle ${vehicle.type}${popIn ? ' pop-in' : ''}`;
    node.dataset.vid = vehicle.id;
    node.style.setProperty('--veh', vehicle.color);
    node.setAttribute(
      'aria-label',
      `${VEHICLE[vehicle.type].label}, ${vehicle.passesLeft} pass${vehicle.passesLeft === 1 ? '' : 'es'} left`,
    );
    node.innerHTML = vehicleMarkup(vehicle.type)
      + `<span class="pass-chip">${vehicle.passesLeft}</span>`;
    if (this.game.isSelected(vehicle.id)) node.classList.add('is-selected');
    return node;
  }

  renderQueue() {
    const lane = this.el.queueLane;
    lane.innerHTML = '';

    const vehicles = this.game.queue.toArray();
    const nodes = vehicles.map((v) => this.makeVehicleNode(v));
    nodes.forEach((node) => lane.appendChild(node));

    // Measure first, then hide the vehicles that sit outside the visible lane.
    const offsets = nodes.map((node) => node.offsetLeft);
    let hidden = 0;
    nodes.forEach((node, index) => {
      if (index >= 2 && offsets[index] < 44) {
        node.style.display = 'none';
        hidden += 1;
      }
    });

    if (hidden > 0) {
      const chip = document.createElement('span');
      chip.className = 'queue-more';
      chip.textContent = `+${hidden} in line`;
      lane.appendChild(chip);
    }
  }

  renderWaiting() {
    const slots = this.el.waitingSlots;
    slots.innerHTML = '';
    this.game.waiting.forEach((v) => slots.appendChild(this.makeVehicleNode(v, { popIn: true })));
    this.el.waitingBay.classList.toggle('has-trucks', this.game.waiting.length > 0);
  }

  updateHUD() {
    const game = this.game;
    if (!game) return;

    this.el.levelNo.textContent = `LEVEL ${game.level.id}`;
    this.el.levelName.textContent = game.level.name;
    this.el.roundValue.textContent = game.round;
    this.el.parValue.textContent = game.par;
    this.el.passesValue.textContent = game.passesLeftTotal();

    const units = game.selectedUnits();
    this.el.capacityText.textContent = `${units} / ${GATE_CAPACITY}`;
    [...this.el.capacityPips.children].forEach((pip, index) => {
      pip.classList.toggle('is-on', index < units);
    });
    this.el.capacityPips.classList.toggle('is-full', units === GATE_CAPACITY);

    const selected = game.selectedVehicles();
    if (units === 0) {
      this.el.capacityHint.textContent = 'Select 2 cars or 1 truck for this round.';
      this.el.capacityHint.classList.remove('is-warn');
    } else if (units < GATE_CAPACITY) {
      this.el.capacityHint.textContent = '1 unit free — add a car, or GO half-loaded.';
      this.el.capacityHint.classList.add('is-warn');
    } else {
      this.el.capacityHint.textContent = 'Full load — ready to GO.';
      this.el.capacityHint.classList.remove('is-warn');
    }
    this.el.capacityHint.title = selected.map((v) => VEHICLE[v.type].label).join(' + ');

    const undoDepth = game.undoStack.size;
    this.el.undoCount.textContent = undoDepth;
    this.el.undoCount.hidden = undoDepth === 0;

    this.setBusy(this.busy);
  }

  setBusy(busy) {
    this.busy = busy;
    const game = this.game;
    this.el.goBtn.disabled = busy || !game || this.busy || game.selectedVehicles().length === 0;
    this.el.undoBtn.disabled = busy || !game || game.undoStack.isEmpty;
    this.el.restartBtn.disabled = busy;
    this.el.backBtn.disabled = busy;
  }

  /* ------------------------------- selection ----------------------------- */

  toggleVehicle(node) {
    const vehicle = this.game.vehicleById(node.dataset.vid);
    if (!vehicle) return;

    const wasSelected = this.game.isSelected(vehicle.id);
    const result = this.game.toggle(vehicle);

    if (!result.ok) {
      this.sound.reject();
      this.toast(result.message, 'warn');
      node.classList.remove('is-blocked');
      void node.offsetWidth;                 // restart the shake animation
      node.classList.add('is-blocked');
      window.setTimeout(() => node.classList.remove('is-blocked'), 420);
      return;
    }

    if (wasSelected) this.sound.deselect();
    else this.sound.select();

    this.syncSelection();
  }

  /** Repaint selection rings without rebuilding the queue (keeps transitions). */
  syncSelection() {
    document.querySelectorAll('.vehicle').forEach((node) => {
      node.classList.toggle('is-selected', this.game.isSelected(node.dataset.vid));
    });
    this.updateHUD();
  }

  /* ------------------------------- round flow ---------------------------- */

  wait(ms) { return new Promise((resolve) => window.setTimeout(resolve, ms)); }

  /**
   * Lift a DOM node into the fixed FX layer at its current position.
   * An invisible placeholder keeps the flex lane from snapping sideways
   * while the vehicle is away on its drive.
   */
  lift(node, rect) {
    if (node.parentNode) {
      const spacer = document.createElement('span');
      spacer.className = 'vehicle-spacer';
      spacer.style.cssText = `flex:0 0 auto;width:${rect.width}px;height:${rect.height}px;`;
      node.parentNode.insertBefore(spacer, node);
    }

    node.style.position = 'fixed';
    node.style.left = `${rect.left}px`;
    node.style.top = `${rect.top}px`;
    node.style.width = `${rect.width}px`;
    node.style.height = `${rect.height}px`;
    node.style.margin = '0';
    node.classList.remove('is-selected');
    this.el.fx.appendChild(node);
  }

  glide(node, target, ms, { fade = false } = {}) {
    return new Promise((resolve) => {
      node.style.transition = [
        `left ${ms}ms cubic-bezier(.33,.85,.3,1)`,
        `top ${ms}ms cubic-bezier(.33,.85,.3,1)`,
        `opacity ${Math.max(280, ms * 0.7)}ms ease-in`,
        `transform ${ms}ms ease`,
      ].join(', ');
      requestAnimationFrame(() => {
        node.style.left = `${target.left}px`;
        node.style.top = `${target.top}px`;
        if (fade) node.style.opacity = '0';
      });
      window.setTimeout(resolve, ms + 40);
    });
  }

  /** Where a vehicle stops at the gate (i = 0 is the front of the load). */
  gateSpot(width, height, index = 0) {
    const gate = this.el.gate.getBoundingClientRect();
    return {
      left: gate.left + gate.width * 0.4 - width * 0.5 - index * width * 0.92,
      top: gate.bottom - height - 18 - index * 4,
    };
  }

  /** Slot inside the waiting bay. */
  baySpot(index, width, height) {
    const bay = this.el.waitingSlots.getBoundingClientRect();
    return {
      left: bay.left + index * (width + 8),
      top: Math.max(bay.top - 4, bay.bottom - height),
    };
  }

  async playRound() {
    if (this.busy || !this.game || this.game.finished) return;

    const chosen = this.game.selectedVehicles();
    if (!chosen.length) {
      this.toast('Load the gate before pressing GO.', 'warn');
      this.sound.reject();
      return;
    }

    // Capture the on-screen positions before the model changes.
    const captured = new Map();
    chosen.forEach((vehicle) => {
      const node = document.querySelector(`.vehicle[data-vid="${vehicle.id}"]`);
      if (node) captured.set(vehicle.id, { node, rect: node.getBoundingClientRect() });
    });

    const result = this.game.processRound();
    if (!result.ok) {
      this.toast(result.message, 'warn');
      this.sound.reject();
      return;
    }

    this.setBusy(true);
    this.sound.drive();
    this.updateHUD();

    // 1) Drive the load up to the barrier.
    for (const [index, vehicle] of result.chosen.entries()) {
      const entry = captured.get(vehicle.id);
      if (!entry) continue;
      this.lift(entry.node, entry.rect);
      await this.glide(entry.node, this.gateSpot(entry.rect.width, entry.rect.height, index), 380);
      await this.wait(120);
    }
    await this.wait(140);

    // 2) Raise the barrier.
    this.el.gate.classList.add('is-open');
    this.sound.barrier();
    await this.wait(340);

    // 3) Send cleared vehicles off to the exit, park the ones owing a pass.
    const jobs = [];
    for (const vehicle of result.exiting) {
      const node = document.querySelector(`.vehicle[data-vid="${vehicle.id}"]`);
      if (!node) continue;
      const rect = node.getBoundingClientRect();
      this.sound.pass();
      jobs.push(
        this.glide(node, { left: window.innerWidth + 80, top: rect.top - 8 }, 620, { fade: true })
          .then(() => node.remove()),
      );
      await this.wait(110);
    }

    let bayIndex = this.game.waiting.length - result.parking.length;
    for (const vehicle of result.parking) {
      const node = document.querySelector(`.vehicle[data-vid="${vehicle.id}"]`);
      if (!node) continue;
      const rect = node.getBoundingClientRect();
      this.sound.park();
      jobs.push(
        this.glide(node, this.baySpot(bayIndex, rect.width, rect.height), 540)
          .then(() => node.remove()),
      );
      bayIndex += 1;
      await this.wait(110);
    }

    await Promise.all(jobs);

    // 4) Drop the barrier and repaint the plaza.
    this.el.gate.classList.remove('is-open');
    this.sound.barrier();
    await this.wait(200);

    this.setBusy(false);
    this.renderAll();

    this.bump(this.el.roundValue);
    if (result.wasted > 0) {
      this.toast(`${result.wasted} gate unit${result.wasted === 1 ? '' : 's'} left unused this round.`, 'warn');
    }

    if (this.game.finished) this.finish();
  }

  undoRound() {
    if (this.busy || !this.game) return;
    if (!this.game.undo()) {
      this.toast('Nothing to undo yet.', 'info');
      return;
    }
    this.renderAll();
    this.sound.deselect();
    this.toast(`Round ${this.game.round} restored.`, 'good');
  }

  bump(node) {
    node.classList.remove('is-bump');
    void node.offsetWidth;
    node.classList.add('is-bump');
  }

  /* --------------------------------- finish ------------------------------ */

  finish() {
    const result = this.game.result();
    const { el } = this;

    el.modalEyebrow.textContent = `LEVEL ${this.game.level.id} · ${this.game.level.name.toUpperCase()} CLEAR`;
    el.modalTitle.textContent = result.extra === 0 ? 'Perfect toll run!' : 'Toll cleared!';
    el.resRounds.textContent = result.rounds;
    el.resBest.textContent = result.par;
    el.resScore.textContent = result.score;

    el.modalStars.innerHTML = '';
    for (let i = 0; i < 3; i += 1) {
      const star = document.createElement('span');
      star.className = `star${i < result.stars ? ' is-on' : ''}`;
      star.textContent = '★';
      star.style.animationDelay = `${i * 0.12}s`;
      el.modalStars.appendChild(star);
    }
    el.modalStars.setAttribute('aria-label', `${result.stars} of 3 stars`);

    if (result.extra === 0) {
      el.modalNote.textContent = `Par beaten exactly — every gate unit used. The greedy planner found the same ${result.par} rounds.`;
    } else if (result.extra <= 2) {
      el.modalNote.textContent = `You used ${result.extra} round${result.extra === 1 ? '' : 's'} more than par. Pair small cars to keep the gate full — UNDO is free.`;
    } else {
      el.modalNote.textContent = `Par is ${result.par} rounds. Unused gate units cost you this run: try loading 2 cars whenever the front allows it.`;
    }

    el.nextBtn.textContent = this.levelIndex + 1 < LEVELS.length ? 'Next level' : 'Play again';
    el.modal.hidden = false;
    this.sound.win();
  }

  closeModal() {
    this.el.modal.hidden = true;
  }

  /* --------------------------------- toast ------------------------------- */

  toast(message, kind = 'info') {
    const box = this.el.toasts;
    const node = document.createElement('div');
    node.className = `toast${kind === 'warn' ? ' is-warn' : kind === 'good' ? ' is-good' : ''}`;
    node.textContent = message;
    box.appendChild(node);

    while (box.children.length > 3) box.firstElementChild.remove();

    window.setTimeout(() => {
      node.classList.add('is-out');
      window.setTimeout(() => node.remove(), 280);
    }, 2300);
  }
}

/* ---------------------------------------------------------------- bootstrap */

window.addEventListener('DOMContentLoaded', () => {
  window.tollUI = new TollUI();
});
