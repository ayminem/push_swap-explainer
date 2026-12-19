// A JavaScript copy of the push_swap logic, written to follow the C code
// line by line so it prints exactly the same operations.
// Stacks are arrays: index 0 is the TOP, the last item is the BOTTOM.
// Works in the browser (window.PS) and in Node (module.exports).

(function (root) {
  'use strict';

  const OPS = ['sa', 'sb', 'ss', 'pa', 'pb', 'ra', 'rb', 'rr', 'rra', 'rrb', 'rrr'];

  // ---------- parsing (parse_flags.c, parse_args.c, validate.c) ----------

  const INT_MAX = 2147483647;
  const INT_MIN = -2147483648;

  // parse_int_strict: optional sign, then digits only, must fit in an int.
  function parseIntStrict(word) {
    let i = 0;
    let sign = 1;
    if (word[0] === '-' || word[0] === '+') {
      if (word[0] === '-') sign = -1;
      i = 1;
    }
    if (i >= word.length) return null;
    let num = 0;
    for (; i < word.length; i++) {
      const c = word[i];
      if (c < '0' || c > '9') return null;
      num = num * 10 + (c.charCodeAt(0) - 48);
      if (num * sign > INT_MAX || num * sign < INT_MIN) return null;
    }
    return num * sign;
  }

  // Parse a command line the way main() does. Returns
  // { ok, error, strategy, bench, values }.
  function parseCommandLine(args) {
    const res = { ok: false, error: '', strategy: 'adaptive', bench: false, values: [] };
    let i = 0;
    while (i < args.length && args[i].startsWith('--')) {
      const f = args[i];
      if (f === '--bench') res.bench = true;
      else if (f === '--adaptive' || f === '--simple' || f === '--medium' || f === '--complex') res.strategy = f.slice(2);
      else {
        res.error = 'Unknown flag "' + f + '"';
        return res;
      }
      i++;
    }
    if (i >= args.length) {
      res.error = 'No numbers after the flags';
      return res;
    }
    const seen = new Set();
    for (; i < args.length; i++) {
      const words = args[i].split(' ').filter((w) => w.length > 0);
      if (words.length === 0) {
        res.error = 'Empty argument';
        return res;
      }
      for (const w of words) {
        const v = parseIntStrict(w);
        if (v === null) {
          res.error = '"' + w + '" is not a valid int';
          return res;
        }
        if (seen.has(v)) {
          res.error = 'Duplicate number ' + v;
          return res;
        }
        seen.add(v);
        res.values.push(v);
      }
    }
    res.ok = true;
    return res;
  }

  // Split a typed line into argv-like words (quotes keep spaces together).
  function splitShell(line) {
    const out = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = re.exec(line))) out.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
    return out;
  }

  // ---------- disorder.c ----------

  function computeDisorder(values) {
    let mistakes = 0;
    let pairs = 0;
    for (let i = 0; i < values.length; i++) {
      for (let j = i + 1; j < values.length; j++) {
        pairs++;
        if (values[i] > values[j]) mistakes++;
      }
    }
    return { mistakes, pairs, disorder: pairs === 0 ? 0 : mistakes / pairs };
  }

  // ---------- the machine: stacks + the 11 operations ----------

  class Machine {
    constructor(values) {
      // index_stack.c: rank = how many values are smaller.
      const sorted = [...values].sort((x, y) => x - y);
      const rank = new Map(sorted.map((v, i) => [v, i]));
      this.a = values.map((v) => ({ value: v, index: rank.get(v) }));
      this.b = [];
      this.ops = [];
      this.count = Object.fromEntries(OPS.map((o) => [o, 0]));
    }

    emit(op) {
      this.ops.push(op);
      this.count[op]++;
    }

    static swap(s) {
      if (s.length >= 2) [s[0], s[1]] = [s[1], s[0]];
    }
    static rotate(s) {
      if (s.length >= 2) s.push(s.shift());
    }
    static revRotate(s) {
      if (s.length >= 2) s.unshift(s.pop());
    }

    sa() { Machine.swap(this.a); this.emit('sa'); }
    sb() { Machine.swap(this.b); this.emit('sb'); }
    ss() { Machine.swap(this.a); Machine.swap(this.b); this.emit('ss'); }
    pa() { if (this.b.length) this.a.unshift(this.b.shift()); this.emit('pa'); }
    pb() { if (this.a.length) this.b.unshift(this.a.shift()); this.emit('pb'); }
    ra() { Machine.rotate(this.a); this.emit('ra'); }
    rb() { Machine.rotate(this.b); this.emit('rb'); }
    rr() { Machine.rotate(this.a); Machine.rotate(this.b); this.emit('rr'); }
    rra() { Machine.revRotate(this.a); this.emit('rra'); }
    rrb() { Machine.revRotate(this.b); this.emit('rrb'); }
    rrr() { Machine.revRotate(this.a); Machine.revRotate(this.b); this.emit('rrr'); }

    apply(op) {
      if (!OPS.includes(op)) throw new Error('Unknown operation ' + op);
      this[op]();
    }
  }

  // Apply one op to plain stacks (used by the visualizer to replay).
  function applyOp(state, op) {
    const { a, b } = state;
    switch (op) {
      case 'sa': Machine.swap(a); break;
      case 'sb': Machine.swap(b); break;
      case 'ss': Machine.swap(a); Machine.swap(b); break;
      case 'pa': if (b.length) a.unshift(b.shift()); break;
      case 'pb': if (a.length) b.unshift(a.shift()); break;
      case 'ra': Machine.rotate(a); break;
      case 'rb': Machine.rotate(b); break;
      case 'rr': Machine.rotate(a); Machine.rotate(b); break;
      case 'rra': Machine.revRotate(a); break;
      case 'rrb': Machine.revRotate(b); break;
      case 'rrr': Machine.revRotate(a); Machine.revRotate(b); break;
      default: throw new Error('Unknown operation ' + op);
    }
  }

  // ---------- helpers (stack_utils.c, rotate_utils.c, sort_small.c) ----------

  function isSorted(s) {
    for (let i = 0; i + 1 < s.length; i++) if (s[i].value > s[i + 1].value) return false;
    return true;
  }
  function minPos(s) {
    let best = 0;
    for (let i = 1; i < s.length; i++) if (s[i].value < s[best].value) best = i;
    return best;
  }
  function maxPos(s) {
    let best = 0;
    for (let i = 1; i < s.length; i++) if (s[i].value > s[best].value) best = i;
    return best;
  }
  // shortest_rotation: positive = rotate n times, negative = reverse rotate.
  function shortestRotation(pos, size) {
    return pos <= Math.floor(size / 2) ? pos : pos - size;
  }
  function rotateA(m, n) {
    for (; n > 0; n--) m.ra();
    for (; n < 0; n++) m.rra();
  }
  function rotateB(m, n) {
    for (; n > 0; n--) m.rb();
    for (; n < 0; n++) m.rrb();
  }
  function bringMinToTop(m) {
    rotateA(m, shortestRotation(minPos(m.a), m.a.length));
  }
  function sortThree(m) {
    const p = maxPos(m.a);
    if (p === 0) m.ra();
    else if (p === 1) m.rra();
    if (m.a[0].value > m.a[1].value) m.sa();
  }

  // ---------- the strategies ----------

  // sort_simple.c: selection sort.
  function sortSimple(m) {
    while (m.a.length > 3) {
      bringMinToTop(m);
      m.pb();
    }
    if (m.a.length === 3) sortThree(m);
    else if (m.a.length === 2 && !isSorted(m.a)) m.sa();
    while (m.b.length > 0) m.pa();
  }

  // sort_medium.c: chunk sort.
  function chunkStep(n) {
    let r = 1;
    while ((r + 1) * (r + 1) <= n) r++;
    return r * 2;
  }
  function sortMedium(m) {
    const step = chunkStep(m.a.length);
    let pushed = 0;
    while (m.a.length > 0) {
      const idx = m.a[0].index;
      if (idx < pushed + step) {
        m.pb();
        if (idx < pushed) m.rb();
        pushed++;
      } else {
        m.ra();
      }
    }
    while (m.b.length > 0) {
      rotateB(m, shortestRotation(maxPos(m.b), m.b.length));
      m.pa();
    }
  }

  // sort_complex.c: LSD radix sort in base 2 on the ranks.
  function countBits(n) {
    let bits = 0;
    while ((n - 1) >> bits) bits++;
    return bits;
  }
  function sortComplex(m) {
    const bits = countBits(m.a.length);
    const size = m.a.length;
    for (let bit = 0; bit < bits; bit++) {
      for (let i = 0; i < size; i++) {
        if ((m.a[0].index >> bit) & 1) m.ra();
        else m.pb();
      }
      while (m.b.length > 0) m.pa();
    }
  }

  // sort_adaptive.c: pick one of the three from the disorder.
  function adaptiveChoice(d) {
    if (d < 0.2) return 'simple';
    if (d < 0.5) return 'medium';
    return 'complex';
  }

  const CLASS = { simple: 'O(n^2)', medium: 'O(n*sqrt(n))', complex: 'O(n log n)' };
  const NAME = { simple: 'Simple', medium: 'Medium', complex: 'Complex', adaptive: 'Adaptive' };

  // main.c: the whole program. Returns everything the page needs.
  function run(values, strategy) {
    const d = computeDisorder(values);
    const m = new Machine(values);
    let used = strategy;
    if (strategy === 'adaptive') used = adaptiveChoice(d.disorder);
    const label = NAME[strategy] + ' / ' + CLASS[strategy === 'adaptive' ? adaptiveChoice(d.disorder) : strategy];
    let algo = 'none (already sorted)';
    if (!isSorted(m.a)) {
      if (values.length <= 5 || used === 'simple') {
        sortSimple(m);
        algo = 'simple';
      } else if (used === 'medium') {
        sortMedium(m);
        algo = 'medium';
      } else {
        sortComplex(m);
        algo = 'complex';
      }
    }
    return { ops: m.ops, count: m.count, disorder: d, label, algo, used };
  }

  // The exact text `--bench` prints on stderr.
  function benchText(result) {
    const v = Math.round(result.disorder.disorder * 10000);
    const pct = Math.floor(v / 100) + '.' + String(v % 100).padStart(2, '0');
    const c = result.count;
    return [
      '[bench] disorder:  ' + pct + '%',
      '[bench] strategy:  ' + result.label,
      '[bench] total_ops: ' + result.ops.length,
      '[bench]  sa: ' + c.sa + '  sb: ' + c.sb + '  ss: ' + c.ss + '  pa: ' + c.pa + '  pb: ' + c.pb,
      '[bench]  ra: ' + c.ra + '  rb: ' + c.rb + '  rr: ' + c.rr + '  rra: ' + c.rra + '  rrb: ' + c.rrb + '  rrr: ' + c.rrr,
    ].join('\n');
  }

  // The bonus checker: replay ops, answer OK / KO / Error.
  function check(values, opsText) {
    const lines = opsText.split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const state = { a: values.map((v) => ({ value: v })), b: [] };
    for (const line of lines) {
      if (!OPS.includes(line)) return { answer: 'Error', reason: '"' + line + '" is not one of the 11 operations' };
      applyOp(state, line);
    }
    const sorted = state.b.length === 0 && isSorted(state.a);
    return { answer: sorted ? 'OK' : 'KO', reason: sorted ? 'a is sorted and b is empty' : state.b.length ? 'b is not empty' : 'a is not sorted' };
  }

  function randomValues(n, lo, hi) {
    const set = new Set();
    lo = lo === undefined ? -1000 : lo;
    hi = hi === undefined ? 1000 : hi;
    if (hi - lo + 1 < n) hi = lo + n * 3;
    while (set.size < n) set.add(lo + Math.floor(Math.random() * (hi - lo + 1)));
    return [...set];
  }

  // A list with a chosen amount of disorder: start sorted, swap random pairs.
  function valuesWithSwaps(n, swaps) {
    const v = Array.from({ length: n }, (_, i) => (i + 1) * 3);
    for (let k = 0; k < swaps; k++) {
      const i = Math.floor(Math.random() * n);
      const j = Math.floor(Math.random() * n);
      [v[i], v[j]] = [v[j], v[i]];
    }
    return v;
  }

  const PS = {
    OPS, parseIntStrict, parseCommandLine, splitShell, computeDisorder, Machine, applyOp,
    chunkStep, countBits, adaptiveChoice, run, benchText, check, randomValues, valuesWithSwaps,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = PS;
  else root.PS = PS;
})(typeof window !== 'undefined' ? window : globalThis);
