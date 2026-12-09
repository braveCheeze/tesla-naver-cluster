// fx911.js — 시험용 재미 요소: 속도에 따라 엔진·배기 소리 + 발을 뗄 때 배기 '팝콘' 소리
// (2026-12-09 운전자 '911 효과음 이런거 속도에 따라서 막 가끔 팝콘 터지게하고 이런거 재미요소', '라우터 따로 빼서 테스트환경 주소 만들고')
//   - 시험 주소(…/911/ → ?fx=911)에서만 app.js 가 이 파일을 싣는다. 평소 주소에서는 이 파일도 소리 파일도 받지 않는다
//   - 엔진 소리는 실제 녹음(운전자 '진짜 차소리'): fx/eng_v8.wav — Pixabay 'Lamborghini Urus Racing Sound Effect'(mizanstock, Pixabay 콘텐츠 라이선스)의
//     0.45~6.70초를 모노 24kHz 로 줄인 것. 회전수가 매끄럽게 올라갔다(밟는 소리) 내려오는(발 뗀 소리) 한 번의 가속 녹음이다.
//     처음에 만들어 낸 소리(톱니파 → 폭발 파동)는 '드릴 소리', '개별로' 여서 버렸다
//   - 트는 법: 녹음의 시간별 음높이 표(ON·OFF)에서 지금 회전수에 맞는 대목을 찾아 0.12초 조각을 겹쳐 가며 잇달아 튼다.
//     밟는 중이면 올라가는 대목, 발을 떼면 내려오는 대목. 녹음에 없는 낮은 회전수는 가장 낮은 대목을 느리게 튼다
//   - 앱이 속도를 알려 주면(window.__fx911.speed) 가상 변속기(8단)로 회전수를 정하고, 발을 떼면 가끔 팝콘(팝콘은 아직 만들어 낸 소리)
//   - 주소에 rev 를 붙이면(…/911/?rev) 달리지 않고도 들어 볼 수 있다: 알약을 누르면 가속 → 정속 → 발 떼기 → 감속을 되풀이
//   - 안내 음성이 나올 때는 줄인다(duck). 지도 위 가운데 작은 알약을 누르면 끔 → 작게 → 보통 → 크게
(() => {
  'use strict';
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || window.__fx911) return;

  const KPH = [0, 9.0, 15.2, 21.6, 28.5, 36.4, 45.5, 56.0, 70.0];   // 단마다 1000rpm 에 시속 몇 km
  const E = { name: 'V8', idle: 750, red: 6800 };
  const IDLE = E.idle, RED = E.red, TOP = KPH.length - 1;
  const Q = new URLSearchParams(location.search);
  const VOLS = [0, 0.3, 0.6, 1], VOL_NAME = ['꺼짐', '작게', '보통', '크게'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 꽉 참 */ } } };

  const S = {
    vol: clamp(+(ls.get('fx911vol') || 1) | 0, 0, 3),
    tgt: 0, kmh: 0, acc: 0, lastKmh: 0, lastAt: 0,   // 앱이 준 속도 · 부드럽게 따라가는 속도 · 가속도(km/h/s)
    gear: 1, rpm: IDLE, thr: 0, load: 0, shiftAt: 0, cutUntil: 0, blipUntil: 0,
    stillSince: 0, overrunAt: 0, nextPop: 0, duckUntil: 0, pops: 0, shifts: 0, tickAt: 0, grains: 0,
    rev: Q.has('rev') ? 0 : null,   // 들어 보기(…?rev): null = 아님, 0 = 누르기를 기다림, 그 밖 = 시작한 때
  };

  // 녹음(fx/eng_v8.wav) 안의 [초, 엔진 음높이(배음 간격 Hz = 회전수/120), 그 대목의 크기]. ON = 밟아서 올라가는 대목, OFF = 발을 떼고 내려오는 대목
  const ON = [[0.13,24.4,0.135],[0.177,24.65,0.145],[0.223,25.05,0.158],[0.27,25.5,0.17],[0.316,26.05,0.18],[0.363,26.6,0.192],[0.409,27.15,0.206],[0.456,27.75,0.218],[0.502,28.4,0.227],[0.548,29.05,0.23],[0.595,29.6,0.228],[0.641,30.2,0.227],[0.688,30.95,0.23],[0.734,31.7,0.241],[0.781,32.4,0.259],[0.827,32.95,0.274],[0.874,33.45,0.285],[0.92,34.05,0.287],[0.966,34.85,0.284],[1.013,35.55,0.28],[1.059,36.1,0.276],[1.106,36.7,0.279],[1.152,37.2,0.287],[1.199,37.8,0.301],[1.245,38.25,0.317],[1.291,38.7,0.329],[1.338,39.25,0.338],[1.384,39.85,0.346],[1.431,40.4,0.362],[1.477,40.85,0.384],[1.524,41.45,0.403],[1.57,41.95,0.415],[1.617,42.45,0.418],[1.663,42.85,0.41],[1.709,43.3,0.393],[1.756,43.7,0.368],[1.802,44.15,0.336],[1.849,44.55,0.298],[1.895,45.05,0.263],[1.942,45.45,0.238],[1.988,45.85,0.225],[2.035,46.2,0.225],[2.081,46.7,0.238],[2.127,47.1,0.261],[2.174,47.5,0.292],[2.22,47.8,0.327],[2.267,48.1,0.36],[2.313,48.4,0.389],[2.36,48.8,0.413],[2.406,49.2,0.428],[2.452,49.6,0.432],[2.499,49.95,0.428],[2.545,50.3,0.414],[2.592,50.65,0.398],[2.638,50.95,0.382],[2.685,51.25,0.367],[2.731,51.5,0.356],[2.778,51.85,0.346],[2.824,52.25,0.333],[2.87,52.5,0.316],[2.917,52.65,0.295],[2.963,52.75,0.276],[3.01,52.75,0.267]];
  const OFF = [[3.312,49.0,0.287],[3.358,48.25,0.265],[3.405,47.2,0.23],[3.451,45.85,0.2],[3.497,44.6,0.189],[3.544,43.7,0.195],[3.59,42.8,0.201],[3.637,41.75,0.192],[3.683,40.65,0.173],[3.73,39.55,0.152],[3.776,38.6,0.135],[3.822,38.6,0.123],[3.869,38.6,0.115],[3.915,37.2,0.107],[3.962,35.8,0.101],[4.008,35.4,0.096],[4.055,35.1,0.095],[4.101,35.05,0.096],[4.148,35.05,0.099],[4.194,35.05,0.101],[4.24,35.05,0.102],[4.287,35.05,0.104],[4.333,35.05,0.107],[4.38,35.05,0.109],[4.426,35.05,0.11],[4.473,35.05,0.109],[4.519,35.05,0.109],[4.566,34.9,0.11],[4.612,34.65,0.115],[4.658,34.4,0.12],[4.705,34.15,0.123],[4.751,34.0,0.121],[4.798,33.75,0.118],[4.844,33.55,0.112],[4.891,33.35,0.107],[4.937,33.3,0.103],[4.983,33.1,0.098],[5.03,32.75,0.094],[5.076,32.25,0.09],[5.123,32.0,0.085],[5.169,31.7,0.079],[5.216,31.4,0.073],[5.262,31.1,0.069],[5.309,30.9,0.068],[5.355,30.55,0.069],[5.401,30.25,0.07],[5.448,29.8,0.07],[5.494,29.4,0.067],[5.541,29.0,0.061],[5.587,28.65,0.054],[5.634,28.15,0.046],[5.68,27.55,0.041],[5.727,27.0,0.037],[5.773,26.65,0.035],[5.819,26.3,0.033],[5.866,25.9,0.029],[5.912,25.45,0.026],[5.959,25.15,0.024],[6.005,24.7,0.024]].filter((r) => r[1] >= 27);   // 끝은 녹음이 너무 작아 잡음이 올라온다
  const F_MIN = ON[0][1];
  // 가상 회전수 → 녹음의 음높이. 녹음에 있는 데(약 2,900rpm 위)는 그대로, 그 아래는 덜 낮아지게(너무 느리게 틀면 늘어진 소리가 된다)
  const pitchOf = (rpm) => (rpm >= F_MIN * 120 ? rpm / 120 : F_MIN * Math.sqrt(rpm / (F_MIN * 120)));
  // 표에서 음높이 f 인 대목 찾기 → { pos: 초, f: 그 대목의 음높이, rms: 크기 }
  function lookup(tab, f) {
    const lo = Math.min(tab[0][1], tab[tab.length - 1][1]), hi = Math.max(tab[0][1], tab[tab.length - 1][1]), ff = clamp(f, lo, hi);
    const hit = [];
    for (let i = 0; i < tab.length - 1; i++) if ((ff - tab[i][1]) * (ff - tab[i + 1][1]) <= 0) hit.push(i);
    const i = hit.length ? hit[(Math.random() * hit.length) | 0] : 0, a = tab[i], b = tab[i + 1];
    const u = a[1] === b[1] ? Math.random() : (ff - a[1]) / (b[1] - a[1]);
    return { pos: a[0] + u * (b[0] - a[0]), f: ff, rms: a[2] + u * (b[2] - a[2]) };
  }
  const fAt = (tab, pos) => {   // 그 자리의 음높이 (이어 틀며 조금씩 밀려난 자리의 실제 음높이)
    for (let i = 0; i < tab.length - 1; i++) if (pos <= tab[i + 1][0]) { const a = tab[i], b = tab[i + 1], u = clamp((pos - a[0]) / (b[0] - a[0]), 0, 1); return a[1] + u * (b[1] - a[1]); }
    return tab[tab.length - 1][1];
  };

  // 조각 틀기: 한 겹(ON 또는 OFF)에서 조각 하나를 when 에. 조각끼리 3/4 씩 겹치고(세모 창), 잇단 조각은 녹음을 이어서 읽어 겹칠 때 소리가 흐려지지 않게 한다.
  //   지금 회전수의 자리에서 0.2초 넘게 벗어나면 그 자리로 다시 뛴다 (0.1초였을 때는 같은 회전수로 달릴 때 소리가 잘게 떨렸다)
  const GRAIN = 0.12;
  function grain(c, dest, buf, lay, tab, when, f, gain) {
    const want = lookup(tab, f);
    if (lay.cur == null || Math.abs(lay.cur - want.pos) > 0.2 || lay.cur < tab[0][0] - 0.05 || lay.cur > tab[tab.length - 1][0] + 0.05) lay.cur = want.pos + (Math.random() - 0.5) * 0.06;
    const rate = clamp(f / fAt(tab, lay.cur), 0.4, 1.5), dur = GRAIN / rate, hop = dur / 4;
    if (gain > 0.03) {
      const src = c.createBufferSource(), g = c.createGain(), v = gain * clamp(0.3 / want.rms, 0.5, 4);
      src.buffer = buf; src.playbackRate.value = rate;
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(v, when + dur / 2); g.gain.linearRampToValueAtTime(0, when + dur);
      src.connect(g); g.connect(dest);
      src.start(when, Math.max(0, lay.cur - GRAIN / 2), GRAIN + 0.02); src.stop(when + dur + 0.02);
      S.grains++;
    }
    lay.cur += hop * rate;
    return when + hop;
  }
  // from~to 사이의 조각을 모두 건다. at(t) → { rpm, load }
  function schedule(c, dest, buf, st, to, at) {
    for (const [lay, tab, isOn] of [[st.on, ON, true], [st.off, OFF, false]]) {
      while (lay.t < to) {
        const p = at(lay.t), w = clamp(p.load / 0.4, 0, 1), ws = w * w * (3 - 2 * w);
        const amp = (0.6 + 0.4 * p.load) * (isOn ? Math.sqrt(ws) : Math.sqrt(1 - ws) * 1.1);
        lay.t = grain(c, dest, buf, lay, tab, lay.t, pitchOf(p.rpm), amp);
      }
    }
  }

  let ctx = null, G = null, engBuf = null, engErr = false;
  const eng = { on: { t: 0, cur: null }, off: { t: 0, cur: null } };
  function build() {
    ctx = new AC();
    const master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    const out = ctx.createGain(); out.gain.value = 0.8;
    const an = ctx.createAnalyser(); an.fftSize = 8192;
    master.connect(comp); comp.connect(out); out.connect(an); an.connect(ctx.destination);
    const engBus = ctx.createGain(); engBus.gain.value = 0.55; engBus.connect(master);
    // 팝콘용 잡음
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const popBus = ctx.createGain(); popBus.gain.value = 0.8; popBus.connect(master);
    G = { master, an, engBus, nb, popBus };
    if (!engBuf && !engErr) {
      fetch('fx/eng_v8.wav').then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
        .then((ab) => ctx.decodeAudioData(ab)).then((b) => { engBuf = b; })
        .catch(() => { engErr = true; });
    }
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
    const t = ctx.currentTime;
    const set = (p, v, tc) => p.setTargetAtTime(v, t, tc || 0.035);
    // 엔진: 앞으로 0.15초 치 조각을 건다 (오래 멈춰 있었으면 지금부터)
    if (engBuf) {
      if (eng.on.t < t) eng.on.t = t + 0.02;
      if (eng.off.t < t) eng.off.t = t + 0.02;
      const now = { rpm: S.rpm, load: S.load };
      schedule(ctx, G.engBus, engBuf, eng, t + 0.15, () => now);
    }
    set(G.master.gain, VOLS[S.vol] * duck * rest, duck < 1 ? 0.08 : 0.3);
    paint();
  }

  // 지도 왼쪽 위 작은 알약: 지금 단·회전수. 누르면 끔 → 작게 → 보통 → 크게
  let pill = null, lastText = '';
  function paint() {
    if (!pill) return;
    const locked = !ctx || ctx.state !== 'running';
    const txt = engErr ? E.name + ' · 소리 파일을 못 받았어요' : S.rev === 0 ? E.name + ' · 눌러서 들어 보기' : S.vol === 0 ? E.name + ' 꺼짐' : locked ? E.name + ' · 화면을 한 번 누르세요' : E.name + ' · ' + S.gear + '단 · ' + (Math.round(S.rpm / 100) * 100).toLocaleString('en-US') + ' rpm';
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
    get ready() { return !!engBuf; },
    // 시험용: 소리 없이 한 번에 그려 본다. keys = [[초, 회전수, 밟는 정도 0~1], …] → Float32Array (스피커로 나가지 않는다)
    async render(keys, rate) {
      const dur = keys[keys.length - 1][0], c = new OfflineAudioContext(1, Math.ceil(dur * (rate || 24000)), rate || 24000), st = { on: { t: 0.02, cur: null }, off: { t: 0.02, cur: null } };
      const at = (t) => { let k = 1; while (k < keys.length - 1 && keys[k][0] < t) k++; const a = keys[k - 1], b = keys[k], u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return { rpm: a[1] + u * (b[1] - a[1]), load: a[2] + u * (b[2] - a[2]) }; };
      schedule(c, c.destination, engBuf, st, dur - 0.3, at);
      return (await c.startRendering()).getChannelData(0);
    },
  };
  setInterval(tick, 50);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
