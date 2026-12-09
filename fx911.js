// fx911.js — 시험용 재미 요소: 속도에 따라 엔진·배기 소리 + 발을 뗄 때 배기 '팝콘' 소리
// (2026-12-09 운전자 '911 효과음 이런거 속도에 따라서 막 가끔 팝콘 터지게하고 이런거 재미요소', '라우터 따로 빼서 테스트환경 주소 만들고')
//   - 시험 주소(…/911/ → ?fx=911)에서만 app.js 가 이 파일을 싣는다. 평소 주소에서는 이 파일을 받지도 않는다
//   - 소리는 모두 이 파일이 그때그때 만든다(오실레이터·잡음). 녹음한 실제 차 소리는 쓰지 않는다
//   - 앱이 속도를 알려 주면(window.__fx911.speed) 가상 변속기(8단)로 회전수를 정하고, 가속이면 크게·밝게, 발을 떼면 조용히 + 가끔 팝콘
//   - 소리 성격은 운전자가 준 참고(튜닝 배기를 단 V8 — '우렁차고 웅장')에 맞춘 낮고 굵은 V8 이 기본. 주소에 eng=f6 을 붙이면 수평대향 6기통
//   - 주소에 rev 를 붙이면(…/911/?rev) 달리지 않고도 들어 볼 수 있다: 알약을 누르면 가속 → 정속 → 발 떼기 → 감속을 되풀이
//   - 안내 음성이 나올 때는 줄인다(duck). 지도 왼쪽 위 작은 알약을 누르면 끔 → 작게 → 보통 → 크게
(() => {
  'use strict';
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || window.__fx911) return;

  const KPH = [0, 9.0, 15.2, 21.6, 28.5, 36.4, 45.5, 56.0, 70.0];   // 단마다 1000rpm 에 시속 몇 km
  // 엔진 종류: 폭발이 좌우 배기(0·1) 어느 쪽으로 나가는지의 차례가 소리 성격을 정한다.
  //   V8(크로스플레인)은 한쪽에서 두 번 잇달아 터지는 데가 있어 '두두둥' 하는 고르지 않은 박자, 6기통은 좌우가 번갈아 고르게
  const ENGS = {
    v8: { name: 'V8', cyl: 8, bank: [0, 1, 0, 1, 1, 0, 1, 0], bAmp: 0.55, bLate: 0.14, idle: 750, red: 6800, td: [95, 130], boom: [95, 6], body: [240, 6], raspF: 620, lpK: 0.8 },
    f6: { name: '911', cyl: 6, bank: [0, 1, 0, 1, 0, 1], bAmp: 0.58, bLate: 0, idle: 850, red: 7300, td: [78, 105], boom: [110, 4], body: [320, 6], raspF: 780, lpK: 1 },
  };
  const Q = new URLSearchParams(location.search), E = ENGS[Q.get('eng')] || ENGS.v8;
  const IDLE = E.idle, RED = E.red, TOP = KPH.length - 1, CYL = E.cyl;
  const VOLS = [0, 0.3, 0.6, 1], VOL_NAME = ['꺼짐', '작게', '보통', '크게'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 꽉 참 */ } } };

  const S = {
    vol: clamp(+(ls.get('fx911vol') || 1) | 0, 0, 3),
    tgt: 0, kmh: 0, acc: 0, lastKmh: 0, lastAt: 0,   // 앱이 준 속도 · 부드럽게 따라가는 속도 · 가속도(km/h/s)
    gear: 1, rpm: IDLE, thr: 0, load: 0, shiftAt: 0, cutUntil: 0, blipUntil: 0,
    stillSince: 0, overrunAt: 0, nextPop: 0, duckUntil: 0, pops: 0, shifts: 0, tickAt: 0,
    rev: Q.has('rev') ? 0 : null,   // 들어 보기(…?rev): null = 아님, 0 = 누르기를 기다림, 그 밖 = 시작한 때
  };

  let ctx = null, G = null;
  // 소리 뼈대 (처음 것은 톱니파·네모파를 겹쳐 '드릴 소리' 같았다 — 운전자 '드릴소린줄 알았네'):
  //   엔진 한 바퀴(크랭크 두 바퀴 = 실린더 수만큼 폭발)를 폭발 하나하나의 압력 파동으로 미리 만들어 두고(32바퀴, 폭발마다 세기·때가 조금씩 다름),
  //   회전수만큼 빠르게 되풀이해 튼다. 그 뒤 배기통 구실의 거르개(높은 소리 깎기 + 낮은 울림 둘)를 지나 둥글고 낮은 소리가 된다.
  //   좌우 배기의 세기·때를 다르게 해서 낮게 '부르르' 떠는 겹소리가 난다
  const FIR = 1024, NCYC = 32;
  function engineLoop(c) {
    const len = FIR * CYL * NCYC, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    const cyl = [1, 0.9, 0.96, 0.84, 1, 0.88, 0.93, 0.86];
    let lpn = 0;
    for (let i = 0; i < CYL * NCYC; i++) {
      const bank = E.bank[i % CYL], at = Math.round(i * FIR + (bank ? E.bLate * FIR : 0) + (Math.random() - 0.5) * FIR * 0.05);
      const amp = (bank ? E.bAmp : 1) * cyl[i % CYL] * (1 + (Math.random() - 0.5) * 0.24);
      const rise = 16, td = E.td[bank], n = Math.round(td * 7);
      for (let k = 0; k < n; k++) {
        const env = k < rise ? 0.5 - 0.5 * Math.cos(Math.PI * k / rise) : Math.exp(-(k - rise) / td);
        lpn += ((Math.random() * 2 - 1) - lpn) * 0.25;                 // 폭발에 실린 거친 바람 소리
        d[(at + k + len) % len] += amp * env * (1 + 0.55 * lpn);
      }
    }
    let mean = 0, pk = 0;
    for (let i = 0; i < len; i++) mean += d[i];
    mean /= len;
    for (let i = 0; i < len; i++) { d[i] -= mean; pk = Math.max(pk, Math.abs(d[i])); }
    for (let i = 0; i < len; i++) d[i] *= 0.9 / pk;
    return buf;
  }
  function build() {
    ctx = new AC();
    const master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    const out = ctx.createGain(); out.gain.value = 0.8;
    const an = ctx.createAnalyser(); an.fftSize = 8192;
    master.connect(comp); comp.connect(out); out.connect(an); an.connect(ctx.destination);

    const src = ctx.createBufferSource(); src.buffer = engineLoop(ctx); src.loop = true;
    const refRpm = ctx.sampleRate / (FIR * CYL) * 120;                 // 그대로 틀 때의 회전수 (48kHz 면 약 940)
    src.playbackRate.value = IDLE / refRpm;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = 0.7;
    const pre = ctx.createGain(); pre.gain.value = 0.6;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(1.5 * x) / Math.tanh(1.5); }
    shaper.curve = curve; shaper.oversample = '2x';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 450; lp.Q.value = 0.7;
    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 700; lp2.Q.value = 0.6;
    const boom = ctx.createBiquadFilter(); boom.type = 'peaking'; boom.frequency.value = E.boom[0]; boom.Q.value = 1; boom.gain.value = E.boom[1];
    const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = E.body[0]; body.Q.value = 1.2; body.gain.value = E.body[1];   // 배기통 울림
    const rasp = ctx.createBiquadFilter(); rasp.type = 'peaking'; rasp.frequency.value = E.raspF; rasp.Q.value = 1.4; rasp.gain.value = -2;   // 밟을 때만 거칠게
    const eng = ctx.createGain(); eng.gain.value = 0;
    src.connect(hp); hp.connect(pre); pre.connect(shaper); shaper.connect(lp); lp.connect(lp2); lp2.connect(boom); boom.connect(body); body.connect(rasp); rasp.connect(eng); eng.connect(master);
    src.start();

    // 팝콘용 잡음
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const popBus = ctx.createGain(); popBus.gain.value = 0.8; popBus.connect(master);
    G = { master, an, src, refRpm, pre, lp, lp2, rasp, eng, nb, popBus };
  }

  // 팝 한 발: 짧은 잡음(배기관 울림 띠) + 낮은 '툭'
  function pop(when, amp) {
    if (!ctx || !G || ctx.state !== 'running') return;
    const t = Math.max(ctx.currentTime + 0.005, when);
    const src = ctx.createBufferSource(); src.buffer = G.nb; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 170 + Math.random() * 560; bp.Q.value = 1.1 + Math.random() * 2.2;
    const g = ctx.createGain(), len = 0.045 + Math.random() * 0.075;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    src.connect(bp); bp.connect(g); g.connect(G.popBus);
    src.start(t, Math.random() * 1.6); src.stop(t + len + 0.05);
    const o = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(130 + Math.random() * 70, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.06);
    g2.gain.setValueAtTime(0.0001, t); g2.gain.linearRampToValueAtTime(amp * 0.7, t + 0.003); g2.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
    o.connect(g2); g2.connect(G.popBus); o.start(t); o.stop(t + 0.12);
    S.pops++;
  }
  // 팝콘: 여러 발이 불규칙하게 잇달아
  function crackle(n, spread, amp) {
    if (!ctx) return;
    let t = ctx.currentTime + 0.04;
    for (let i = 0; i < n; i++) { pop(t, amp * (0.45 + Math.random() * 0.55)); t += 0.035 + Math.random() * spread; }
  }

  const rpmIn = (gear, kmh) => kmh / KPH[gear] * 1000;
  function shift(to, now, blip) {
    S.gear = to; S.shiftAt = now; S.shifts++;
    if (blip) S.blipUntil = now + 0.16;       // 내려 변속: 회전수 맞추는 '웅'
    else S.cutUntil = now + 0.09;             // 올려 변속: 아주 짧게 힘이 끊김
  }

  function tick() {
    const wall = Date.now() / 1000, dt = clamp(wall - (S.tickAt || wall), 0.005, 0.25);
    S.tickAt = wall;
    // 앱 속도는 1초에 한 번쯤 온다 — 그 사이를 부드럽게 잇는다
    S.kmh += (S.tgt - S.kmh) * Math.min(1, dt * 2.2);
    if (S.tgt < 1 && S.kmh < 1.5) S.kmh = 0;
    const moving = S.kmh >= 1;
    if (moving) S.stillSince = 0; else if (!S.stillSince) S.stillSince = wall;

    // 가속 페달 어림: 정속에 필요한 만큼 + 가속도. 뚜렷이 줄고 있으면 발을 뗀 것(0)
    let thr = S.acc < -1.2 ? 0 : clamp(0.1 + S.kmh / 520 + S.acc / 7, 0, 1);
    if (!moving) thr = 0;
    const wasThr = S.thr;
    S.thr = thr;
    S.thrPeak = Math.max(thr, (S.thrPeak || 0) - dt * 0.12);   // 조금 전까지 밟고 있었나 (정속으로 달리다 뗀 것도 친다)
    const blip = wall < S.blipUntil;

    // 변속: 세게 밟을수록 높은 회전수까지 끌고, 발을 떼고 줄어들면 내려 변속(엔진 브레이크). 발을 뗀 동안은 올려 변속하지 않는다
    let rpm = moving ? rpmIn(S.gear, S.kmh) : IDLE;
    if (moving && wall - S.shiftAt > 0.6) {
      const up = thr === 0 ? 6800 : 2400 + Math.pow(thr, 1.2) * 4600, down = thr === 0 ? 1900 : 1350 + thr * 1500;
      const lower = S.gear > 1 && (S.gear > 2 || S.kmh < 12) ? rpmIn(S.gear - 1, S.kmh) : 1e9;
      if (rpm > up && S.gear < TOP) { shift(S.gear + 1, wall, false); if (thr > 0.6 && Math.random() < 0.35) pop(ctx ? ctx.currentTime + 0.05 : 0, 0.5); }
      else if (rpm < down && lower < 4800) { shift(S.gear - 1, wall, thr === 0); if (thr === 0 && Math.random() < 0.4) crackle(1 + (Math.random() * 2 | 0), 0.09, 0.5); }
      else if (thr > 0.8 && rpm < 3600 && lower < 6000) shift(S.gear - 1, wall, true);   // 킥다운
      rpm = rpmIn(S.gear, S.kmh);
    }
    if (S.gear === 1) rpm = Math.max(rpm, IDLE + thr * 1500);   // 출발: 클러치가 미끄러지는 동안
    rpm = clamp(rpm, IDLE, RED);
    if (blip) rpm = Math.min(RED, rpm + 450);
    S.rpm += (rpm - S.rpm) * Math.min(1, dt * 11);
    const want = wall < S.cutUntil ? 0 : blip ? Math.max(thr, 0.55) : thr;
    S.load += (want - S.load) * Math.min(1, dt * (want > S.load ? 9 : 5));

    // 팝콘 (가끔): 밟다가 발을 뗀 순간 회전수가 높으면 몇 발, 그 뒤 줄이는 동안 드문드문
    if (moving && thr === 0 && wasThr > 0 && S.thrPeak > 0.18 && S.rpm > 2300) {
      S.overrunAt = wall;
      if (Math.random() < 0.65) crackle(2 + (Math.random() * 4 | 0), 0.14, 0.45 + 0.35 * clamp((S.rpm - 2300) / 3500, 0, 1));
      S.nextPop = wall + 1 + Math.random() * 1.5;
    } else if (moving && thr === 0 && S.rpm > 2000 && S.overrunAt && wall - S.overrunAt < 6 && wall > S.nextPop) {
      if (Math.random() < 0.45) crackle(1 + (Math.random() * 2 | 0), 0.1, 0.4);
      S.nextPop = wall + 1 + Math.random() * 1.5;
    }
    if (thr > 0.2) S.overrunAt = 0;

    if (!ctx || !G || ctx.state !== 'running') return paint();
    // 안내 음성이 나오는 동안은 줄인다
    if (window.speechSynthesis && speechSynthesis.speaking) S.duckUntil = Math.max(S.duckUntil, wall + 0.4);
    const duck = wall < S.duckUntil ? 0.28 : 1;
    // 오래 서 있으면(20초) 공회전 소리도 서서히 끈다
    const rest = !moving && S.stillSince && wall - S.stillSince > 20 ? 0 : 1;
    const t = ctx.currentTime, k = S.rpm / RED, L = S.load;
    const set = (p, v, tc) => p.setTargetAtTime(v, t, tc || 0.035);
    set(G.src.playbackRate, S.rpm / G.refRpm, 0.03);
    set(G.pre.gain, 0.7 + L * 0.9);
    const Lf = 0.12 + 0.88 * L;   // 발을 떼도 배기 소리가 아주 먹먹해지지는 않게
    set(G.lp.frequency, (380 + Lf * 1500 + k * 500) * E.lpK);
    set(G.lp2.frequency, (620 + Lf * 2200 + k * 700) * E.lpK);
    set(G.rasp.gain, -2 + 7 * L);
    set(G.eng.gain, (0.42 + 0.58 * Math.pow(L, 0.9)) * (0.65 + 0.35 * k), 0.05);
    set(G.master.gain, VOLS[S.vol] * duck * rest, duck < 1 ? 0.08 : 0.3);
    paint();
  }

  // 지도 왼쪽 위 작은 알약: 지금 단·회전수. 누르면 끔 → 작게 → 보통 → 크게
  let pill = null, lastText = '';
  function paint() {
    if (!pill) return;
    const locked = !ctx || ctx.state !== 'running';
    const txt = S.rev === 0 ? E.name + ' · 눌러서 들어 보기' : S.vol === 0 ? E.name + ' 꺼짐' : locked ? E.name + ' · 화면을 한 번 누르세요' : E.name + ' · ' + S.gear + '단 · ' + (Math.round(S.rpm / 100) * 100).toLocaleString('en-US') + ' rpm';
    if (txt !== lastText) { pill.textContent = txt; lastText = txt; }
  }
  function mount() {
    pill = document.createElement('button');
    pill.type = 'button'; pill.id = 'fx911Pill';
    pill.setAttribute('aria-label', '엔진 효과음 (시험)');
    pill.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:9999;padding:6px 12px;border:0;border-radius:999px;' +
      'background:rgba(20,20,20,.72);color:#fff;font:600 13px/1.2 system-ui,sans-serif;letter-spacing:.2px;white-space:nowrap;-webkit-tap-highlight-color:transparent';
    pill.onclick = (ev) => {
      ev.stopPropagation();
      unlock();
      if (S.rev === 0) { if (!S.vol) S.vol = 1; S.rev = Date.now() / 1000; lastText = ''; return; }   // 들어 보기 시작
      S.vol = (S.vol + 1) % VOLS.length; ls.set('fx911vol', String(S.vol));
      pill.textContent = E.name + ' · 소리 ' + VOL_NAME[S.vol]; lastText = '';
      if (S.vol && ctx && ctx.state === 'running') crackle(2, 0.08, 0.5);   // 눌렀다는 표시로 두 발
    };
    (document.body || document.documentElement).appendChild(pill);
    paint();
  }

  function unlock() {
    try {
      if (!ctx) build();
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { /* 다음 누름에 */ }
  }
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(t, unlock, { passive: true, capture: true });
  try { build(); } catch (e) { ctx = null; G = null; }   // 브라우저가 이미 소리를 허락했으면 누르지 않아도 난다

  function feed(kmh) {
    const now = Date.now() / 1000, v = Math.max(0, +kmh || 0);
    if (S.lastAt && now - S.lastAt < 5 && now - S.lastAt > 0.2) {
      const a = (v - S.lastKmh) / (now - S.lastAt);
      S.acc += (clamp(a, -25, 25) - S.acc) * 0.6;
    } else if (!S.lastAt || now - S.lastAt >= 5) S.acc = 0;
    if (now - S.lastAt > 0.2 || !S.lastAt) { S.lastKmh = v; S.lastAt = now; }
    S.tgt = v;
  }
  // 들어 보기(…?rev): 달리지 않고 정해 둔 속도 흐름을 되풀이 — 출발 → 세게 가속 → 정속 → 발 떼기 → 다시 가속 → 멈춤. [초, 시속]
  const REV = [[0, 0], [2, 0], [8, 62], [9.5, 60], [14, 112], [19, 110], [27, 46], [30, 46], [33.5, 82], [35, 80], [42, 0], [46, 0]];
  setInterval(() => {
    if (!S.rev) return;
    const t = (Date.now() / 1000 - S.rev) % REV[REV.length - 1][0];
    let k = 1;
    while (k < REV.length - 1 && REV[k][0] < t) k++;
    const a = REV[k - 1], b = REV[k];
    feed(a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]));
  }, 250);

  window.__fx911 = {
    // 앱이 위치를 받을 때마다: 시속(km/h). 들어 보기 중에는 받지 않는다
    speed(kmh) { if (S.rev === null) feed(kmh); },
    // 안내 음성이 ms 동안 나온다 → 그동안 줄인다
    duck(ms) { S.duckUntil = Math.max(S.duckUntil, Date.now() / 1000 + Math.max(0, +ms || 0) / 1000 + 0.3); },
    state: S,
    get ctx() { return ctx; },
    get analyser() { return G && G.an; },
    pop: () => crackle(4, 0.12, 0.7), feed, eng: E.name,
  };
  setInterval(tick, 50);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
