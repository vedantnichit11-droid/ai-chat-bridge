// The buddy: Mr Octi, a small octopus on the page that shows what the extension is doing. bridge.js tells it with feel('search'),
// and puts its messages in a speech bubble next to it.
// While it works with ChatGPT, Gemini or Claude it grows an extra arm for each of them, in their color: feel('search', ['gemini']).
// It is drawn here pixel by pixel, so there are no picture files. You can drag it, and switch it off in the popup.
globalThis.__acbBuddy ??= (() => {
  const W = 56;
  const H = 50;
  const SIZE = 1.5; // screen pixels for each drawn pixel
  const SHARP = 3; // the canvas has twice as many pixels as the screen shows, so 1.5 still looks even
  const TICK = 220;
  const SLEEPY = 120000; // falls asleep after two quiet minutes
  const SHORT = { hi: 2600, happy: 5000, dizzy: 8000 }; // these moods pass by themselves
  const COLORS = { line: '#2c1a4d', body: '#a77bf3', light: '#d9c4ff', dark: '#8456d8', eye: '#21123d', white: '#ffffff', sun: '#ffc247',
    green: '#2fae5f', gray: '#8496a8', glass: '#cfe8ff', purple: '#7a4fd0', blue: '#087fe5', cheek: '#ff8fbd', chatgpt: '#19b58a', gemini: '#4a8cff', claude: '#f08a4b' };
  const LETTERS = { H: ['x.x', 'x.x', 'xxx', 'x.x', 'x.x'], I: ['xxx', '.x.', '.x.', '.x.', 'xxx'], Z: ['xxxx', '..x.', '.x..', 'xxxx'], z: ['xxx', '..x', '.x.', 'xxx'],
    '?': ['.xxxx.', 'xx..xx', '....xx', '...xx.', '..xx..', '......', '..xx..'] };
  // Where an arm goes, from the middle of the head outwards. For the left arm this is mirrored. Two arms and six legs make eight.
  const ARMS = { down: [[9, 5], [14, 7], [19, 5], [20, 1], [18, 0]], up: [[9, 4], [15, 2], [18, -3], [18, -9]], wave: [[9, 4], [15, 2], [20, -2], [22, -8]],
    over: [[9, 3], [15, -2], [15, -9], [9, -12]], flat: [[9, 6], [17, 9], [22, 9], [23, 7]], extra: [[8, -1], [13, -2], [17, -6], [18, -12], [18, -15]] };
  // The legs, with the ground at 0. The tips curl.
  const LEGS = [[[2, -12], [2, -4], [3, 0], [6, 0]], [[5, -12], [8, -5], [11, -1], [15, -1], [16, -3]], [[8, -13], [13, -8], [18, -6], [22, -7], [22, -10], [20, -10]]];
  const GROUND = 47;
  const GROW = 6; // moments until an extra arm is at its full length

  /**
   * Draws one moment of a mood. Returns a list of W x H color names, '' where it is empty.
   * tucked: it has more to say. apps: which assistants it is working with, such as ['gemini'].
   */
  function draw(mood, t, tucked = false, apps = []) {
    const grid = Array(W * H).fill('');
    const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y >= 0 && y < H) grid[y * W + x] = c; };
    const get = (x, y) => (x >= 0 && x < W && y >= 0 && y < H ? grid[y * W + x] : '');
    const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
    const disc = (cx, cy, rx, ry, c) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / (rx + 0.5)) ** 2 + ((y - cy) / (ry + 0.5)) ** 2 < 1) set(x, y, c); };
    const stroke = (points, size, c) => points.slice(1).forEach(([x2, y2], n) => {
      const [x1, y1] = points[n];
      const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2);
      for (let i = 0; i <= steps; i++) rect(Math.round(x1 + ((x2 - x1) * i) / steps) - (size >> 1), Math.round(y1 + ((y2 - y1) * i) / steps) - (size >> 1), size, size, c);
    });
    const letter = (name, x, y, c) => LETTERS[name].forEach((row, j) => [...row].forEach((p, i) => { if (p === 'x') set(x + i, y + j, c); }));
    /** A dark line around everything drawn since \`before\`. */
    const outline = (before) => {
      const mine = grid.map((c, i) => c && c !== before[i]);
      mine.forEach((m, i) => {
        if (!m) return;
        const [x, y] = [i % W, Math.floor(i / W)];
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!get(x + a, y + b)) set(x + a, y + b, 'line');
      });
    };
    const thing = (paint) => { const before = grid.slice(); paint(); outline(before); };

    const asleep = mood === 'sleep';
    const slow = Math.floor(t / 4) % 2;
    const quick = t % 2;
    const busy = ['search', 'happy', 'hi'].includes(mood);
    const cx = 28;
    const cy = (asleep ? 35 : 26) - (busy ? quick : asleep ? 0 : slow);
    const reach = ['search', 'found'].includes(mood) ? apps.slice(0, 2) : []; // an extra arm for each of these

    // ---- Body ----
    const one = reach.length < 2; // with two extra arms there is no room for a magnifying glass
    const [left, right] = { hi: ['down', quick ? 'up' : 'wave'], happy: quick ? ['up', 'wave'] : ['wave', 'up'], carry: ['over', 'over'], search: ['down', one ? 'up' : 'down'],
      sleep: ['flat', 'flat'] }[mood] || ['down', 'down'];
    const along = (points, side) => points.map(([x, y]) => [cx + side * x, cy + y]);
    // Extra arms first, so they grow from behind the head. The far half has the color of the app.
    const tips = reach.map((app, n) => {
      const side = n ? 1 : -1;
      const full = along(ARMS.extra, side);
      const long = mood === 'search' ? Math.min(1, t / GROW) * (full.length - 1) : full.length - 1;
      const points = full.slice(0, Math.floor(long) + 1);
      if (long % 1) {
        const [[x1, y1], [x2, y2]] = [full[Math.floor(long)], full[Math.ceil(long)]];
        points.push([x1 + (x2 - x1) * (long % 1), y1 + (y2 - y1) * (long % 1)]);
      }
      const sway = mood === 'search' && long === full.length - 1 ? [0, 1, 1, 0, -1, -1][(Math.floor(t / 2) + n * 3) % 6] : 0;
      points[points.length - 1] = [points.at(-1)[0] + sway, points.at(-1)[1]];
      thing(() => { stroke(points.slice(0, 3), 3, 'body'); if (points.length > 2) stroke(points.slice(2), 3, app); });
      return { app, x: points.at(-1)[0], y: points.at(-1)[1], done: long === full.length - 1 };
    });
    for (const side of [-1, 1]) LEGS.forEach((leg, n) => {
      if (asleep && n < 2) return;
      const lift = !asleep && (busy ? quick : slow) === n % 2 ? -1 : 0; // the tips move a little
      thing(() => stroke(asleep ? [[cx + side * 7, 42], [cx + side * 13, 45], [cx + side * 18, 46]] : leg.map(([x, y], i) => [cx + side * x, GROUND + y + (i > 2 ? lift : 0)]), 3, 'body'));
    });
    thing(() => {
      stroke(along(ARMS[left], -1), 3, 'body');
      stroke(along(ARMS[right], 1), 3, 'body');
      if (asleep) {
        disc(cx, cy, 13, 9, 'body');
        rect(cx - 12, cy + 2, 25, 9, 'body');
      } else {
        disc(cx, cy, 12, 11, 'body');
        rect(cx - 9, cy + 7, 19, 5, 'body');
      }
    });
    grid.map((c, i) => c === 'body' && (grid[i + 1] === 'line' || grid[i + W] === 'line')).forEach((edge, i) => { if (edge) grid[i] = 'dark'; });
    // A shine on the left, and spots that take the color of the app.
    const top = cy - (asleep ? 7 : 9);
    rect(cx - 6, top + 1, 4, 1, 'light');
    rect(cx - 8, top + 2, 3, 2, 'light');
    set(cx - 9, top + 4, 'light');
    const spot = (n) => apps[n % (apps.length || 1)] || 'dark';
    disc(cx + 5, top + 2, 1, 1, spot(0));
    rect(cx + 8, top + 5, 2, 2, spot(1));
    rect(cx + 1, top + 1, 2, 1, spot(1));

    // ---- Face ----
    const eyes = (paint) => [-8, 5].forEach((x) => paint(cx + x, cy));
    const blink = (mood === 'idle' && t % 23 === 0) || asleep;
    const look = mood === 'search' ? (one && !reach.length ? [-1, 0, 1, 0] : [-1, -1, 0, 1])[Math.floor(t / 3) % 4] : mood === 'idea' || mood === 'puzzled' ? 1 : 0;
    if (blink) eyes((x, y) => { set(x, y + 2, 'eye'); rect(x + 1, y + 3, 2, 1, 'eye'); set(x + 3, y + 2, 'eye'); });
    else if (mood === 'happy') eyes((x, y) => { set(x, y + 3, 'eye'); set(x, y + 2, 'eye'); rect(x + 1, y + 1, 2, 1, 'eye'); set(x + 3, y + 2, 'eye'); set(x + 3, y + 3, 'eye'); });
    else if (mood === 'dizzy') eyes((x, y) => { for (const i of [0, 1, 2, 3]) { set(x + i, y + i, 'eye'); set(x + 3 - i, y + i, 'eye'); } });
    else eyes((x, y) => {
      rect(x + look, y, 4, 5, 'eye');
      for (const [a, b] of [[0, 0], [3, 0], [0, 4], [3, 4]]) set(x + look + a, y + b, 'body');
      rect(x + look + 1, y + 1, 2, 1, 'white');
      set(x + look + 1, y + 2, 'white');
    });
    for (const x of [-11, 8]) rect(cx + x, cy + 5, 3, 2, 'cheek');
    const mouth = (points) => points.forEach(([x, y]) => set(cx + x, cy + y, 'eye'));
    if (['hi', 'happy', 'found'].includes(mood)) { rect(cx - 2, cy + 4, 5, 1, 'eye'); rect(cx - 1, cy + 5, 3, 1, 'cheek'); set(cx - 2, cy + 5, 'eye'); set(cx + 2, cy + 5, 'eye'); rect(cx - 1, cy + 6, 3, 1, 'eye'); }
    else if (mood === 'dizzy') mouth([[-2, 6], [-1, 5], [0, 6], [1, 5], [2, 6]]);
    else if (['puzzled', 'search'].includes(mood)) { rect(cx - 1, cy + 4, 2, 2, 'eye'); }
    else if (asleep) mouth([[0, 5], [0, 6]]);
    else mouth([[-2, 4], [-1, 5], [0, 4], [1, 5], [2, 4]]);

    // ---- What it holds or thinks ----
    for (const { app, x, y, done } of tips) if (done) { // a page of that app
      thing(() => rect(x - 4, y - 7, 9, 9, 'white'));
      rect(x - 4, y - 7, 9, 2, app);
      for (const [j, w] of [[-4, 7], [-2, 5], [0, 6]]) rect(x - 3, y + j, w, 1, 'gray');
    }
    if (mood === 'hi') {
      thing(() => { rect(3, 5, 11, 9, 'white'); rect(11, 14, 2, 1, 'white'); });
      letter('H', 5, 7, 'line');
      letter('I', 9, 7, 'line');
    }
    if (mood === 'search' && one) thing(() => {
      const x = cx + 18 + [0, 1, 1, 0][Math.floor(t / 2) % 4];
      stroke([[x, cy - 9], [x, cy - 5]], 2, 'sun');
      disc(x, cy - 15, 5, 5, 'gray');
      disc(x, cy - 15, 3, 3, 'glass');
      set(x - 1, cy - 17, 'white');
    });
    if (mood === 'idea') {
      thing(() => { disc(cx, 5, 4, 4, 'sun'); rect(cx - 1, 9, 3, 2, 'gray'); });
      rect(cx - 2, 3, 1, 2, 'white');
      if (slow) for (const [x, y] of [[-8, 6], [-7, 6], [7, 6], [8, 6], [-6, 1], [6, 1]]) set(cx + x, y, 'sun');
    }
    if (mood === 'found') thing(() => stroke([[cx - 5, cy - 18], [cx - 2, cy - 15], [cx + 5, cy - 22]], 3, 'green'));
    if (mood === 'puzzled') letter('?', cx + 14, 6 + slow, 'blue');
    if (mood === 'carry') {
      thing(() => rect(cx - 8, cy - 24, 17, 11, 'white'));
      rect(cx - 8, cy - 24, 17, 2, apps[0] || 'purple');
      for (const [y, w] of [[-20, 12], [-18, 9], [-16, 11]]) rect(cx - 6, cy + y, w, 1, 'gray');
    }
    if (mood === 'dizzy') for (let a = 0; a < 14; a += 0.15) set(cx + Math.cos(a + t / 2) * (1 + a * 0.55), 7 + Math.sin(a + t / 2) * (0.5 + a * 0.28), 'purple');
    if (mood === 'happy') for (const [x, y, at] of [[4, 10, 0], [51, 9, 1], [28, 7, 1], [14, 5, 0], [41, 4, 0]]) if (at === quick) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) set(x + a, y + b, 'sun');
    if (tucked && mood !== 'hi') {
      const x = reach.length ? cx - 6 : 2; // above the head if an arm is in the way
      thing(() => { rect(x, 4, 13, 7, 'white'); rect(x + 9, 11, 2, 1, 'white'); });
      for (const i of [0, 1, 2]) rect(x + 2 + i * 4, 7, 2, 2, Math.floor(t / 2) % 4 === i ? 'body' : 'line');
    }
    if (asleep) {
      letter('z', cx + 12, 21 - slow, 'blue');
      letter('Z', cx + 17, 13 - slow, 'purple');
    }
    return grid;
  }

  // ---- On the page ----
  const host = document.createElement('div');
  const canvas = document.createElement('canvas');
  canvas.width = W * SHARP;
  canvas.height = H * SHARP;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'button');
  canvas.setAttribute('aria-label', 'Mr Octi: ready-made questions and help');
  canvas.title = 'I’m Mr Octi. Click me for questions and help. Drag me anywhere. To hide me, open AI Chat Bridge and look in Options.';
  Object.assign(canvas.style, { position: 'fixed', zIndex: 99998, width: `${W * SIZE}px`, height: `${H * SIZE}px`,
    cursor: 'grab', touchAction: 'none', userSelect: 'none' });
  host.attachShadow({ mode: 'closed' }).append(canvas);
  const pen = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  let on = false;
  let mood = 'idle';
  let since = Date.now(); // when this mood started
  let t = 1;
  let tucked = false;
  let apps = []; // the assistants it is working with
  let listen = {}; // bridge.js: click, and move for when it is somewhere else, or gone
  function paint() {
    pen.clearRect(0, 0, canvas.width, canvas.height);
    draw(mood, still.matches ? GROW : t, tucked, apps).forEach((c, i) => { if (c) { pen.fillStyle = COLORS[c]; pen.fillRect((i % W) * SHARP, Math.floor(i / W) * SHARP, SHARP, SHARP); } });
  }
  /** `others`: the assistants this is about. Without it, they stay the same until it is done. */
  function feel(next, others) {
    // A happy or dizzy moment is not cut short because the box closes.
    if (next === 'idle' && SHORT[mood] && Date.now() - since < SHORT[mood]) return;
    if (next !== mood || (others && others.join() !== apps.join())) t = 1;
    apps = others || (['idle', 'sleep', 'hi'].includes(next) ? [] : apps);
    mood = next;
    since = Date.now();
    paint();
  }
  setInterval(() => {
    if (!on || document.hidden) return;
    if (!host.isConnected) document.documentElement.append(host); // some pages clear everything while they start
    if (SHORT[mood] && Date.now() - since > SHORT[mood]) feel('idle');
    if (mood === 'idle' && Date.now() - since > SLEEPY) feel('sleep');
    if (still.matches) return;
    t++;
    paint();
  }, TICK);

  // It sticks to the edge: a corner, or the middle of a side. { x: 0, y: 0.5 } is the middle of the left side.
  const SPOTS = [0, 0.5, 1].flatMap((x) => [0, 0.5, 1].map((y) => ({ x, y }))).filter((s) => s.x !== 0.5 || s.y !== 0.5);
  const SIDE = 24; // left and right, next to the scroll bar
  const TOP = 12;
  let spot = { x: 1, y: 1 };
  let held = null; // { x, y } of its top left corner while you drag it
  const pixels = (s) => ({ x: Math.max(0, SIDE + s.x * (innerWidth - W * SIZE - 2 * SIDE)), y: Math.max(0, TOP + s.y * (innerHeight - H * SIZE - 2 * TOP)) });
  const nearest = (p) => SPOTS.map((s) => ({ s, far: Math.hypot(pixels(s).x - p.x, pixels(s).y - p.y) })).sort((a, b) => a.far - b.far)[0].s;
  const where = () => (held ? { x: Math.max(0, Math.min(held.x, innerWidth - W * SIZE)), y: Math.max(0, Math.min(held.y, innerHeight - H * SIZE)) } : pixels(spot));
  const store = (values) => { try { chrome.storage.local.set(values)?.catch?.(() => {}); } catch { /* the extension was updated */ } };
  function place() {
    const { x, y } = where();
    canvas.style.transition = held || still.matches ? 'none' : 'left .18s ease-out, top .18s ease-out';
    canvas.style.left = `${x}px`;
    canvas.style.top = `${y}px`;
    listen.move?.();
  }
  function press() {
    if (listen.click) listen.click();
    else if (['idle', 'sleep', 'hi', 'happy'].includes(mood)) feel('hi'); // while it is busy, it stays busy
  }
  window.addEventListener('resize', place);
  canvas.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor in the message box
  canvas.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    press();
  });
  canvas.addEventListener('pointerenter', () => { if (mood === 'sleep') feel('idle'); });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    const { left, top } = canvas.getBoundingClientRect();
    let moved = false;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const move = (m) => {
      if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
      moved = true;
      canvas.style.cursor = 'grabbing';
      held = { x: left + m.clientX - e.clientX, y: top + m.clientY - e.clientY };
      place();
    };
    const stop = (end) => {
      const cancelled = end.type === 'pointercancel';
      canvas.removeEventListener('pointermove', move);
      for (const kind of ['pointerup', 'pointercancel']) canvas.removeEventListener(kind, stop);
      canvas.style.cursor = 'grab';
      if (moved) {
        spot = nearest(where());
        held = null;
        place();
        store({ buddyAt: spot });
      } else if (!cancelled) press();
    };
    canvas.addEventListener('pointermove', move);
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, stop);
  });

  function show(yes) {
    on = yes;
    if (!yes) { host.remove(); listen.move?.(); return; }
    document.documentElement.append(host);
    place();
    if (mood === 'idle') feel('hi'); else paint(); // bridge.js may already have started something
  }
  chrome.storage.local.get(['buddy', 'buddyAt']).then(({ buddy, buddyAt }) => {
    // Before 0.18 the place was saved in pixels.
    if (Number.isFinite(buddyAt?.x) && Number.isFinite(buddyAt?.y)) spot = SPOTS.find((s) => s.x === buddyAt.x && s.y === buddyAt.y) || nearest(buddyAt);
    if (buddy !== false) show(true);
  }).catch(() => {});
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area === 'local' && changes.buddy) show(changes.buddy.newValue !== false);
  });

  return { feel, draw, COLORS, W, H, get mood() { return mood; }, get apps() { return apps; },
    watch(listeners) { listen = listeners; },
    /** Where it is on the screen, or null if it is switched off. */
    at: () => (on && host.isConnected ? new DOMRect(where().x, where().y, W * SIZE, H * SIZE) : null),
    tuck(yes) { tucked = yes; paint(); } };
})();
