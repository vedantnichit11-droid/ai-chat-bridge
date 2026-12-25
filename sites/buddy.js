// The buddy: Mr Octi, a small octopus on the page that shows what the extension is doing. bridge.js tells it with feel('search'),
// and puts its messages in a speech bubble next to it.
// While it works with ChatGPT, Gemini or Claude it grows an extra arm for each of them, in their color: feel('search', ['gemini']).
// It is drawn here pixel by pixel, so there are no picture files. You can drag it, pet it, and switch it off in the popup.
// When nothing happens it hums or blows bubbles now and then, and around Christmas and New Year it wears a hat.
globalThis.__acbBuddy ??= (() => {
  /** What it wears on that day: a Santa hat in December, a party hat around New Year, and nothing for the rest of the year. */
  const hatOn = (day) => { const [month, date] = [day.getMonth() + 1, day.getDate()]; return (month === 12 && date === 31) || (month === 1 && date < 3) ? 'party' : month === 12 ? 'santa' : ''; };
  const HAT = hatOn(new Date());
  const UP = HAT ? 8 : 0; // room for the hat, above everything else
  const W = 56;
  const H = 50 + UP;
  const SIZE = 1.5; // screen pixels for each drawn pixel
  const SHARP = 3; // the canvas has twice as many pixels as the screen shows, so 1.5 still looks even
  const TICK = 220;
  const SLEEPY = 120000; // falls asleep after two quiet minutes
  const SHORT = { hi: 2600, happy: 5000, dizzy: 8000, sad: 8000, love: 3000, yawn: 2600, hum: 5200, bubbles: 4400, snow: 5200 }; // these moods pass by themselves
  const BORED = ['hum', 'bubbles', ...(HAT === 'santa' ? ['snow', 'snow'] : [])]; // what it does now and then when nothing happens
  const PAUSE = [20000, 45000]; // between two of those, at least and at most
  const COLORS = { line: '#2c1a4d', body: '#a77bf3', light: '#d9c4ff', dark: '#8456d8', eye: '#21123d', white: '#ffffff', sun: '#ffc247',
    green: '#2fae5f', gray: '#8496a8', glass: '#cfe8ff', purple: '#7a4fd0', blue: '#087fe5', cheek: '#ff8fbd', chatgpt: '#19b58a', gemini: '#4a8cff', claude: '#f08a4b', red: '#e23b41', wine: '#b0252d', heart: '#ff4f87', snow: '#7db9f5' };
  const LETTERS = { H: ['x.x', 'x.x', 'xxx', 'x.x', 'x.x'], I: ['xxx', '.x.', '.x.', '.x.', 'xxx'], Z: ['xxxx', '..x.', '.x..', 'xxxx'], z: ['xxx', '..x', '.x.', 'xxx'],
    heart: ['xx.xx', 'xxxxx', '.xxx.', '..x..'], note: ['.xxx', '.x.x', '.x..', 'xx..', 'xx..'], flake: ['.x.', 'xxx', '.x.'],
    '?': ['.xxxx.', 'xx..xx', '....xx', '...xx.', '..xx..', '......', '..xx..'] };
  // Where an arm goes, from the middle of the head outwards. For the left arm this is mirrored. Two arms and six legs make eight.
  const ARMS = { down: [[9, 5], [14, 7], [19, 5], [20, 1], [18, 0]], up: [[9, 4], [15, 2], [18, -3], [18, -9]], wave: [[9, 4], [15, 2], [20, -2], [22, -8]],
    over: [[9, 3], [15, -2], [15, -9], [9, -12]], flat: [[9, 6], [17, 9], [22, 9], [23, 7]], extra: [[8, -1], [13, -2], [17, -6], [18, -12], [18, -15]] };
  // The legs, with the ground at 0. The tips curl.
  const LEGS = [[[2, -12], [2, -4], [3, 0], [6, 0]], [[5, -12], [8, -5], [11, -1], [15, -1], [16, -3]], [[8, -13], [13, -8], [18, -6], [22, -7], [22, -10], [20, -10]]];
  const HANGING = [[[2, -12], [2, -6], [3, 0]], [[5, -12], [8, -7], [8, -1]], [[8, -13], [12, -9], [13, -4]]]; // while you hold it
  const GROUND = 47;
  const GROW = 6; // moments until an extra arm is at its full length

  /**
   * Draws one moment of a mood. Returns a list of W x H color names, '' where it is empty.
   * tucked: it has more to say. apps: which assistants it is working with, such as ['gemini']. gaze: where it looks, such as [-1, 0] for left.
   */
  function draw(mood, t, tucked = false, apps = [], gaze = [0, 0]) {
    const grid = Array(W * H).fill('');
    const set = (x, y, c) => { x = Math.round(x); y = Math.round(y) + UP; if (x >= 0 && x < W && y >= 0 && y < H) grid[y * W + x] = c; };
    const get = (x, y) => (x >= 0 && x < W && y + UP >= 0 && y + UP < H ? grid[(y + UP) * W + x] : '');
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
        const [x, y] = [i % W, Math.floor(i / W) - UP];
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!get(x + a, y + b)) set(x + a, y + b, 'line');
      });
    };
    const above = (y) => y - UP; // for what is over its head: higher if it wears a hat
    const thing = (paint) => { const before = grid.slice(); paint(); outline(before); };

    const asleep = mood === 'sleep';
    const slow = Math.floor(t / 4) % 2;
    const quick = t % 2;
    const busy = ['search', 'happy', 'hi', 'held'].includes(mood);
    const foot = 28; // the legs stay where they are when it sways
    const cx = foot + (mood === 'hum' ? [0, 1, 2, 1, 0, -1, -2, -1][t % 8] : 0);
    const cy = (asleep ? 35 : 26) - (mood === 'happy' ? [0, 2, 3, 1][t % 4] : mood === 'sad' ? -1 : busy ? quick : asleep ? 0 : slow);
    const reach = ['search', 'found'].includes(mood) ? apps.slice(0, 2) : []; // an extra arm for each of these

    // ---- Body ----
    const one = reach.length < 2; // with two extra arms there is no room for a magnifying glass
    const [left, right] = { hi: ['down', quick ? 'up' : 'wave'], happy: quick ? ['up', 'wave'] : ['wave', 'up'], carry: ['over', 'over'], search: ['down', one ? 'up' : 'down'],
      sleep: ['flat', 'flat'], held: ['wave', 'wave'], yawn: ['down', 'up'], love: ['down', 'down'], snow: ['wave', 'down'] }[mood] || ['down', 'down'];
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
      if (mood === 'held') { thing(() => stroke(HANGING[n].map(([x, y], i) => [foot + side * x + (i > 1 ? quick * 2 - 1 : 0), GROUND + y]), 3, 'body')); return; }
      thing(() => stroke(asleep ? [[cx + side * 7, 42], [cx + side * 13, 45], [cx + side * 18, 46]] : leg.map(([x, y], i) => [foot + side * x, GROUND + y + (i > 2 ? lift : 0)]), 3, 'body'));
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

    if (HAT) thing(() => {
      const y = cy - (asleep ? 10 : 12); // just above the head
      if (HAT === 'party') {
        for (let k = 0; k < 7; k++) rect(cx - 6 + Math.ceil(k * 0.8), y - k, 13 - 2 * Math.ceil(k * 0.8), 1, k % 4 < 2 ? 'blue' : 'sun');
        disc(cx, y - 7, 1, 1, 'red');
        return;
      }
      // The tip falls over to the right, with a white ball that swings a little.
      const swing = busy || mood === 'hum' ? quick : slow;
      for (let k = 0; k < 7; k++) rect(cx - 8 + k + (k >> 2), y - k, 16 - k - (k >> 1), 1, 'red');
      stroke([[cx + 3, y - 5], [cx + 8, y - 4], [cx + 11, y - 1 + swing]], 3, 'red');
      stroke([[cx - 2, y - 1], [cx + 5, y - 3]], 1, 'wine');
      rect(cx - 9, y, 19, 3, 'white');
      disc(cx + 12, y + 2 + swing, 3, 3, 'line');
      disc(cx + 12, y + 2 + swing, 2, 2, 'white');
    });

    // ---- Face ----
    const eyes = (paint) => [-8, 5].forEach((x) => paint(cx + x, cy));
    const blink = (mood === 'idle' && (t % 23 === 0 || t % 69 === 2)) || (mood === 'hum' && t % 8 > 1) || mood === 'yawn' || asleep;
    const look = mood === 'search' ? (one && !reach.length ? [-1, 0, 1, 0] : [-1, -1, 0, 1])[Math.floor(t / 3) % 4] : ['idea', 'puzzled', 'think', 'bubbles'].includes(mood) ? 1 : ['idle', 'hi', 'found', 'snow'].includes(mood) ? gaze[0] : 0;
    const tilt = ['think', 'snow'].includes(mood) ? -1 : mood === 'sad' ? 1 : ['idle', 'hi', 'found'].includes(mood) ? gaze[1] : 0;
    if (blink) eyes((x, y) => { set(x, y + 2, 'eye'); rect(x + 1, y + 3, 2, 1, 'eye'); set(x + 3, y + 2, 'eye'); });
    else if (mood === 'happy' || mood === 'love') eyes((x, y) => { set(x, y + 3, 'eye'); set(x, y + 2, 'eye'); rect(x + 1, y + 1, 2, 1, 'eye'); set(x + 3, y + 2, 'eye'); set(x + 3, y + 3, 'eye'); });
    else if (mood === 'dizzy') eyes((x, y) => { for (const i of [0, 1, 2, 3]) { set(x + i, y + i, 'eye'); set(x + 3 - i, y + i, 'eye'); } });
    else if (mood === 'held') eyes((x, y) => { // wide open
      disc(x + 1.5, y + 1.5, 3, 3, 'eye');
      disc(x + 1.5, y + 1.5, 2, 2, 'white');
      rect(x + 1, y + 1 + quick, 2, 2, 'eye');
    });
    else eyes((x, y) => {
      y += tilt;
      rect(x + look, y, 4, 5, 'eye');
      for (const [a, b] of [[0, 0], [3, 0], [0, 4], [3, 4]]) set(x + look + a, y + b, 'body');
      rect(x + look + 1, y + 1, 2, 1, 'white');
      set(x + look + 1, y + 2, 'white');
    });
    if (mood === 'sad') { set(cx - 8, cy - 1, 'eye'); rect(cx - 7, cy - 2, 2, 1, 'eye'); set(cx + 8, cy - 1, 'eye'); rect(cx + 6, cy - 2, 2, 1, 'eye'); } // eyebrows
    for (const x of [-11, 8]) rect(cx + x - (mood === 'love' && x > 0 ? 1 : 0), cy + 5, mood === 'love' ? 4 : 3, 2, 'cheek');
    const mouth = (points) => points.forEach(([x, y]) => set(cx + x, cy + y, 'eye'));
    if (['hi', 'happy', 'found'].includes(mood)) { rect(cx - 2, cy + 4, 5, 1, 'eye'); rect(cx - 1, cy + 5, 3, 1, 'cheek'); set(cx - 2, cy + 5, 'eye'); set(cx + 2, cy + 5, 'eye'); rect(cx - 1, cy + 6, 3, 1, 'eye'); }
    else if (mood === 'yawn') { const wide = t > 1 && t < 9 ? 2 : 1; disc(cx, cy + 7, wide, wide + 1, 'eye'); rect(cx - 1, cy + 7 + wide, 3, 1, 'cheek'); }
    else if (mood === 'held') { disc(cx, cy + 7, 1, 2, 'eye'); }
    else if (mood === 'snow') { rect(cx - 2, cy + 4, 5, 2, 'eye'); rect(cx - 1, cy + 5, 3, 3, 'cheek'); } // with its tongue out
    else if (mood === 'sad') mouth([[-2, 7], [-1, 6], [0, 6], [1, 6], [2, 7]]);
    else if (mood === 'think') mouth([[-1, 5], [0, 5], [1, 5], [2, 4]]);
    else if (mood === 'dizzy') mouth([[-2, 6], [-1, 5], [0, 6], [1, 5], [2, 6]]);
    else if (['puzzled', 'search', 'bubbles'].includes(mood)) { rect(cx - 1, cy + 4, 2, 2, 'eye'); }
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
      thing(() => { disc(cx, above(5), 4, 4, 'sun'); rect(cx - 1, above(9), 3, 2, 'gray'); });
      rect(cx - 2, above(3), 1, 2, 'white');
      if (slow) for (const [x, y] of [[-8, 6], [-7, 6], [7, 6], [8, 6], [-6, 1], [6, 1]]) set(cx + x, above(y), 'sun');
    }
    if (mood === 'found') thing(() => stroke([[cx - 5, above(cy - 18)], [cx - 2, above(cy - 15)], [cx + 5, above(cy - 22)]], 3, 'green'));
    if (mood === 'puzzled') letter('?', cx + 16, 6 + slow, 'blue');
    if (mood === 'carry') {
      thing(() => rect(cx - 8, cy - 24, 17, 11, 'white'));
      rect(cx - 8, cy - 24, 17, 2, apps[0] || 'purple');
      for (const [y, w] of [[-20, 12], [-18, 9], [-16, 11]]) rect(cx - 6, cy + y, w, 1, 'gray');
    }
    if (mood === 'dizzy') for (let a = 0; a < 14; a += 0.15) set(cx + Math.cos(a + t / 2) * (1 + a * 0.55), above(7) + Math.sin(a + t / 2) * (0.5 + a * 0.28), 'purple');
    if (mood === 'happy') for (const [x, y, at] of [[4, 10, 0], [51, 9, 1], [28, 7, 1], [14, 5, 0], [41, 4, 0]]) if (at === quick) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) set(x + a, above(y) + b, 'sun');
    if (tucked && mood !== 'hi') {
      const [x, y] = reach.length ? [cx - 6, above(4)] : [2, 4]; // above the head if an arm is in the way
      thing(() => { rect(x, y, 13, 7, 'white'); rect(x + 9, y + 7, 2, 1, 'white'); });
      for (const i of [0, 1, 2]) rect(x + 2 + i * 4, y + 3, 2, 2, Math.floor(t / 2) % 4 === i ? 'body' : 'line');
    }
    if (asleep) {
      letter('z', cx + 12, above(21) - slow, 'blue');
      letter('Z', cx + 17, above(13) - slow, 'purple');
    }
    // These rise from its side, one after another, and start again at the bottom.
    const rising = (n, from, to, every) => from - ((t + n * every) % (from - to));
    if (mood === 'love') [[4, 0], [47, 1], [9, 2], [43, 3]].forEach(([x, n]) => letter('heart', x + (Math.floor(t / 2) + n) % 2, rising(n, 20, 4, 4), 'heart'));
    if (mood === 'hum') [[46, 0], [5, 1], [50, 2]].forEach(([x, n]) => letter('note', x + (Math.floor(t / 2) + n) % 2, rising(n, 20, 3, 6), ['blue', 'purple', 'heart'][n]));
    if (mood === 'bubbles') [[44, 2], [49, 1], [46, 3]].forEach(([x, r], n) => { const y = rising(n, 24, 4, 7); thing(() => disc(x + (Math.floor(t / 2) + n) % 2, y, r, r, 'glass')); if (r > 1) set(x - 1, y - 1, 'white'); });
    if (mood === 'snow') [[5, 0], [14, 1], [42, 2], [50, 3]].forEach(([x, n]) => letter('flake', x + (Math.floor(t / 3) + n) % 2, 1 + ((t + n * 7) % 26), 'snow'));
    if (mood === 'think') {
      thing(() => rect(40, 4, 13, 7, 'white'));
      thing(() => rect(39, 13, 2, 2, 'white'));
      for (let i = 0; i <= Math.floor(t / 2) % 4 && i < 3; i++) rect(42 + i * 4, 7, 2, 2, 'body');
    }
    if (mood === 'sad') { const y = cy + 6 + (t % 6); rect(cx + 7, y, 2, 2, 'blue'); set(cx + 7, y - 1, 'blue'); }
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
  canvas.title = 'I’m Mr Octi. Click me for questions and help. Drag me anywhere. I like to be petted, too. To hide me, open Crosstalk and look in Options.';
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
  let gaze = [0, 0]; // where your mouse is
  let gazed = 0;
  let quiet = Date.now(); // since when nothing happened
  let yawned = false;
  const pause = () => PAUSE[0] + Math.random() * (PAUSE[1] - PAUSE[0]);
  let bored = quiet + pause(); // when it does something by itself
  const calm = () => ['idle', 'sleep', 'hi', 'happy', 'sad', 'love', 'yawn', 'held', ...BORED].includes(mood); // otherwise it is busy, and that is more important
  let listen = {}; // bridge.js: click, and move for when it is somewhere else, or gone
  function paint() {
    pen.clearRect(0, 0, canvas.width, canvas.height);
    draw(mood, still.matches ? GROW : t, tucked, apps, gaze).forEach((c, i) => { if (c) { pen.fillStyle = COLORS[c]; pen.fillRect((i % W) * SHARP, Math.floor(i / W) * SHARP, SHARP, SHARP); } });
  }
  /** `others`: the assistants this is about. Without it, they stay the same until it is done. */
  function feel(next, others) {
    // A happy or dizzy moment is not cut short because the box closes.
    if (next === 'idle' && SHORT[mood] && Date.now() - since < SHORT[mood]) return;
    if (others && others.join() !== apps.join()) t = 1;
    apps = others || (['idle', 'sleep', 'hi'].includes(next) ? [] : apps);
    quiet = Date.now();
    yawned = false;
    become(next);
  }
  /** Changes how it looks. Something it does by itself does not keep it awake, so only feel() counts as that. */
  function become(next) {
    if (next !== mood) t = 1;
    mood = next;
    since = Date.now();
    paint();
  }
  setInterval(() => {
    if (!on || document.hidden) return;
    if (!host.isConnected) document.documentElement.append(host); // some pages clear everything while they start
    const now = Date.now();
    if (SHORT[mood] && now - since > SHORT[mood]) become('idle');
    if (mood === 'idle' && now - quiet > SLEEPY) { apps = []; become('sleep'); }
    if (still.matches) return;
    if (now - gazed > 4000) gaze = [0, 0];
    if (mood === 'idle' && !tucked) {
      if (!yawned && now - quiet > SLEEPY - 15000) { yawned = true; become('yawn'); }
      else if (now > bored) { bored = now + pause(); become(BORED[Math.floor(Math.random() * BORED.length)]); }
    }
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
    else if (calm()) feel('hi'); // while it is busy, it stays busy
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
  // Its eyes follow your mouse.
  window.addEventListener('pointermove', (e) => {
    if (!on || held) return;
    const { x, y } = where();
    const [far, down] = [e.clientX - x - (W * SIZE) / 2, e.clientY - y - (H * SIZE) / 2];
    gaze = [Math.abs(far) > 40 ? Math.sign(far) : 0, Math.abs(down) > 60 ? Math.sign(down) : 0];
    gazed = Date.now();
  }, { passive: true, capture: true });
  // Petting: the mouse goes back and forth over it, without a button.
  let strokes = [];
  let way = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons || held || !e.movementX || Math.sign(e.movementX) === way) return;
    way = Math.sign(e.movementX);
    strokes = [...strokes.filter((at) => Date.now() - at < 1500), Date.now()];
    if (strokes.length > 3 && calm()) { strokes = []; feel('love'); }
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    const { left, top } = canvas.getBoundingClientRect();
    let moved = false;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const move = (m) => {
      if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
      if (!moved && calm()) feel('held');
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
        if (mood === 'held') feel('idle');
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

  return { feel, draw, hatOn, HAT, COLORS, W, H, get mood() { return mood; }, get apps() { return apps; }, get gaze() { return gaze; },
    watch(listeners) { listen = listeners; },
    /** Where it is on the screen, or null if it is switched off. */
    at: () => (on && host.isConnected ? new DOMRect(where().x, where().y, W * SIZE, H * SIZE) : null),
    tuck(yes) { tucked = yes; paint(); } };
})();
