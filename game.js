(() => {
  'use strict';

  // Show any runtime error visibly instead of silently freezing.
  window.addEventListener('error', (ev) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;max-width:90vw;background:#b00;color:#fff;font:13px monospace;padding:8px 12px;border-radius:8px;white-space:pre-wrap';
    d.textContent = 'JS ERROR: ' + (ev.message || ev.error) + '\n' + (ev.filename || '') + ':' + (ev.lineno || '');
    document.body.appendChild(d);
  });
  console.log('Mermaid (underwater) build v3 loaded');

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  // ---------- UI refs ----------
  const scoreEl = document.getElementById('score');
  const levelEl = document.getElementById('level');
  const startPanel = document.getElementById('startPanel');
  const overPanel = document.getElementById('overPanel');
  const finalScoreEl = document.getElementById('finalScore');
  const bestScoreEl = document.getElementById('bestScore');
  const medalEl = document.getElementById('medal');
  const muteBtn = document.getElementById('mute');

  // ---------- Responsive scaling ----------
  function resize() {
    const margin = 24;
    const maxH = window.innerHeight - margin * 2;
    const maxW = window.innerWidth - margin * 2;
    const scale = Math.min(maxW / W, maxH / H, 1.15);
    canvas.style.width = (W * scale) + 'px';
    canvas.style.height = (H * scale) + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- Audio (Web Audio API, no assets) ----------
  let audioCtx = null, muted = false;
  function ac() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx;
  }
  function tone(freq, dur, type = 'square', vol = 0.12, slideTo = null) {
    if (muted) return;
    try {
      const a = ac();
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, a.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
      g.gain.setValueAtTime(vol, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
      o.connect(g); g.connect(a.destination);
      o.start(); o.stop(a.currentTime + dur);
    } catch (e) { /* ignore */ }
  }
  const sfx = {
    flap:  () => tone(520, 0.12, 'square', 0.10, 380),
    score: () => { tone(880, 0.09, 'sine', 0.14); setTimeout(() => tone(1180, 0.10, 'sine', 0.14), 70); },
    hit:   () => tone(180, 0.18, 'sawtooth', 0.18, 60),
    die:   () => { tone(300, 0.2, 'sawtooth', 0.14, 90); setTimeout(() => tone(160, 0.3, 'sawtooth', 0.14, 50), 120); },
    levelup: () => { tone(660, 0.10, 'triangle', 0.13); setTimeout(() => tone(880, 0.10, 'triangle', 0.13), 90); setTimeout(() => tone(1320, 0.14, 'triangle', 0.13), 180); }
  };
  muteBtn.addEventListener('click', () => {
    muted = !muted;
    muteBtn.textContent = muted ? '🔇' : '🔊';
  });

  // ---------- Constants ----------
  const GRAVITY = 0.22;          // gentler fall
  const FLAP = -5.6;             // softer jump so the bird doesn't shoot up
  const MAX_FALL = 6.5;          // terminal velocity cap so it never plummets
  const PIPE_W = 70;
  const GAP = 190;               // a touch more room between pipes
  const PIPE_SPACING = 240;
  const GROUND_H = 96;
  const FLOOR_Y = H - GROUND_H;

  // ---------- Difficulty (speed ramps up over time) ----------
  const BASE_SPEED = 2.2;        // starting pipe speed
  const MAX_SPEED = 6.0;         // cap
  const SPEED_STEP = 0.35;       // speed added per level
  const POINTS_PER_LEVEL = 5;    // pipes passed before next level
  let pipeSpeed = BASE_SPEED;
  let level = 1;

  function speedForScore(s) {
    const lv = Math.floor(s / POINTS_PER_LEVEL) + 1;
    return { level: lv, speed: Math.min(MAX_SPEED, BASE_SPEED + (lv - 1) * SPEED_STEP) };
  }

  // ---------- State ----------
  const STATE = { READY: 0, PLAY: 1, OVER: 2 };
  let state = STATE.READY;
  let best = +(localStorage.getItem('flappy_best') || 0);

  const bird = { x: 120, y: H / 2, vy: 0, r: 17, rot: 0, wing: 0, wingDir: 1, animTime: 0 };
  let pipes = [];
  let particles = [];
  let score = 0;
  let frame = 0;
  let scrollX = 0;
  let flash = 0;   // white flash on hit
  let shake = 0;   // screen shake
  let dayPhase = 0;

  // Parallax decoration — fish drifting through the water (replaces clouds)
  const FISH_COLORS = ['255,140,66', '255,210,90', '255,120,150', '120,220,200', '160,140,255'];
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({
      x: Math.random() * W, y: 40 + Math.random() * 220,
      s: 0.5 + Math.random() * 0.8, sp: 0.15 + Math.random() * 0.25,
      c: FISH_COLORS[(Math.random() * FISH_COLORS.length) | 0]
    });
  }
  // Rising bubbles in the water column (replaces stars)
  const stars = [];
  for (let i = 0; i < 50; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * FLOOR_Y, r: Math.random() * 1.6 + 0.4, tw: Math.random() * Math.PI * 2 });
  }

  // Multi-layer parallax scroll offsets (each layer scrolls at a fraction of pipe speed)
  const parallax = { mountains: 0, hills: 0, bushes: 0 };
  const PX = { mountains: 0.15, hills: 0.30, bushes: 0.55 };

  // Pre-generated silhouette skylines so they look consistent but natural
  function makeSkyline(count, minH, maxH, seed) {
    const pts = [];
    let r = seed;
    const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
    const step = (W + 200) / count;
    for (let i = 0; i <= count; i++) {
      pts.push({ x: i * step - 100, h: minH + rnd() * (maxH - minH) });
    }
    return pts;
  }
  const mountains = makeSkyline(6, 110, 200, 12345);
  const hills = makeSkyline(9, 60, 120, 67890);

  // ---------- Setup helpers ----------
  function reset() {
    bird.y = H / 2; bird.vy = 0; bird.rot = 0; bird.animTime = 0;
    pipes = []; particles = []; score = 0; frame = 0; scrollX = 0;
    pipeSpeed = BASE_SPEED; level = 1;
    parallax.mountains = parallax.hills = parallax.bushes = 0;
    scoreEl.textContent = '0';
    levelEl.textContent = 'LEVEL 1';
    const startX = W + 80;
    for (let i = 0; i < 4; i++) addPipe(startX + i * PIPE_SPACING);
  }

  function addPipe(x) {
    const minTop = 70;
    const maxTop = FLOOR_Y - GAP - 90;
    const top = minTop + Math.random() * (maxTop - minTop);
    pipes.push({ x, top, passed: false });
  }

  function flap() {
    if (state === STATE.READY) { startGame(); }
    if (state !== STATE.PLAY) return;
    bird.vy = FLAP;
    sfx.flap();
    for (let i = 0; i < 5; i++) {
      particles.push({
        x: bird.x - 10, y: bird.y + 6,
        vx: -1 - Math.random() * 1.5, vy: (Math.random() - 0.5) * 2,
        life: 1, r: 2 + Math.random() * 3, c: '255,255,255'
      });
    }
  }

  function startGame() {
    ac(); // unlock audio on user gesture
    reset();
    bird.vy = FLAP * 0.6; // gentle initial lift so the bird never starts by dropping
    state = STATE.PLAY;
    levelEl.style.opacity = '1';
    startPanel.classList.add('hidden');
    overPanel.classList.add('hidden');
  }

  function gameOver() {
    if (state === STATE.OVER) return;
    state = STATE.OVER;
    flash = 1; shake = 14;
    sfx.hit();
    setTimeout(() => sfx.die(), 130);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      particles.push({
        x: bird.x, y: bird.y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1,
        life: 1, r: 2 + Math.random() * 4,
        c: Math.random() > .5 ? '255,211,61' : '255,140,66'
      });
    }
    best = Math.max(best, score);
    localStorage.setItem('flappy_best', best);
    finalScoreEl.textContent = score;
    bestScoreEl.textContent = best;
    medalEl.textContent = medalFor(score);
    levelEl.style.opacity = '0';
    setTimeout(() => overPanel.classList.remove('hidden'), 650);
  }

  function medalFor(s) {
    if (s >= 40) return '🏆 PLATINUM LEGEND';
    if (s >= 25) return '🥇 GOLD';
    if (s >= 15) return '🥈 SILVER';
    if (s >= 5)  return '🥉 BRONZE';
    return 'Keep practicing!';
  }

  // ---------- Update ----------
  function update() {
    frame++;
    dayPhase = (Math.sin(frame * 0.0015) + 1) / 2;

    for (const c of clouds) {
      c.x -= c.sp * (state === STATE.PLAY ? 1 : 0.4);
      if (c.x < -80) { c.x = W + 60; c.y = 40 + Math.random() * 220; }
    }

    if (state === STATE.PLAY) {
      bird.vy += GRAVITY;
      if (bird.vy > MAX_FALL) bird.vy = MAX_FALL;
      bird.y += bird.vy;
      bird.rot = Math.max(-0.5, Math.min(1.4, bird.vy * 0.05));
      scrollX += pipeSpeed;

      // parallax layers scroll relative to current pipe speed
      parallax.mountains += pipeSpeed * PX.mountains;
      parallax.hills += pipeSpeed * PX.hills;
      parallax.bushes += pipeSpeed * PX.bushes;

      for (const p of pipes) {
        p.x -= pipeSpeed;
        if (!p.passed && p.x + PIPE_W < bird.x) {
          p.passed = true;
          score++;
          scoreEl.textContent = score;
          scoreEl.classList.add('pop');
          setTimeout(() => scoreEl.classList.remove('pop'), 90);
          sfx.score();
          // difficulty ramp
          const d = speedForScore(score);
          if (d.level > level) {
            level = d.level;
            sfx.levelup();
            levelEl.textContent = 'LEVEL ' + level;
            levelEl.classList.add('bump');
            setTimeout(() => levelEl.classList.remove('bump'), 220);
          }
          pipeSpeed = d.speed;
        }
      }
      if (pipes.length && pipes[0].x < -PIPE_W) pipes.shift();
      const last = pipes[pipes.length - 1];
      if (last && last.x < W - PIPE_SPACING) addPipe(last.x + PIPE_SPACING);

      // collisions
      if (bird.y + bird.r > FLOOR_Y) { bird.y = FLOOR_Y - bird.r; gameOver(); }
      if (bird.y - bird.r < 0) { bird.y = bird.r; bird.vy = 0; }
      for (const p of pipes) {
        if (bird.x + bird.r > p.x && bird.x - bird.r < p.x + PIPE_W) {
          if (bird.y - bird.r < p.top || bird.y + bird.r > p.top + GAP) {
            gameOver(); break;
          }
        }
      }
    } else if (state === STATE.READY) {
      bird.y = H / 2 + Math.sin(frame * 0.08) * 10;
    } else if (state === STATE.OVER) {
      if (bird.y + bird.r < FLOOR_Y) {
        bird.vy += GRAVITY;
        bird.y += bird.vy;
        bird.rot = Math.min(1.6, bird.rot + 0.08);
      } else {
        bird.y = FLOOR_Y - bird.r;
      }
    }

    // wing flap animation (continuous, speeds up as the bird rises)
    bird.animTime += 0.35 + Math.max(0, -bird.vy) * 0.03;

    for (const pt of particles) {
      pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.12; pt.life -= 0.02;
    }
    particles = particles.filter(p => p.life > 0);

    if (flash > 0) flash -= 0.05;
    if (shake > 0) shake *= 0.85;
    for (const s of stars) s.tw += 0.05;
  }

  // ---------- Draw ----------
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (c1, c2, t) => [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t))
  ];

  function drawBackground() {
    // Deep water gradient: brighter near the surface, darker toward the depths.
    const top = mix([56, 170, 205], [12, 60, 120], dayPhase);
    const bot = mix([18, 90, 140], [4, 24, 60], dayPhase);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgb(${top[0]},${top[1]},${top[2]})`);
    g.addColorStop(1, `rgb(${bot[0]},${bot[1]},${bot[2]})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Sunlight rays filtering down from the surface
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rayAlpha = 0.10 * (1 - dayPhase * 0.7);
    for (let i = 0; i < 5; i++) {
      const rx = ((i * 110 + parallax.mountains * 0.3) % (W + 160)) - 80;
      ctx.fillStyle = `rgba(180,235,255,${rayAlpha})`;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + 40, 0);
      ctx.lineTo(rx + 90, FLOOR_Y);
      ctx.lineTo(rx + 10, FLOOR_Y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Rising bubbles drifting up through the water column
    for (const s of stars) {
      const tw = 0.5 + 0.5 * Math.sin(s.tw);
      ctx.strokeStyle = `rgba(220,245,255,${0.25 + tw * 0.4})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r + 0.6, 0, 7); ctx.stroke();
    }

    // Fish swimming by (parallax foreground swimmers)
    for (const c of clouds) drawFish(c.x, c.y, c.s, c.c);

    // ---- Seabed parallax (back to front) ----
    drawSkyline(mountains, parallax.mountains, FLOOR_Y, mountainColor());
    drawSkyline(hills, parallax.hills, FLOOR_Y, hillColor());
    drawBushes(parallax.bushes, FLOOR_Y);
  }

  function mountainColor() {
    const c = mix([40, 90, 120], [12, 35, 70], dayPhase);
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function hillColor() {
    const c = mix([45, 120, 130], [20, 60, 80], dayPhase);
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  // Draw a repeating silhouette skyline that scrolls with the given offset
  function drawSkyline(pts, offset, baseY, color) {
    const span = W + 200;
    const shift = -(offset % span);
    ctx.fillStyle = color;
    for (let pass = 0; pass < 2; pass++) {
      const ox = shift + pass * span;
      ctx.beginPath();
      ctx.moveTo(ox + pts[0].x, baseY);
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[Math.min(i + 1, pts.length - 1)];
        const midX = ox + (a.x + b.x) / 2;
        ctx.lineTo(ox + a.x, baseY - a.h);
        ctx.quadraticCurveTo(ox + a.x, baseY - a.h, midX, baseY - (a.h + b.h) / 2);
      }
      ctx.lineTo(ox + pts[pts.length - 1].x, baseY);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Nearest parallax layer: seaweed clumps swaying on the seabed
  function drawBushes(offset, baseY) {
    const c = mix([40, 130, 90], [18, 70, 55], dayPhase);
    ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    ctx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    ctx.lineCap = 'round';
    const span = 90;
    const shift = -(offset % span);
    for (let x = shift - span; x < W + span; x += span) {
      // a little cluster of wavy seaweed blades
      for (let b = 0; b < 3; b++) {
        const bx = x + 18 + b * 24;
        const sway = Math.sin(frame * 0.03 + bx * 0.05) * 7;
        const hgt = 34 + (b % 2) * 16;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(bx, baseY);
        ctx.quadraticCurveTo(bx + sway, baseY - hgt * 0.6, bx + sway * 1.4, baseY - hgt);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
  }

  function drawFish(x, y, s, color) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(s, s);
    const wob = Math.sin(frame * 0.12 + x * 0.05) * 0.18;
    ctx.rotate(wob);
    ctx.fillStyle = `rgba(${color},.9)`;
    // body
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 9, 0, 0, 7);
    ctx.fill();
    // tail fin (points back, to the right, since fish drift leftward)
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(26, -8);
    ctx.lineTo(26, 8);
    ctx.closePath();
    ctx.fill();
    // eye
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-8, -2, 2.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#23303a';
    ctx.beginPath(); ctx.arc(-9, -2, 1.1, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawPipes() {
    for (const p of pipes) {
      drawPipe(p.x, 0, p.top, true);
      drawPipe(p.x, p.top + GAP, FLOOR_Y - (p.top + GAP), false);
    }
  }

  function drawPipe(x, y, h, flip) {
    const grad = ctx.createLinearGradient(x, 0, x + PIPE_W, 0);
    grad.addColorStop(0, '#d9477e');
    grad.addColorStop(0.3, '#ff77a9');
    grad.addColorStop(0.55, '#ff5f93');
    grad.addColorStop(1, '#b8316a');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, PIPE_W, h);
    ctx.strokeStyle = 'rgba(110,20,60,.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 0.5, y, PIPE_W - 1, h);

    // coral end cap (the mouth of the column nearest the gap)
    const capH = 26, capOver = 5;
    const capY = flip ? y + h - capH : y;
    ctx.fillStyle = grad;
    ctx.fillRect(x - capOver, capY, PIPE_W + capOver * 2, capH);
    ctx.strokeRect(x - capOver + 0.5, capY + 0.5, PIPE_W + capOver * 2 - 1, capH - 1);

    // little coral bumps along the cap rim for an organic reef look
    ctx.fillStyle = '#ffd0e2';
    const bumpY = flip ? capY : capY + capH;
    for (let bx = x - capOver + 8; bx < x + PIPE_W + capOver - 4; bx += 16) {
      ctx.beginPath(); ctx.arc(bx, bumpY, 4, 0, 7); ctx.fill();
    }

    // soft highlight stripe
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.fillRect(x + 8, y, 8, h);
  }

  function drawBird() {
    ctx.save();
    ctx.translate(bird.x, bird.y);
    ctx.rotate(bird.rot);

    const flapPhase = Math.sin(bird.animTime);

    // ---- Mermaid tail (behind the body), swishes with the flap animation ----
    ctx.save();
    ctx.translate(-6, 4);
    ctx.rotate(flapPhase * 0.35);

    // tail body (curved, scaly) from waist back to the fluke
    const tg = ctx.createLinearGradient(-30, 0, 6, 0);
    tg.addColorStop(0, '#19c8b0');
    tg.addColorStop(0.6, '#1fb6c9');
    tg.addColorStop(1, '#2e8fd6');
    ctx.fillStyle = tg;
    ctx.strokeStyle = '#0e6f8a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(4, -9);
    ctx.quadraticCurveTo(-18, -10, -24, -2);
    ctx.quadraticCurveTo(-18, 8, 4, 9);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // tail fluke (the fin), wags a little extra
    ctx.save();
    ctx.translate(-24, -2);
    ctx.rotate(-flapPhase * 0.25);
    ctx.fillStyle = '#2fd6c0';
    ctx.strokeStyle = '#0e6f8a';
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.quadraticCurveTo(-14, -14, -18, -9);
    ctx.quadraticCurveTo(-8, -2, -6, 0);
    ctx.quadraticCurveTo(-8, 2, -18, 9);
    ctx.quadraticCurveTo(-14, 14, 2, 0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();

    // scale texture on the tail
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 1;
    for (let i = -18; i <= 0; i += 6) {
      ctx.beginPath();
      ctx.arc(i, -3, 3.2, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.arc(i, 3, 3.2, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();

    // ---- Torso (skin) ----
    ctx.fillStyle = '#f6c9a8';
    ctx.strokeStyle = '#d39b78';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, bird.r * 0.78, bird.r * 0.95, 0, 0, 7);
    ctx.fill(); ctx.stroke();

    // shell/bikini top
    ctx.fillStyle = '#ff5fa2';
    ctx.beginPath(); ctx.arc(3, 1, 4.5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(9, 2, 4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#d63b80';
    ctx.beginPath(); ctx.moveTo(3, -3); ctx.lineTo(9, -2); ctx.stroke();

    // arm
    ctx.strokeStyle = '#f6c9a8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, -2);
    ctx.quadraticCurveTo(12, 4 + flapPhase * 2, 10, 11);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // ---- Head ----
    ctx.fillStyle = '#f9d2b3';
    ctx.strokeStyle = '#d39b78';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(7, -13, 8.5, 0, 7); ctx.fill(); ctx.stroke();

    // flowing hair (behind & over the head, drifts with motion)
    ctx.fillStyle = '#9b3bd6';
    ctx.beginPath();
    ctx.moveTo(7, -21);
    ctx.quadraticCurveTo(-6, -20, -10, -6 + flapPhase * 2);
    ctx.quadraticCurveTo(-2, -10, 1, -14);
    ctx.quadraticCurveTo(-3, -6, 0, -2 + flapPhase * 2);
    ctx.quadraticCurveTo(4, -10, 5, -12);
    ctx.quadraticCurveTo(2, -18, 7, -21);
    ctx.closePath();
    ctx.fill();
    // hair cap on top
    ctx.beginPath();
    ctx.arc(7, -14, 8.8, Math.PI * 1.05, Math.PI * 2.05);
    ctx.fill();

    // face: eye, lips
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(11, -14, 2.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#23303a';
    ctx.beginPath(); ctx.arc(12, -14, 1.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#d8557a';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(12, -9, 2, 0.1, Math.PI - 0.1); ctx.stroke();

    ctx.restore();
  }

  function drawGround() {
    ctx.fillStyle = '#e3d2a0';
    ctx.fillRect(0, FLOOR_Y, W, GROUND_H);
    const gg = ctx.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + 18);
    gg.addColorStop(0, '#f0e3b8'); gg.addColorStop(1, '#cbb678');
    ctx.fillStyle = gg;
    ctx.fillRect(0, FLOOR_Y, W, 18);

    const off = (scrollX % 32);
    ctx.fillStyle = 'rgba(120,90,40,.10)';
    for (let x = -off; x < W; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, FLOOR_Y + 18);
      ctx.lineTo(x + 16, FLOOR_Y + 18);
      ctx.lineTo(x + 16 - 12, FLOOR_Y + GROUND_H);
      ctx.lineTo(x - 12, FLOOR_Y + GROUND_H);
      ctx.fill();
    }
    // scattered shells / pebbles on the sand
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    for (let x = -off; x < W; x += 64) {
      ctx.beginPath(); ctx.arc(x + 20, FLOOR_Y + 40, 2.5, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 44, FLOOR_Y + 64, 2, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.2)';
    ctx.beginPath(); ctx.moveTo(0, FLOOR_Y + 18); ctx.lineTo(W, FLOOR_Y + 18); ctx.stroke();
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.fillStyle = `rgba(${p.c},${Math.max(0, p.life)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    }
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > 0.3) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);

    drawBackground();
    drawPipes();
    drawParticles();
    drawBird();
    drawGround();

    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${flash})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------- Game loop (fixed timestep, frame-rate independent) ----------
  const STEP = 1000 / 60;   // target 60 updates per second
  let lastTime = 0;
  let acc = 0;

  function loop(now) {
    if (!lastTime) lastTime = now;
    let delta = now - lastTime;
    lastTime = now;
    if (delta > 250) delta = 250; // clamp after tab switches / stalls

    acc += delta;
    let steps = 0;
    while (acc >= STEP && steps < 5) { // cap catch-up steps to avoid spiral
      update();
      acc -= STEP;
      steps++;
    }
    render();
    requestAnimationFrame(loop);
  }

  // ---------- Input ----------
  function onTap(e) {
    if (e) e.preventDefault();
    if (state === STATE.OVER) return; // retry via button / Space
    flap();
  }
  // pointerdown covers mouse, touch and pen with a single reliable event
  canvas.addEventListener('pointerdown', onTap);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (state === STATE.OVER) { startGame(); return; }
      flap();
    }
  });
  document.getElementById('playBtn').addEventListener('click', startGame);
  document.getElementById('retryBtn').addEventListener('click', startGame);

  // ---------- Init ----------
  bestScoreEl.textContent = best;
  levelEl.style.opacity = '0';
  reset();
  state = STATE.READY;
  requestAnimationFrame(loop);
})();
