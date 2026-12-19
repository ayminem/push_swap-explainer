/* global PS */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Color of a rank: blue (small) → red (big). Readable in both themes.
  const rankColor = (rank, n) => 'hsl(' + Math.round(225 - (n > 1 ? rank / (n - 1) : 0) * 215) + ' 68% 48%)';

  // =========================== navigation ===========================
  const pages = $$('.page');
  const navLinks = $$('.sidebar a');
  const order = navLinks.map((a) => a.getAttribute('href').slice(1));
  const titleOf = (id) => navLinks.find((a) => a.getAttribute('href') === '#' + id).textContent;
  const onShow = {};

  function show() {
    let id = location.hash.slice(1) || 'overview';
    if (!order.includes(id)) id = 'overview';
    pages.forEach((p) => p.classList.toggle('shown', p.id === id));
    navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
    const i = order.indexOf(id);
    const prev = order[i - 1];
    const next = order[i + 1];
    $('#pager').innerHTML =
      (prev ? '<a class="prev" href="#' + prev + '"><span>← Previous</span>' + esc(titleOf(prev)) + '</a>' : '') +
      (next ? '<a class="next" href="#' + next + '"><span>Next →</span>' + esc(titleOf(next)) + '</a>' : '');
    $('#sidebar').classList.remove('open');
    window.scrollTo(0, 0);
    loadCodeIn($('#' + id));
    if (onShow[id]) onShow[id]();
  }
  window.addEventListener('hashchange', show);
  $('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

  // =========================== source code ===========================
  const fileCache = new Map();
  function getFile(path) {
    if (!fileCache.has(path)) {
      fileCache.set(path, fetch('/api/file?path=' + encodeURIComponent(path)).then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Could not read file');
        return data.text;
      }));
    }
    return fileCache.get(path);
  }

  const KW = new Set(['if', 'else', 'while', 'return', 'break', 'continue', 'sizeof', 'typedef', 'struct', 'enum', 'static', 'const', 'void', 'NULL']);
  const TYPES = new Set(['int', 'char', 'long', 'double', 'float', 'unsigned', 'size_t', 't_node', 't_stack', 't_ps', 't_bench', 't_strategy', 't_op']);
  function highlightC(src) {
    const re = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(^[ \t]*#[^\n]*)|(\b\d+\b)|([A-Za-z_]\w*)(?=\s*\()|([A-Za-z_]\w*)/gm;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(last, m.index));
      const t = esc(m[0]);
      if (m[1]) out += '<span class="tk-com">' + t.replace(/\n/g, '</span>\n<span class="tk-com">') + '</span>';
      else if (m[2]) out += '<span class="tk-str">' + t + '</span>';
      else if (m[3]) out += '<span class="tk-pre">' + t + '</span>';
      else if (m[4]) out += '<span class="tk-num">' + t + '</span>';
      else if (m[5]) out += KW.has(m[5]) ? '<span class="tk-kw">' + t + '</span>' : '<span class="tk-fn">' + t + '</span>';
      else if (KW.has(m[6])) out += '<span class="tk-kw">' + t + '</span>';
      else if (TYPES.has(m[6])) out += '<span class="tk-type">' + t + '</span>';
      else out += t;
      last = re.lastIndex;
    }
    return out + esc(src.slice(last));
  }
  const highlight = (path, text) => (/\.(c|h)$/.test(path) ? highlightC(text) : esc(text));

  // Drop the 42 header, keep the rest.
  const stripHeader = (text) => text.replace(/^\/\* \*+ \*\/\n(?:\/\*.*\*\/\n)*?\/\* \*+ \*\/\n\n?/, '');

  // Pull one function or typedef (with the comment just above it) out of a file.
  function extract(text, name) {
    const lines = text.split('\n');
    let start = -1;
    let end = -1;
    const typedefEnd = lines.findIndex((l) => new RegExp('^}\\s*' + name + ';').test(l));
    if (typedefEnd >= 0) {
      end = typedefEnd;
      start = end;
      while (start > 0 && !lines[start].startsWith('typedef')) start--;
    } else {
      const fnRe = new RegExp('^[A-Za-z_][\\w\\s\\*]*\\b' + name + '\\(');
      start = lines.findIndex((l) => fnRe.test(l) && !l.trim().endsWith(';'));
      if (start < 0) return null;
      end = start;
      while (end < lines.length && lines[end] !== '}') end++;
      if (start > 0 && lines[start - 1].trim() === '*/') {
        let c = start - 1;
        while (c > 0 && !lines[c].startsWith('/*')) c--;
        start = c;
      }
    }
    return lines.slice(start, end + 1).join('\n');
  }

  function loadCodeIn(root) {
    $$('pre.code[data-src]', root).forEach((pre) => {
      if (pre.dataset.loaded) return;
      pre.dataset.loaded = '1';
      const path = pre.dataset.src;
      pre.innerHTML = '<span class="file">' + esc(path) + '</span>loading…';
      getFile(path).then((text) => {
        let body = stripHeader(text).trim();
        let label = path;
        if (pre.dataset.fn) {
          const names = pre.dataset.fn.split('|');
          const parts = names.map((n) => extract(text, n)).filter(Boolean);
          if (parts.length) {
            body = parts.join('\n\n');
            label = path + ' — ' + names.join(', ');
          }
        }
        pre.innerHTML = '<span class="file">' + esc(label) + '</span>' + highlight(path, body);
      }).catch((e) => {
        pre.innerHTML = '<span class="file">' + esc(path) + '</span><span class="muted">' + esc(e.message) + '. Is the server running next to the push_swap folder?</span>';
      });
    });
  }

  // =========================== 2. playground ===========================
  const pg = { state: null, n: 0, log: [] };
  function pgReset() {
    const vals = PS.randomValues(5, 1, 20);
    const sorted = [...vals].sort((x, y) => x - y);
    pg.state = { a: vals.map((v) => ({ value: v, index: sorted.indexOf(v) })), b: [] };
    pg.n = vals.length;
    pg.log = [];
    pgRender();
  }
  function pgRender() {
    const li = (s) => s.map((x) => '<li style="background:' + rankColor(x.index, pg.n) + '">' + x.value + '</li>').join('');
    $('#pgA').innerHTML = li(pg.state.a);
    $('#pgB').innerHTML = li(pg.state.b);
    $('#pgCount').textContent = pg.log.length;
    $('#pgLog').textContent = pg.log.length ? pg.log.join(' ') : '—';
    const a = pg.state.a;
    const done = pg.state.b.length === 0 && a.every((x, i) => i === 0 || a[i - 1].value < x.value);
    const st = $('#pgStatus');
    st.textContent = done ? (pg.log.length ? 'Sorted in ' + pg.log.length + ' moves!' : 'Already sorted.') : 'Goal: sort a, empty b.';
    st.className = 'status' + (done ? ' ok' : '');
  }
  $$('.ops-table button[data-op]').forEach((btn) =>
    btn.addEventListener('click', () => {
      PS.applyOp(pg.state, btn.dataset.op);
      pg.log.push(btn.dataset.op);
      pgRender();
    })
  );
  $('#pgReset').addEventListener('click', pgReset);
  pgReset();

  // =========================== 4. try a command ===========================
  function tryRun() {
    const line = $('#tryInput').value;
    const args = PS.splitShell(line);
    const out = $('#tryOut');
    let html = '';
    if (args.length === 0) {
      html = '<span class="dimout">(no arguments: prints nothing, exit code 0)</span>';
    } else {
      const p = PS.parseCommandLine(args);
      if (!p.ok) {
        html = '<span class="stderr">Error</span>\n<span class="dimout">(on stderr, exit code 1. Reason: ' + esc(p.error) + ')</span>';
      } else {
        const r = PS.run(p.values, p.strategy);
        const shown = r.ops.slice(0, 300).join('\n');
        if (r.ops.length === 0) html = '<span class="dimout">(already sorted: prints nothing)</span>';
        else html = esc(shown) + (r.ops.length > 300 ? '\n<span class="dimout">… ' + (r.ops.length - 300) + ' more lines</span>' : '');
        if (p.bench) html += '\n<span class="stderr">' + esc(PS.benchText(r)) + '</span>';
        html += '\n<span class="dimout">(' + r.ops.length + ' moves' + (p.bench ? '; red lines are stderr' : '') + ', algorithm used: ' + r.algo + ')</span>';
      }
    }
    out.innerHTML = html;
  }
  $('#tryRun').addEventListener('click', tryRun);
  $('#tryInput').addEventListener('keydown', (e) => e.key === 'Enter' && tryRun());
  $$('[data-try]').forEach((b) => b.addEventListener('click', () => { $('#tryInput').value = b.dataset.try; tryRun(); }));
  tryRun();

  // =========================== 5. ranks ===========================
  (function rankDemo() {
    const vals = [42, -7, 1000, 3, 15];
    const sorted = [...vals].sort((x, y) => x - y);
    $('#rankDemo').innerHTML = '<table><tr><th>value</th>' + vals.map((v) => '<td>' + v + '</td>').join('') +
      '</tr><tr><th>smaller numbers</th>' + vals.map((v) => '<td>' + sorted.indexOf(v) + '</td>').join('') +
      '</tr><tr><th>index (rank)</th>' + vals.map((v) => '<td><b>' + sorted.indexOf(v) + '</b></td>').join('') + '</tr></table>';
  })();

  // =========================== 6. disorder ===========================
  function disorderCalc() {
    const nums = $('#disInput').value.trim().split(/\s+/).filter(Boolean).map(Number);
    const out = $('#disOut');
    if (nums.some((x) => !Number.isInteger(x))) {
      out.innerHTML = '<span class="muted">Type integers separated by spaces.</span>';
      return;
    }
    const d = PS.computeDisorder(nums);
    const wrong = [];
    for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) if (nums[i] > nums[j]) wrong.push('(' + nums[i] + ', ' + nums[j] + ')');
    const choice = PS.adaptiveChoice(d.disorder);
    out.innerHTML =
      '<p><b>' + d.mistakes + '</b> mistakes out of <b>' + d.pairs + '</b> pairs → disorder = <b>' + d.disorder.toFixed(4) + '</b> (' + (d.disorder * 100).toFixed(2) + '%)</p>' +
      (nums.length <= 14 && wrong.length ? '<p class="muted">Wrong pairs: ' + wrong.join(' ') + '</p>' : '') +
      '<p>Adaptive would run <code>--' + choice + '</code>.</p>';
  }
  $('#disInput').addEventListener('input', disorderCalc);
  disorderCalc();

  // =========================== mini visualizers ===========================
  // Explain the move about to be played, from the state before it.
  function explain(strategy, st, ctx, op) {
    const a = st.a;
    const b = st.b;
    if (strategy === 'simple') {
      if (op === 'pb') return a[0].value + ' is the smallest left in a → push it to b.';
      if ((op === 'ra' || op === 'rra') && a.length > 3) {
        const min = a.reduce((m, x) => (x.value < m.value ? x : m));
        return 'The smallest of a is ' + min.value + ' at position ' + a.indexOf(min) + ' → ' + (op === 'ra' ? 'top half: ra' : 'bottom half: rra (shorter)') + '.';
      }
      if (op === 'pa') return 'Push back: the top of b (' + b[0].value + ') is the biggest in b.';
      return 'Only 3 left in a: sort_three (' + op + ').';
    }
    if (strategy === 'medium') {
      if (ctx.phase === 1) {
        if (op === 'pb') return 'Rank ' + a[0].index + ' is inside the window [' + ctx.pushed + ', ' + (ctx.pushed + ctx.step) + ') → pb.';
        if (op === 'rb') return 'Rank ' + b[0].index + ' is below ' + (ctx.pushed - 1) + ' (a small one) → rb: send it to the bottom of b.';
        if (op === 'ra') return 'Rank ' + a[0].index + ' is not in [' + ctx.pushed + ', ' + (ctx.pushed + ctx.step) + ') yet → ra.';
      }
      const max = b.reduce((m, x) => (x.index > m.index ? x : m));
      if (op === 'pa') return 'The biggest of b (rank ' + max.index + ') is on top → pa.';
      return 'The biggest of b (rank ' + max.index + ') is at position ' + b.indexOf(max) + ' → ' + op + ' (shorter way).';
    }
    const bit = ctx.bit;
    if (op === 'pa') return 'Bit ' + bit + ' done: push everything back to a.';
    const r = a[0].index;
    const bin = r.toString(2).padStart(ctx.bits, '0');
    return 'Rank ' + r + ' = ' + bin + ' in binary, bit ' + bit + ' is ' + ((r >> bit) & 1) + ' → ' + op + '.';
  }

  function makeMini(el) {
    const strategy = el.dataset.strategy;
    const values = el.dataset.values.split(' ').map(Number);
    const n = values.length;
    const sorted = [...values].sort((x, y) => x - y);
    const fresh = () => ({ a: values.map((v) => ({ value: v, index: sorted.indexOf(v) })), b: [] });
    const result = PS.run(values, strategy);
    const ops = result.ops;
    let st;
    let pos;
    let ctx;
    let timer = null;
    el.innerHTML =
      '<div class="mv-stacks"><div><p class="stack-label">a</p><div class="mv-stack mv-a"></div></div><div><p class="stack-label">b</p><div class="mv-stack mv-b"></div></div></div>' +
      '<div class="mv-controls"><button class="mv-reset secondary">⏮</button><button class="mv-next">Next move</button><button class="mv-auto secondary">▶ Auto</button>' +
      '<span class="mv-op"></span></div><p class="mv-why"></p>';
    const bars = (s) => s.map((x) => '<div class="mv-bar" style="width:' + (18 + (82 * (x.index + 1)) / n) + '%;background:' + rankColor(x.index, n) + '">' + x.value + '</div>').join('');
    function render() {
      $('.mv-a', el).innerHTML = bars(st.a);
      $('.mv-b', el).innerHTML = bars(st.b);
      $('.mv-op', el).textContent = 'Move ' + pos + ' / ' + ops.length + (pos > 0 ? ' — last: ' + ops[pos - 1] : '');
      $('.mv-why', el).textContent = pos < ops.length ? 'Next: ' + explain(strategy, st, ctx, ops[pos]) : 'Done: a is sorted and b is empty.';
    }
    function reset() {
      st = fresh();
      pos = 0;
      ctx = { phase: 1, pushed: 0, step: PS.chunkStep(n), bit: 0, bits: PS.countBits(n) };
      render();
    }
    function next() {
      if (pos >= ops.length) return false;
      const op = ops[pos];
      PS.applyOp(st, op);
      if (strategy === 'medium') {
        if (op === 'pb') ctx.pushed++;
        if (st.a.length === 0) ctx.phase = 2;
      }
      // A radix pass ends when its pa moves have emptied b.
      if (strategy === 'complex' && op === 'pa' && st.b.length === 0) ctx.bit++;
      pos++;
      render();
      return true;
    }
    function stop() {
      clearInterval(timer);
      timer = null;
      $('.mv-auto', el).textContent = '▶ Auto';
    }
    $('.mv-reset', el).addEventListener('click', () => { stop(); reset(); });
    $('.mv-next', el).addEventListener('click', () => { stop(); next(); });
    $('.mv-auto', el).addEventListener('click', () => {
      if (timer) return stop();
      if (pos >= ops.length) reset();
      $('.mv-auto', el).textContent = '❚❚ Pause';
      timer = setInterval(() => { if (!next()) stop(); }, n > 10 ? 260 : 600);
    });
    reset();
  }
  $$('.mini-vis').forEach(makeMini);

  // =========================== 9. radix bits table ===========================
  (function bitsDemo() {
    const ranks = [5, 2, 7, 0, 6, 3, 1, 4];
    const bits = PS.countBits(ranks.length);
    let list = ranks.slice();
    const rows = [];
    const cell = (r, bit) => {
      const bin = r.toString(2).padStart(bits, '0');
      const k = bits - 1 - bit;
      return bit < 0 ? bin : bin.slice(0, k) + '<span class="bit1">' + bin[k] + '</span>' + bin.slice(k + 1);
    };
    rows.push('<tr><th>start (look at bit 0)</th>' + list.map((r) => '<td>' + r + '<br>' + cell(r, 0) + '</td>').join('') + '</tr>');
    for (let bit = 0; bit < bits; bit++) {
      const zeros = list.filter((r) => ((r >> bit) & 1) === 0);
      const ones = list.filter((r) => ((r >> bit) & 1) === 1);
      list = zeros.concat(ones);
      const nextBit = bit + 1 < bits ? bit + 1 : -1;
      rows.push('<tr><th>after bit ' + bit + (nextBit >= 0 ? ' (look at bit ' + nextBit + ')' : ' → sorted') + '</th>' + list.map((r) => '<td>' + r + '<br>' + cell(r, nextBit) + '</td>').join('') + '</tr>');
    }
    $('#bitsDemo').innerHTML = '<table>' + rows.join('') + '</table>';
  })();

  // =========================== 10. adaptive try ===========================
  function adaptiveTry() {
    const n = Number($('#adaN').value);
    const s = Number($('#adaS').value);
    const vals = PS.valuesWithSwaps(n, s);
    const d = PS.computeDisorder(vals).disorder;
    const choice = PS.adaptiveChoice(d);
    const count = (st) => PS.run(vals, st).ops.length;
    const row = (st) => '<tr' + (st === choice ? ' class="hit-row"' : '') + '><td><code>--' + st + '</code></td><td>' + count(st).toLocaleString() + '</td><td>' + (st === choice ? '← adaptive picks this' : '') + '</td></tr>';
    $('#adaOut').innerHTML = '<p>Disorder: <b>' + (d * 100).toFixed(2) + '%</b> → adaptive runs <code>--' + choice + '</code> and prints <b>' + count('adaptive').toLocaleString() + '</b> moves.</p>' +
      '<div class="table-wrap"><table><thead><tr><th>Strategy</th><th>Moves</th><th></th></tr></thead><tbody>' + ['simple', 'medium', 'complex'].map(row).join('') + '</tbody></table></div>';
  }
  $('#adaN').addEventListener('input', () => { $('#adaNOut').textContent = $('#adaN').value; });
  $('#adaS').addEventListener('input', () => { $('#adaSOut').textContent = $('#adaS').value; });
  $('#adaGo').addEventListener('click', adaptiveTry);
  adaptiveTry();

  // =========================== 11. bench sample ===========================
  $('#benchSample').textContent = PS.benchText(PS.run([4, 67, 3, 87, 23], 'adaptive'));

  // =========================== 12. checker ===========================
  function checkerRun() {
    const p = PS.parseCommandLine(PS.splitShell($('#ckNums').value));
    const out = $('#ckOut');
    if (!p.ok || p.bench || p.strategy !== 'adaptive') {
      out.innerHTML = '<span class="stderr">Error</span>\n<span class="dimout">(' + esc(p.ok ? 'the checker takes no flags' : p.error) + ')</span>';
      return;
    }
    let text = $('#ckOps').value.replace(/\r/g, '');
    if (text !== '' && !text.endsWith('\n')) text += '\n';
    const r = PS.check(p.values, text);
    out.innerHTML = (r.answer === 'Error' ? '<span class="stderr">Error</span>' : esc(r.answer)) + '\n<span class="dimout">(' + esc(r.reason) + ')</span>';
  }
  $('#ckRun').addEventListener('click', checkerRun);
  checkerRun();

  // =========================== big visualizer ===========================
  const vis = { values: [], ops: [], pos: 0, st: null, snaps: [], playing: false, acc: 0, last: 0, n: 0 };
  const canvas = $('#visCanvas');
  const ctx2d = canvas.getContext('2d');
  const SNAP_EVERY = 256;

  function visMakeValues() {
    const n = Math.max(1, Math.min(500, Number($('#visN').value) || 100));
    $('#visN').value = n;
    const kind = $('#visOrder').value;
    if (kind === 'random') return PS.randomValues(n, -100000, 100000);
    if (kind === 'almost') return PS.valuesWithSwaps(n, Math.max(1, Math.round(n / 25)));
    if (kind === 'half') return PS.valuesWithSwaps(n, Math.round(n / 5));
    return Array.from({ length: n }, (_, i) => n - i);
  }
  function visLoad(values) {
    vis.values = values;
    vis.n = values.length;
    const strategy = $('#visStrategy').value;
    const r = PS.run(values, strategy);
    vis.ops = r.ops;
    vis.result = r;
    const sorted = [...values].sort((x, y) => x - y);
    const rank = new Map(sorted.map((v, i) => [v, i]));
    vis.start = { a: values.map((v) => ({ value: v, index: rank.get(v) })), b: [] };
    vis.snaps = [];
    visSeek(0);
    const used = r.algo;
    $('#visInfo').innerHTML = '<b>' + vis.n + '</b> numbers · disorder <b>' + (r.disorder.disorder * 100).toFixed(2) + '%</b> · <code>--' + strategy + '</code>' +
      (strategy === 'adaptive' ? ' → runs <b>' + used + '</b>' : vis.n <= 5 && used !== strategy ? ' (≤ 5 numbers: selection sort)' : '') +
      ' · <b>' + r.ops.length.toLocaleString() + '</b> moves';
    $('#visBench').textContent = PS.benchText(r);
    visPause();
  }
  const cloneState = (s) => ({ a: s.a.slice(), b: s.b.slice() });
  function visSeek(target) {
    target = Math.max(0, Math.min(vis.ops.length, target));
    // Build snapshots lazily, then replay from the nearest one.
    if (!vis.snaps.length) vis.snaps.push(cloneState(vis.start));
    let k = Math.min(Math.floor(target / SNAP_EVERY), vis.snaps.length - 1);
    let st = cloneState(vis.snaps[k]);
    let p = k * SNAP_EVERY;
    while (p < target) {
      PS.applyOp(st, vis.ops[p]);
      p++;
      if (p % SNAP_EVERY === 0 && vis.snaps.length === p / SNAP_EVERY) vis.snaps.push(cloneState(st));
    }
    vis.st = st;
    vis.pos = target;
    visDraw();
  }
  function visForward(steps) {
    let p = vis.pos;
    const end = Math.min(vis.ops.length, p + steps);
    while (p < end) {
      PS.applyOp(vis.st, vis.ops[p]);
      p++;
      if (p % SNAP_EVERY === 0 && vis.snaps.length === p / SNAP_EVERY) vis.snaps.push(cloneState(vis.st));
    }
    vis.pos = p;
  }
  function visDraw() {
    const W = canvas.width;
    const H = canvas.height;
    const css = getComputedStyle(document.documentElement);
    ctx2d.clearRect(0, 0, W, H);
    const gap = 24;
    const half = (W - gap) / 2;
    const n = vis.n || 1;
    const bh = H / n;
    const drawStack = (s, x0) => {
      for (let i = 0; i < s.length; i++) {
        const it = s[i];
        ctx2d.fillStyle = rankColor(it.index, n);
        const w = Math.max(2, ((it.index + 1) / n) * half);
        ctx2d.fillRect(x0, i * bh, w, Math.max(1, bh - (bh > 4 ? 1 : 0)));
        if (bh >= 14) {
          ctx2d.fillStyle = '#fff';
          ctx2d.font = Math.min(12, bh - 3) + 'px ui-monospace, monospace';
          ctx2d.textBaseline = 'middle';
          ctx2d.fillText(String(it.value), x0 + 4, i * bh + bh / 2);
        }
      }
    };
    ctx2d.fillStyle = css.getPropertyValue('--line');
    ctx2d.fillRect(half + gap / 2 - 1, 0, 2, H);
    drawStack(vis.st.a, 0);
    drawStack(vis.st.b, half + gap);
    $('#visPos').textContent = 'move ' + vis.pos.toLocaleString() + ' / ' + vis.ops.length.toLocaleString() + ' · a: ' + vis.st.a.length + ' · b: ' + vis.st.b.length;
    visOpsStrip();
  }
  let stripPending = false;
  function visOpsStrip() {
    if (stripPending) return;
    stripPending = true;
    requestAnimationFrame(() => {
      stripPending = false;
      const from = Math.max(0, vis.pos - 120);
      const to = Math.min(vis.ops.length, vis.pos + 240);
      let html = from > 0 ? '<span class="done">… ' + from + ' earlier</span> ' : '';
      for (let i = from; i < to; i++) html += '<span class="' + (i < vis.pos - 1 ? 'done' : i === vis.pos - 1 ? 'now' : '') + '">' + vis.ops[i] + '</span> ';
      if (to < vis.ops.length) html += ' <span class="done">… ' + (vis.ops.length - to) + ' more</span>';
      if (!vis.ops.length) html = '<span class="done">No moves: the list is already sorted.</span>';
      const strip = $('#visOps');
      strip.innerHTML = html;
      const now = $('.now', strip);
      if (now) strip.scrollTop = now.offsetTop - strip.offsetTop - 60;
      else if (vis.pos === 0) strip.scrollTop = 0;
    });
  }
  const opsPerSecond = () => Math.round(1.5 * Math.pow(1.095, Number($('#visSpeed').value)));
  function visTick(t) {
    if (!vis.playing) return;
    const dt = vis.last ? (t - vis.last) / 1000 : 0;
    vis.last = t;
    vis.acc += dt * opsPerSecond();
    const steps = Math.floor(vis.acc);
    if (steps > 0) {
      vis.acc -= steps;
      visForward(steps);
      visDraw();
    }
    if (vis.pos >= vis.ops.length) return visPause();
    requestAnimationFrame(visTick);
  }
  function visPlay() {
    if (vis.pos >= vis.ops.length) visSeek(0);
    vis.playing = true;
    vis.last = 0;
    vis.acc = 0;
    $('#visPlay').textContent = '❚❚ Pause';
    requestAnimationFrame(visTick);
  }
  function visPause() {
    vis.playing = false;
    $('#visPlay').textContent = '▶ Play';
  }
  $('#visPlay').addEventListener('click', () => (vis.playing ? visPause() : visPlay()));
  $('#visStep').addEventListener('click', () => { visPause(); visForward(1); visDraw(); });
  $('#visBack').addEventListener('click', () => { visPause(); visSeek(vis.pos - 1); });
  $('#visStart').addEventListener('click', () => { visPause(); visSeek(0); });
  $('#visEnd').addEventListener('click', () => { visPause(); visSeek(vis.ops.length); });
  $('#visNew').addEventListener('click', () => visLoad(visMakeValues()));
  $('#visStrategy').addEventListener('change', () => visLoad(vis.values));
  $('#visUse').addEventListener('click', () => {
    const p = PS.parseCommandLine(PS.splitShell($('#visCustom').value));
    if (!p.ok) { $('#visInfo').innerHTML = '<span style="color:var(--err)">Error: ' + esc(p.error) + '</span>'; return; }
    if (p.values.length > 500) { $('#visInfo').textContent = 'Use at most 500 numbers.'; return; }
    visLoad(p.values);
  });
  visLoad(visMakeValues());
  onShow.visualizer = visDraw;

  // =========================== 14. source browser ===========================
  let browserLoaded = false;
  onShow.code = function () {
    if (browserLoaded) return;
    browserLoaded = true;
    fetch('/api/files').then((r) => r.json()).then((data) => {
      if (data.error) throw new Error(data.error);
      $('#projPath').textContent = data.project + '/';
      const byDir = {};
      data.files.forEach((f) => {
        const i = f.lastIndexOf('/');
        const dir = i < 0 ? '.' : f.slice(0, i);
        (byDir[dir] = byDir[dir] || []).push(f);
      });
      const list = $('#fileList');
      list.innerHTML = Object.keys(byDir).sort().map((dir) =>
        '<div class="dir">' + esc(dir === '.' ? '/' : dir + '/') + '</div>' +
        byDir[dir].map((f) => '<button data-file="' + esc(f) + '">' + esc(f.slice(f.lastIndexOf('/') + 1)) + '</button>').join('')
      ).join('');
      $$('button[data-file]', list).forEach((b) => b.addEventListener('click', () => openFile(b.dataset.file)));
      openFile(data.files.includes('src/main.c') ? 'src/main.c' : data.files[0]);
    }).catch((e) => { $('#fileList').textContent = e.message; });
  };
  function openFile(path) {
    $$('#fileList button').forEach((b) => b.classList.toggle('active', b.dataset.file === path));
    const view = $('#fileView');
    view.innerHTML = 'loading…';
    getFile(path).then((text) => {
      const lines = highlight(path, text.replace(/\n$/, '')).split('\n');
      view.innerHTML = '<span class="file">' + esc(path) + ' · ' + lines.length + ' lines</span>' +
        lines.map((l, i) => '<span class="ln">' + (i + 1) + '</span>' + l).join('\n');
      view.scrollTop = 0;
    }).catch((e) => { view.textContent = e.message; });
  }

  show();
})();
