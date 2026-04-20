(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const EPSILON = 'ε';

  const COLORS = {
    success: 'result__badge--success',
    danger: 'result__badge--danger',
    neutral: 'result__badge--neutral'
  };

  // ----------------------------
  // Shared stack transition helper
  // ----------------------------

  /**
   * Apply one PDA-style stack update.
   * pushTopFirst uses top-first notation (e.g. ['a','Z0'] means push a above Z0).
   * Internal stack array is bottom -> top.
   */
  function applyStackTransition(stack, transition) {
    const stackTopBefore = stack[stack.length - 1] ?? null;
    let popped = null;
    let pushedTokensBottomFirst = [];

    if (transition.pushTopFirst.length === 0) {
      popped = stack.pop();
    } else {
      const replacementBottomFirst = [...transition.pushTopFirst].reverse();
      if (replacementBottomFirst.length > 0 && replacementBottomFirst[0] === stackTopBefore) {
        pushedTokensBottomFirst = replacementBottomFirst.slice(1);
        for (const sym of pushedTokensBottomFirst) stack.push(sym);
      } else {
        popped = stack.pop();
        for (const sym of replacementBottomFirst) stack.push(sym);
        pushedTokensBottomFirst = replacementBottomFirst;
      }
    }

    return { poppedSymbol: popped, pushedTokensBottomFirst };
  }

  // ----------------------------
  // Language 1: a^n b^n (n >= 1)
  // ----------------------------

  class AnBnPDASimulator {
    constructor() {
      this.languageId = 'anbn';
      this.transitions = [
        {
          id: 't1',
          fromState: 'q0',
          input: 'a',
          stackTop: 'Z0',
          toState: 'q0',
          pushTopFirst: ['a', 'Z0'],
          label: 'δ(q0, a, Z0) → (q0, aZ0)'
        },
        {
          id: 't2',
          fromState: 'q0',
          input: 'a',
          stackTop: 'a',
          toState: 'q0',
          pushTopFirst: ['a', 'a'],
          label: 'δ(q0, a, a) → (q0, aa)'
        },
        {
          id: 't3',
          fromState: 'q0',
          input: 'b',
          stackTop: 'a',
          toState: 'q1',
          pushTopFirst: [],
          label: 'δ(q0, b, a) → (q1, ε)'
        },
        {
          id: 't4',
          fromState: 'q1',
          input: 'b',
          stackTop: 'a',
          toState: 'q1',
          pushTopFirst: [],
          label: 'δ(q1, b, a) → (q1, ε)'
        },
        {
          id: 't5',
          fromState: 'q1',
          input: EPSILON,
          stackTop: 'Z0',
          toState: 'q_accept',
          pushTopFirst: ['Z0'],
          label: 'δ(q1, ε, Z0) → (q_accept, Z0)'
        }
      ];
      this.reset();
    }

    reset() {
      this.started = false;
      this.state = 'q0';
      this.input = '';
      this.inputPointer = 0;
      this.stack = ['Z0'];
      this.stepCount = 0;
      this.status = 'idle';
      this.acceptanceType = null;
      this.log = [];
    }

    start(input) {
      this.started = true;
      this.status = 'running';
      this.input = input;
      this.inputPointer = 0;
      this.stack = ['Z0'];
      this.state = 'q0';
      this.stepCount = 0;
      this.acceptanceType = null;
      this.log = [];
    }

    _currentInputSymbol() {
      if (!this.started) return null;
      if (this.inputPointer >= this.input.length) return null;
      return this.input[this.inputPointer];
    }

    _stackTop() {
      return this.stack[this.stack.length - 1] ?? null;
    }

    getActiveTransition() {
      const current = this._currentInputSymbol();
      const top = this._stackTop();
      for (const t of this.transitions) {
        if (t.fromState !== this.state) continue;
        if (t.stackTop !== top) continue;
        if (t.input === EPSILON) {
          if (current === null) return t;
          continue;
        }
        if (current !== t.input) continue;
        return t;
      }
      return null;
    }

    _applyTransition(transition) {
      const oldConfig = this._snapshot();
      const inputSym = this._currentInputSymbol();

      const { poppedSymbol, pushedTokensBottomFirst } = applyStackTransition(this.stack, transition);

      let consumed = false;
      if (transition.input !== EPSILON) {
        this.inputPointer += 1;
        consumed = true;
      }

      this.state = transition.toState;

      if (this.state === 'q_accept') {
        this.status = 'accepted';
        this.acceptanceType = 'Accepted by Final State (Stack restored to Z0)';
      }

      return {
        oldConfig,
        newConfig: this._snapshot(),
        consumed,
        readSymbol: transition.input === EPSILON ? EPSILON : inputSym,
        poppedSymbol,
        pushedTokensBottomFirst,
        transition
      };
    }

    _snapshot() {
      return {
        state: this.state,
        inputPointer: this.inputPointer,
        input: this.input,
        stack: [...this.stack]
      };
    }

    step() {
      if (this.status === 'idle') return { kind: 'not_started' };
      if (this.status === 'accepted' || this.status === 'rejected') return { kind: 'finished' };

      const transition = this.getActiveTransition();
      const oldConfig = this._snapshot();

      if (!transition) {
        this.status = 'rejected';
        this.acceptanceType = null;
        this.stepCount += 1;
        const current = this._currentInputSymbol();
        const top = this._stackTop();
        const read = current === null ? EPSILON : current;
        this.log.push({
          n: this.stepCount,
          meta: `Step ${this.stepCount}`,
          details: [
            `Read symbol: ${read}`,
            `No applicable rule for state ${oldConfig.state} with stack top ${top}.`,
            `Reject.`
          ]
        });
        return {
          kind: 'reject_no_transition',
          oldConfig,
          newConfig: this._snapshot(),
          transition: null
        };
      }

      const result = this._applyTransition(transition);
      this.stepCount += 1;

      const details = [];
      details.push(`Read symbol: ${result.readSymbol}`);
      const topBefore = result.oldConfig.stack[result.oldConfig.stack.length - 1] ?? '∅';
      details.push(`Stack top before: ${topBefore}`);

      if (transition.pushTopFirst.length === 0) {
        details.push(`Pop: removed ${result.poppedSymbol}`);
      } else if (result.pushedTokensBottomFirst.length > 0) {
        details.push(`Push: added ${result.pushedTokensBottomFirst.join('')}`);
      } else {
        details.push(`Kept ${topBefore} on stack`);
      }

      details.push(`State: ${result.oldConfig.state} → ${result.newConfig.state}`);

      this.log.push({
        n: this.stepCount,
        meta: `Step ${this.stepCount}`,
        details
      });

      return {
        kind: 'transition_applied',
        ...result
      };
    }

    getState() {
      return {
        languageId: this.languageId,
        state: this.state,
        inputPointer: this.inputPointer,
        stack: [...this.stack],
        input: this.input,
        status: this.status,
        acceptanceType: this.acceptanceType,
        log: this.log
      };
    }

    getRulesForPanel() {
      return this.transitions.map((t) => ({ id: t.id, label: t.label }));
    }
  }

  // ----------------------------
  // Language 2: Palindrome over {a, b}
  // ----------------------------

  class PalindromePDASimulator {
    constructor() {
      this.languageId = 'palindrome';
      /** Static catalog for the rules panel (educational summary). */
      this.ruleCatalog = [
        {
          id: 'p1',
          label: 'δ(q_push, x, Y) → (q_push, xY)   — push first-half symbol x ∈ {a,b}'
        },
        {
          id: 'p2',
          label: 'δ(q_push, x, Y) → (q_match, Y) — odd length: consume middle x (stack unchanged)'
        },
        {
          id: 'p3',
          label: 'δ(q_push, ε, Y) → (q_match, Y) — even length (or empty): enter compare phase'
        },
        {
          id: 'p4',
          label: 'δ(q_match, x, x) → (q_match, ε) — pop and verify second half'
        },
        {
          id: 'p5',
          label: 'δ(q_match, ε, Z0) → (q_accept, Z0) — accept (input exhausted, stack = Z0)'
        }
      ];
      this.reset();
    }

    reset() {
      this.started = false;
      this.state = 'q_push';
      this.input = '';
      this.inputPointer = 0;
      this.stack = ['Z0'];
      this.stepCount = 0;
      this.status = 'idle';
      this.acceptanceType = null;
      this.log = [];
      this.mid = 0;
      this.isOdd = false;
    }

    start(input) {
      this.started = true;
      this.status = 'running';
      this.input = input;
      this.inputPointer = 0;
      this.stack = ['Z0'];
      this.state = 'q_push';
      this.stepCount = 0;
      this.acceptanceType = null;
      this.log = [];
      const n = input.length;
      this.mid = Math.floor(n / 2);
      this.isOdd = n % 2 === 1;
    }

    _currentInputSymbol() {
      if (!this.started) return null;
      if (this.inputPointer >= this.input.length) return null;
      return this.input[this.inputPointer];
    }

    _stackTop() {
      return this.stack[this.stack.length - 1] ?? null;
    }

    getActiveTransition() {
      const n = this.input.length;
      const i = this.inputPointer;
      const top = this._stackTop();
      const cur = this._currentInputSymbol();

      if (this.state === 'q_push') {
        if (i < this.mid) {
          if (cur === null) return null;
          return {
            id: 'p1',
            fromState: 'q_push',
            input: cur,
            stackTop: top,
            toState: 'q_push',
            pushTopFirst: [cur, top],
            label: `δ(q_push, ${cur}, ${top}) → (q_push, ${cur}${top})`
          };
        }

        if (i === this.mid && i < n && this.isOdd) {
          if (cur === null) return null;
          return {
            id: 'p2',
            fromState: 'q_push',
            input: cur,
            stackTop: top,
            toState: 'q_match',
            pushTopFirst: [top],
            label: `δ(q_push, ${cur}, ${top}) → (q_match, ${top})  [middle symbol]`
          };
        }

        const enterEvenOrEmpty =
          (i === this.mid && i < n && !this.isOdd) || (i === this.mid && i === n && n === 0);
        if (enterEvenOrEmpty) {
          return {
            id: 'p3',
            fromState: 'q_push',
            input: EPSILON,
            stackTop: top,
            toState: 'q_match',
            pushTopFirst: [top],
            label: `δ(q_push, ε, ${top}) → (q_match, ${top})`
          };
        }

        return null;
      }

      if (this.state === 'q_match') {
        if (i < n) {
          if (cur === null) return null;
          if (top !== cur) return null;
          return {
            id: 'p4',
            fromState: 'q_match',
            input: cur,
            stackTop: top,
            toState: 'q_match',
            pushTopFirst: [],
            label: `δ(q_match, ${cur}, ${cur}) → (q_match, ε)`
          };
        }

        if (top === 'Z0') {
          return {
            id: 'p5',
            fromState: 'q_match',
            input: EPSILON,
            stackTop: 'Z0',
            toState: 'q_accept',
            pushTopFirst: ['Z0'],
            label: 'δ(q_match, ε, Z0) → (q_accept, Z0)'
          };
        }
        return null;
      }

      return null;
    }

    _applyTransition(transition) {
      const oldConfig = this._snapshot();
      const inputSym = this._currentInputSymbol();

      const { poppedSymbol, pushedTokensBottomFirst } = applyStackTransition(this.stack, transition);

      let consumed = false;
      if (transition.input !== EPSILON) {
        this.inputPointer += 1;
        consumed = true;
      }

      this.state = transition.toState;

      if (this.state === 'q_accept') {
        this.status = 'accepted';
        this.acceptanceType = 'Accepted by Final State + Empty-Stack Match';
      }

      return {
        oldConfig,
        newConfig: this._snapshot(),
        consumed,
        readSymbol: transition.input === EPSILON ? EPSILON : inputSym,
        poppedSymbol,
        pushedTokensBottomFirst,
        transition
      };
    }

    _snapshot() {
      return {
        state: this.state,
        inputPointer: this.inputPointer,
        input: this.input,
        stack: [...this.stack]
      };
    }

    step() {
      if (this.status === 'idle') return { kind: 'not_started' };
      if (this.status === 'accepted' || this.status === 'rejected') return { kind: 'finished' };

      const transition = this.getActiveTransition();
      const oldConfig = this._snapshot();

      if (!transition) {
        this.status = 'rejected';
        this.acceptanceType = null;
        this.stepCount += 1;
        const current = this._currentInputSymbol();
        const top = this._stackTop();
        const read = current === null ? EPSILON : current;
        const details = [
          `Read symbol: ${read}`,
          `No applicable rule for state ${oldConfig.state} with stack top ${top}.`,
          `Reject.`
        ];
        if (this.state === 'q_match' && current !== null && top !== null && top !== current) {
          details.splice(1, 0, `Mismatch: input ${current} ≠ stack top ${top}.`);
        }
        this.log.push({
          n: this.stepCount,
          meta: `Step ${this.stepCount}`,
          details
        });
        return {
          kind: 'reject_no_transition',
          oldConfig,
          newConfig: this._snapshot(),
          transition: null
        };
      }

      const result = this._applyTransition(transition);
      this.stepCount += 1;

      const details = [];
      details.push(`Read symbol: ${result.readSymbol}`);
      const topBefore = result.oldConfig.stack[result.oldConfig.stack.length - 1] ?? '∅';
      details.push(`Stack top before: ${topBefore}`);

      if (transition.id === 'p2') {
        details.push(`Middle: consumed ${result.readSymbol} (stack unchanged)`);
      } else if (transition.pushTopFirst.length === 0) {
        details.push(`Pop: removed ${result.poppedSymbol} (matched ${result.readSymbol})`);
      } else if (result.pushedTokensBottomFirst.length > 0) {
        details.push(`Push: added ${result.pushedTokensBottomFirst.join('')}`);
      } else {
        details.push(`Kept ${topBefore} on stack`);
      }

      details.push(`State: ${result.oldConfig.state} → ${result.newConfig.state}`);

      this.log.push({
        n: this.stepCount,
        meta: `Step ${this.stepCount}`,
        details
      });

      return {
        kind: 'transition_applied',
        ...result
      };
    }

    getState() {
      return {
        languageId: this.languageId,
        state: this.state,
        inputPointer: this.inputPointer,
        stack: [...this.stack],
        input: this.input,
        status: this.status,
        acceptanceType: this.acceptanceType,
        log: this.log
      };
    }

    getRulesForPanel() {
      return this.ruleCatalog;
    }
  }

  function createMachine(languageId) {
    if (languageId === 'palindrome') return new PalindromePDASimulator();
    return new AnBnPDASimulator();
  }

  // ----------------------------
  // UI Rendering
  // ----------------------------

  const UI = (() => {
    const els = {
      inputString: $('#inputString'),
      languageSelect: $('#languageSelect'),
      inputError: $('#inputError'),
      runBtn: $('#runBtn'),
      stepBtn: $('#stepBtn'),
      resetBtn: $('#resetBtn'),
      speedControl: $('#speedControl'),
      speedValue: $('#speedValue'),
      toggleTransitions: $('#toggleTransitions'),
      stepCountDisplay: $('#stepCountDisplay'),
      tape: $('#tape'),
      stack: $('#stack'),
      currentState: $('#currentState'),
      activeTransition: $('#activeTransition'),
      rulesList: $('#rulesList'),
      log: $('#log'),
      resultBadge: $('#resultBadge'),
      resultText: $('#resultText'),
      acceptanceType: $('#acceptanceType')
    };

    function _escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, (c) => {
        const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
        return map[c] || c;
      });
    }

    function setError(msg) {
      els.inputError.textContent = msg || '';
    }

    function setButtonsDisabled({ run, step, reset }) {
      if (run !== undefined) els.runBtn.disabled = run;
      if (step !== undefined) els.stepBtn.disabled = step;
      if (reset !== undefined) els.resetBtn.disabled = reset;
    }

    function renderRules(rules, activeId) {
      els.rulesList.innerHTML = '';
      for (const t of rules) {
        const div = document.createElement('div');
        div.className = 'rule';
        if (t.id === activeId) div.classList.add('rule--active');
        div.textContent = t.label;
        els.rulesList.appendChild(div);
      }
    }

    function renderActiveTransition(activeTransition) {
      if (!activeTransition) {
        els.activeTransition.textContent = 'No active transition (machine will reject if Step is pressed).';
        return;
      }
      els.activeTransition.textContent = activeTransition.label;
    }

    function renderInputTape(input, pointer) {
      els.tape.innerHTML = '';
      const safeInput = input || '';

      if (safeInput.length === 0) {
        const cell = document.createElement('div');
        cell.className = 'tape__cell tape__cell--end';
        cell.textContent = 'ε';
        els.tape.appendChild(cell);
        return;
      }

      for (let i = 0; i < safeInput.length; i++) {
        const ch = safeInput[i];
        const cell = document.createElement('div');
        cell.className = 'tape__cell';
        cell.textContent = ch;
        if (i === pointer) cell.classList.add('tape__cell--active');
        els.tape.appendChild(cell);
      }

      const endCell = document.createElement('div');
      endCell.className = 'tape__cell tape__cell--end';
      endCell.textContent = 'END';
      if (pointer >= safeInput.length) endCell.classList.add('tape__cell--active');
      els.tape.appendChild(endCell);
    }

    function _stackTopIndex(stackArr) {
      return Math.max(0, stackArr.length - 1);
    }

    function renderStackBase(stackArr) {
      els.stack.innerHTML = '';
      const topIndex = _stackTopIndex(stackArr);
      for (let i = 0; i < stackArr.length; i++) {
        const sym = stackArr[i];
        const item = document.createElement('div');
        item.className = 'stackItem';
        const symSpan = document.createElement('div');
        symSpan.className = 'stackItem__sym';
        symSpan.textContent = sym;
        const right = document.createElement('div');
        right.style.minWidth = '70px';
        if (i === topIndex) {
          item.classList.add('stackItem--newTop');
          right.className = 'stackItem__topTag';
          right.textContent = 'TOP';
        } else {
          right.textContent = '';
        }
        item.appendChild(symSpan);
        item.appendChild(right);
        els.stack.appendChild(item);
      }
    }

    function _waitForAnimationEnd(el) {
      return new Promise((resolve) => {
        el.addEventListener('animationend', () => resolve(), { once: true });
      });
    }

    async function animateStackChange({ stackBefore, stackAfter, pushedTokensBottomFirst }) {
      if (stackBefore.length === stackAfter.length && stackBefore.every((v, i) => v === stackAfter[i])) {
        renderStackBase(stackAfter);
        return;
      }

      const children = Array.from(els.stack.children);
      const pushes = pushedTokensBottomFirst || [];

      if (stackAfter.length > stackBefore.length) {
        for (const sym of pushes) {
          const item = document.createElement('div');
          item.className = 'stackItem stackItem--pushIn';

          const symSpan = document.createElement('div');
          symSpan.className = 'stackItem__sym';
          symSpan.textContent = sym;

          const right = document.createElement('div');
          right.style.minWidth = '70px';
          right.className = 'stackItem__topTag';
          right.textContent = 'TOP';

          item.appendChild(symSpan);
          item.appendChild(right);
          els.stack.appendChild(item);

          await _waitForAnimationEnd(item);
          item.classList.remove('stackItem--pushIn');
        }
        renderStackBase(stackAfter);
        return;
      }

      if (stackAfter.length < stackBefore.length) {
        const popEl = children[children.length - 1];
        if (popEl) {
          popEl.classList.add('stackItem--popOut');
          await _waitForAnimationEnd(popEl);
          popEl.remove();
        }
        renderStackBase(stackAfter);
        return;
      }

      renderStackBase(stackAfter);
    }

    function renderStateAndTransition({ state, activeTransition, rules, showTransitions }) {
      els.currentState.textContent = state;
      renderActiveTransition(activeTransition);
      if (showTransitions) {
        els.rulesList.closest('.rulesCard').classList.remove('is-hidden');
        renderRules(rules, activeTransition ? activeTransition.id : null);
      } else {
        els.rulesList.closest('.rulesCard').classList.add('is-hidden');
      }
    }

    function renderLog(logEntries) {
      els.log.innerHTML = '';
      if (!logEntries || logEntries.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'log__empty';
        empty.textContent = 'No actions logged yet. Press Step or Run to start.';
        els.log.appendChild(empty);
        return;
      }

      for (const entry of logEntries) {
        const line = document.createElement('div');
        line.className = 'logLine';

        const meta = document.createElement('div');
        meta.className = 'logLine__meta';
        meta.textContent = entry.meta;
        line.appendChild(meta);

        for (const detail of entry.details) {
          const d = document.createElement('div');
          d.textContent = detail;
          line.appendChild(d);
        }
        els.log.appendChild(line);
      }
      els.log.scrollTop = els.log.scrollHeight;
    }

    function renderResult({ status, acceptanceType, input }) {
      if (status === 'idle') {
        els.resultBadge.className = `result__badge ${COLORS.neutral}`;
        els.resultBadge.textContent = 'Waiting to start';
        els.resultText.innerHTML = 'Press <code>Run</code> or <code>Step</code> to begin.';
        els.acceptanceType.textContent = '—';
        return;
      }

      if (status === 'running') {
        els.resultBadge.className = `result__badge ${COLORS.neutral}`;
        els.resultBadge.textContent = 'Simulating...';
        els.resultText.innerHTML = `Processing input: <code>${_escapeHtml(input || '') || '∅'}</code>`;
        els.acceptanceType.textContent = '—';
        return;
      }

      if (status === 'accepted') {
        els.resultBadge.className = `result__badge ${COLORS.success}`;
        els.resultBadge.textContent = 'Accepted';
        els.resultText.innerHTML = `Input matches the selected language.`;
        els.acceptanceType.textContent = acceptanceType || 'Accepted';
        return;
      }

      if (status === 'rejected') {
        els.resultBadge.className = `result__badge ${COLORS.danger}`;
        els.resultBadge.textContent = 'Rejected';
        els.resultText.innerHTML = `No valid computation path exists for this input.`;
        els.acceptanceType.textContent = '—';
        return;
      }
    }

    function updateControlsState({ status, running }) {
      const isRunning = !!running;
      if (status === 'idle') {
        setButtonsDisabled({ run: false, step: false, reset: false });
      } else if (status === 'running') {
        setButtonsDisabled({ run: true, step: true, reset: false });
      } else {
        setButtonsDisabled({ run: false, step: false, reset: false });
      }
      if (isRunning) {
        setButtonsDisabled({ run: true, step: true });
      }
    }

    function readAndValidateInput() {
      const raw = (els.inputString.value || '').trim();
      const lang = els.languageSelect.value;

      setError('');

      if (lang !== 'anbn' && lang !== 'palindrome') {
        setError('Unknown language selection.');
        return { ok: false, input: raw, lang, error: 'Unknown language' };
      }

      if (raw.length > 0 && !/^[ab]+$/.test(raw)) {
        setError('Invalid input: only characters `a` and `b` are allowed.');
        return { ok: false, input: raw, lang, error: 'Invalid characters' };
      }

      return { ok: true, input: raw, lang };
    }

    function setIdleViewForMachine(machine) {
      setError('');
      renderInputTape('', 0);
      renderStackBase(['Z0']);
      els.currentState.textContent = machine.languageId === 'palindrome' ? 'q_push' : 'q0';
      renderActiveTransition(null);
      renderRules(machine.getRulesForPanel(), null);
      renderLog([]);
      renderResult({ status: 'idle', acceptanceType: null, input: '' });
      els.stepCountDisplay.textContent = 'Step: 0';
    }

    return {
      els,
      setIdleViewForMachine,
      setButtonsDisabled,
      updateControlsState,
      readAndValidateInput,
      renderStateAndTransition,
      renderInputTape,
      renderStackBase,
      renderLog,
      renderResult,
      renderActiveTransition,
      animateStackChange,
      renderRules,
      _escapeHtml
    };
  })();

  // ----------------------------
  // Controller
  // ----------------------------

  let machine = createMachine(UI.els.languageSelect.value);

  const appState = {
    running: false,
    runDelayMs: 420,
    showTransitions: true
  };

  function getActiveTransitionForUI() {
    const active = machine.getActiveTransition();
    if (!active) return null;
    return { id: active.id, label: active.label };
  }

  function uiSnapshotToPanels(activeTransitionOverride = null) {
    const sim = machine.getState();
    const activeTransition = activeTransitionOverride || getActiveTransitionForUI();
    UI.els.stepCountDisplay.textContent = `Step: ${sim.log.length}`;
    UI.renderInputTape(sim.input, sim.inputPointer);
    UI.renderStateAndTransition({
      state: sim.state,
      activeTransition,
      rules: machine.getRulesForPanel(),
      showTransitions: appState.showTransitions
    });
    UI.renderLog(sim.log);
    UI.renderResult({
      status: sim.status,
      acceptanceType: sim.acceptanceType,
      input: sim.input
    });
  }

  function startIfNeeded() {
    const validation = UI.readAndValidateInput();
    if (!validation.ok) return { ok: false };

    machine.start(validation.input);
    appState.running = false;
    UI.updateControlsState({ status: machine.status, running: false });
    UI.renderStackBase(machine.getState().stack);
    uiSnapshotToPanels();
    return { ok: true };
  }

  async function doStep() {
    if (appState.running) return;
    if (machine.status === 'idle' || machine.status === 'accepted' || machine.status === 'rejected') {
      const started = startIfNeeded();
      if (!started.ok) return;
    }

    UI.updateControlsState({ status: machine.status, running: true });
    appState.running = true;

    const stackBefore = [...machine.getState().stack];
    const res = machine.step();

    uiSnapshotToPanels(res.kind === 'transition_applied' ? { id: res.transition.id, label: res.transition.label } : null);

    if (res.kind === 'transition_applied') {
      const stackAfter = [...res.newConfig.stack];
      await UI.animateStackChange({
        stackBefore,
        stackAfter,
        pushedTokensBottomFirst: res.pushedTokensBottomFirst
      });
      uiSnapshotToPanels({ id: res.transition.id, label: res.transition.label });
    } else if (res.kind === 'reject_no_transition') {
      UI.renderStackBase(res.newConfig.stack);
    }

    appState.running = false;
    UI.updateControlsState({ status: machine.status, running: false });
  }

  async function doRun() {
    if (appState.running) return;
    const validation = UI.readAndValidateInput();
    if (!validation.ok) return;

    machine.start(validation.input);
    UI.renderStackBase(machine.getState().stack);
    UI.updateControlsState({ status: machine.status, running: true });
    appState.running = true;
    uiSnapshotToPanels();

    const delayMs = appState.runDelayMs;
    const maxSteps = 200;
    for (let k = 0; k < maxSteps; k++) {
      if (machine.status === 'accepted' || machine.status === 'rejected') break;

      const stackBefore = [...machine.getState().stack];
      const res = machine.step();

      uiSnapshotToPanels(res.kind === 'transition_applied' ? { id: res.transition.id, label: res.transition.label } : null);

      if (res.kind === 'transition_applied') {
        const stackAfter = [...res.newConfig.stack];
        await UI.animateStackChange({
          stackBefore,
          stackAfter,
          pushedTokensBottomFirst: res.pushedTokensBottomFirst
        });
        uiSnapshotToPanels({ id: res.transition.id, label: res.transition.label });
      } else if (res.kind === 'reject_no_transition') {
        UI.renderStackBase(res.newConfig.stack);
      }

      if (machine.status === 'accepted' || machine.status === 'rejected') break;
      await new Promise((r) => setTimeout(r, delayMs));
    }

    appState.running = false;
    uiSnapshotToPanels();
    UI.updateControlsState({ status: machine.status, running: false });
  }

  function doReset() {
    if (appState.running) return;
    machine.reset();
    appState.running = false;
    UI.setIdleViewForMachine(machine);
    UI.updateControlsState({ status: 'idle', running: false });
  }

  function swapMachineFromLanguage() {
    if (appState.running) return;
    machine = createMachine(UI.els.languageSelect.value);
    machine.reset();
    UI.setIdleViewForMachine(machine);
    UI.updateControlsState({ status: 'idle', running: false });
  }

  function init() {
    UI.setIdleViewForMachine(machine);
    UI.updateControlsState({ status: 'idle', running: false });
    UI.els.speedValue.textContent = `${appState.runDelayMs}ms`;
    UI.els.speedControl.value = String(appState.runDelayMs);
    UI.els.toggleTransitions.checked = appState.showTransitions;

    UI.els.stepBtn.addEventListener('click', () => {
      doStep();
    });

    UI.els.runBtn.addEventListener('click', () => {
      doRun();
    });

    UI.els.resetBtn.addEventListener('click', () => {
      doReset();
    });

    UI.els.languageSelect.addEventListener('change', () => {
      swapMachineFromLanguage();
    });

    UI.els.speedControl.addEventListener('input', () => {
      const value = Number(UI.els.speedControl.value);
      appState.runDelayMs = Number.isFinite(value) ? value : 420;
      UI.els.speedValue.textContent = `${appState.runDelayMs}ms`;
    });

    UI.els.toggleTransitions.addEventListener('change', () => {
      appState.showTransitions = UI.els.toggleTransitions.checked;
      uiSnapshotToPanels();
    });

    UI.els.inputString.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doStep();
    });
  }

  init();
})();
