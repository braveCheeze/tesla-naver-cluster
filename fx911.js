// fx911.js — 시험용 재미 요소: 속도에 따라 엔진·배기 소리
// (2026-12-09 운전자 '911 효과음 이런거 속도에 따라서 막 가끔 팝콘 터지게하고 이런거 재미요소', '라우터 따로 빼서 테스트환경 주소 만들고')
//   - 시험 주소(…/911/ → ?fx=911)에서만 app.js 가 이 파일을 싣는다. 평소 주소에서는 이 파일도 소리 파일도 받지 않는다
//   - 엔진 소리는 실제 녹음(운전자 '진짜 차소리'), 알약 옆 '엔진' 단추로 바꿔 가며 들어 본다:
//       fx/eng_audi.wav — Pixabay 'Audi V8 Acceleration Sound'(freesound_community, Pixabay 콘텐츠 라이선스)의 0~3.36초(1단·2단 가속)를 모노 24kHz 로
//       fx/eng_v8.wav — Pixabay 'Lamborghini Urus Racing Sound Effect'(mizanstock, Pixabay 콘텐츠 라이선스)의
//     0.45~6.70초를 모노 24kHz 로 줄인 것. 회전수가 매끄럽게 올라갔다(밟는 소리) 내려오는(발 뗀 소리) 한 번의 가속 녹음이다.
//     처음에 만들어 낸 소리(톱니파 → 폭발 파동)는 '드릴 소리', '개별로' 여서 버렸다
//   - 트는 법: 녹음에서 엔진 한 주기가 시작하는 자리들(MK)을 미리 찾아 두고, 지금 회전수에 맞는 주기를 한 주기 간격으로 겹쳐 가며 잇달아 튼다.
//     밟는 중이면 올라가는 대목, 발을 떼면 내려오는 대목. 녹음에 없는 낮은 회전수는 가장 낮은 대목을 느리게 튼다
//   - 앱이 속도를 알려 주면(window.__fx911.speed) 가상 변속기(8단)로 회전수를 정한다. 같은 속도로 달릴 때의 회전수는 속도가 높을수록 높다
//     (운전자 '속도에 따라서 속도도 조금 달라져야' — 처음엔 시속 50 과 100 의 회전수가 거의 같았다)
//   - 음색은 밟는 세기에 따라: 살살 올릴 때는 높은 소리를 깎아 둥글고 낮게, 확 밟으면 중·고음을 열어 날카롭고 크게
//     (운전자 '스무스하게 속도 올라갈 때랑 갑자기 확 올라갈 때랑 그 앙칼진 저음 중음 고음')
//   - 팝콘 소리는 없앴다 (운전자 '막 뿅뿅 총소리 나는거 없애고싶어' — 만들어 낸 소리였다)
//   - 주소에 rev 를 붙이면(…/911/?rev) 달리지 않고도 들어 볼 수 있다: 알약을 누르면 살살 가속 → 정속 → 확 가속 → 발 떼기 → 멈춤을 되풀이
//   - 안내 음성이 나올 때는 줄인다(duck). 지도 위 가운데 작은 알약을 누르면 끔 → 작게 → 보통 → 크게
(() => {
  'use strict';
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || window.__fx911) return;

  const KPH = [0, 9.0, 15.2, 21.6, 28.5, 36.4, 45.5, 56.0, 70.0];   // 단마다 1000rpm 에 시속 몇 km
  const IDLE = 750, RED = 6800, TOP = KPH.length - 1;
  const Q = new URLSearchParams(location.search);
  const VOLS = [0, 0.3, 0.6, 1], VOL_NAME = ['꺼짐', '작게', '보통', '크게'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 꽉 참 */ } } };

  const S = {
    vol: clamp(+(ls.get('fx911vol') || 1) | 0, 0, 3),
    tgt: 0, kmh: 0, acc: 0, lastKmh: 0, lastAt: 0,   // 앱이 준 속도 · 부드럽게 따라가는 속도 · 가속도(km/h/s)
    gear: 1, rpm: IDLE, thr: 0, load: 0, shiftAt: 0, cutUntil: 0, blipUntil: 0,
    stillSince: 0, duckUntil: 0, shifts: 0, tickAt: 0, grains: 0, jumps: 0,
    rev: Q.has('rev') ? 0 : null,   // 들어 보기(…?rev): null = 아님, 0 = 누르기를 기다림, 그 밖 = 시작한 때
  };

  // 엔진(녹음)들. mk = 녹음에서 엔진 한 주기(크랭크 두 바퀴)가 시작하는 자리들: [초, 그 둘레의 음높이(Hz = 회전수/120), 그 대목의 크기] —
  //   앞 주기와 가장 닮은 자리를 이어 가며 찾은 것(저장소 밖에서 한 번 계산). on = 밟는 소리로 쓸 대목들, off = 발을 뗀 소리로 쓸 대목들(없으면 on 을 작게)
  //   urus: 0.13~3.01초 밟아서 올라감, 3.31~5.7초 발을 떼고 내려옴.  audi: 0.12~1.02초 1단 가속, 1.5~3.22초 2단 가속(발을 뗀 대목은 녹음에 없다)
  const ENGS = {
    urus: { name: 'Urus', file: 'fx/eng_v8.wav', on: [[0.13, 3.01]], off: [[3.31, 5.7]], mk: [[0.13,25.0,0.129],[0.17058,25.21,0.143],[0.21058,25.42,0.155],[0.24992,25.89,0.165],[0.28854,26.32,0.174],[0.32654,26.76,0.183],[0.36392,27.18,0.193],[0.40071,27.65,0.203],[0.43688,28.14,0.214],[0.47242,28.57,0.222],[0.50742,28.99,0.227],[0.54192,29.45,0.229],[0.57588,29.93,0.229],[0.60929,30.38,0.228],[0.64221,30.81,0.227],[0.67467,31.33,0.229],[0.70658,31.91,0.235],[0.73792,32.35,0.243],[0.76883,32.74,0.254],[0.79937,33.1,0.266],[0.82958,33.38,0.275],[0.85954,33.76,0.282],[0.88917,34.14,0.286],[0.91846,34.58,0.287],[0.94737,35.14,0.286],[0.97583,35.56,0.283],[1.00396,35.93,0.28],[1.03179,36.25,0.278],[1.05937,36.53,0.276],[1.08675,36.81,0.277],[1.11392,37.09,0.28],[1.14088,37.44,0.284],[1.16758,37.8,0.291],[1.19404,38.1,0.3],[1.22029,38.4,0.309],[1.24633,38.71,0.317],[1.27217,38.96,0.324],[1.29783,39.22,0.33],[1.32333,39.47,0.335],[1.34867,39.8,0.339],[1.37379,40.07,0.344],[1.39875,40.34,0.35],[1.42354,40.61,0.359],[1.44817,40.89,0.369],[1.47263,41.1,0.381],[1.49696,41.45,0.392],[1.52108,41.74,0.402],[1.54504,41.96,0.41],[1.56888,42.18,0.415],[1.59258,42.48,0.418],[1.61613,42.63,0.418],[1.63958,42.78,0.415],[1.66296,42.93,0.41],[1.68625,43.24,0.402],[1.70938,43.4,0.393],[1.73242,43.56,0.382],[1.75537,43.88,0.369],[1.77817,44.12,0.354],[1.80083,44.28,0.337],[1.82342,44.53,0.319],[1.84587,44.78,0.301],[1.86821,45.03,0.283],[1.89042,45.2,0.267],[1.91254,45.28,0.253],[1.93463,45.54,0.241],[1.95658,45.71,0.233],[1.97846,45.98,0.227],[2.00021,46.15,0.224],[2.02188,46.33,0.224],[2.04346,46.42,0.227],[2.065,46.69,0.233],[2.08642,46.88,0.241],[2.10775,47.06,0.251],[2.129,47.24,0.262],[2.15017,47.43,0.276],[2.17125,47.62,0.291],[2.19225,47.71,0.306],[2.21321,47.81,0.322],[2.23413,47.9,0.337],[2.255,48.19,0.352],[2.27575,48.39,0.365],[2.29642,48.48,0.379],[2.31704,48.68,0.391],[2.33758,48.78,0.403],[2.35808,48.98,0.413],[2.3785,49.18,0.42],[2.39883,49.28,0.426],[2.41913,49.48,0.429],[2.43933,49.69,0.431],[2.45946,49.9,0.431],[2.4795,50.0,0.43],[2.4995,50.1,0.428],[2.51946,50.31,0.422],[2.53933,50.42,0.416],[2.55917,50.53,0.41],[2.57896,50.74,0.403],[2.59867,50.74,0.395],[2.61837,50.85,0.389],[2.63804,51.06,0.382],[2.65762,51.17,0.376],[2.67717,51.39,0.37],[2.69663,51.39,0.365],[2.71608,51.61,0.36],[2.73546,51.72,0.355],[2.75479,51.84,0.351],[2.77408,52.06,0.347],[2.79329,52.4,0.342],[2.81237,52.4,0.337],[2.83146,52.4,0.33],[2.85054,52.63,0.324],[2.86954,52.63,0.317],[2.88854,52.75,0.308],[2.9075,52.75,0.299],[2.92646,52.75,0.291],[2.94542,52.75,0.283],[2.96437,52.75,0.276],[2.98329,52.75,0.271],[3.00229,52.86,0.268],[3.02125,52.86,0.266],[3.04017,52.98,0.264],[3.05904,53.22,0.264],[3.07783,53.33,0.264],[3.09658,53.33,0.266],[3.11529,53.33,0.267],[3.13404,53.1,0.269],[3.15287,52.86,0.272],[3.17179,52.52,0.275],[3.19083,52.06,0.279],[3.21004,51.61,0.283],[3.22942,51.06,0.287],[3.249,50.53,0.291],[3.26879,50.0,0.293],[3.28879,49.48,0.293],[3.309,48.98,0.289],[3.32942,48.48,0.282],[3.35004,47.9,0.27],[3.37092,47.34,0.256],[3.39204,46.69,0.239],[3.41346,46.15,0.223],[3.43513,45.45,0.209],[3.45713,45.03,0.198],[3.47933,44.53,0.191],[3.50179,43.96,0.19],[3.52454,43.48,0.192],[3.54754,42.93,0.196],[3.57083,42.33,0.199],[3.59446,41.88,0.2],[3.61833,41.45,0.197],[3.64246,40.89,0.19],[3.66692,40.34,0.18],[3.69171,39.74,0.169],[3.71687,39.15,0.158],[3.74242,38.59,0.147],[3.76833,38.1,0.138],[3.79458,37.68,0.13],[3.82112,37.21,0.124],[3.848,36.7,0.119],[3.87525,36.25,0.114],[3.90283,35.87,0.109],[3.93071,35.66,0.105],[3.95875,35.4,0.101],[3.987,35.19,0.098],[4.01542,35.19,0.096],[4.04396,35.19,0.095],[4.0725,35.29,0.095],[4.10083,35.5,0.096],[4.129,35.77,0.098],[4.15683,35.87,0.099],[4.18479,35.87,0.101],[4.21267,35.77,0.101],[4.2405,35.61,0.102],[4.26858,35.35,0.103],[4.29688,35.19,0.104],[4.32542,35.04,0.106],[4.354,35.04,0.108],[4.38242,35.14,0.109],[4.411,35.14,0.11],[4.43946,35.14,0.11],[4.46788,35.14,0.11],[4.49633,34.99,0.109],[4.525,34.88,0.109],[4.55358,34.58,0.109],[4.5825,34.58,0.111],[4.61142,34.33,0.115],[4.64054,34.29,0.118],[4.66971,34.19,0.121],[4.699,34.14,0.122],[4.72825,33.99,0.122],[4.75767,33.85,0.121],[4.78721,33.76,0.119],[4.81683,33.66,0.116],[4.84654,33.38,0.112],[4.8765,33.15,0.109],[4.90671,33.1,0.105],[4.93687,32.88,0.103],[4.96729,32.7,0.1],[4.99787,32.52,0.097],[5.02862,32.48,0.095],[5.05942,32.21,0.092],[5.09046,32.13,0.089],[5.12158,31.87,0.085],[5.15296,31.66,0.081],[5.18454,31.45,0.077],[5.21633,31.13,0.073],[5.24846,30.89,0.07],[5.28083,30.73,0.068],[5.31337,30.57,0.068],[5.34608,30.38,0.069],[5.379,30.19,0.069],[5.41212,29.85,0.07],[5.44562,29.38,0.07],[5.47967,29.13,0.068],[5.514,28.85,0.065],[5.54867,28.5,0.06],[5.58375,28.17,0.054],[5.61925,27.52,0.049],[5.65558,27.37,0.044],[5.69212,27.06,0.04],[5.72908,26.86,0.037],[5.76658,26.67,0.035],[5.80454,26.67,0.034]] },
    audi: { name: 'Audi', file: 'fx/eng_audi.wav', on: [[0.12, 1.02], [1.5, 3.22]], off: null, mk: [[0.1,26.03,0.2],[0.13996,26.39,0.209],[0.17838,26.76,0.212],[0.21575,27.49,0.213],[0.25212,27.97,0.217],[0.28787,28.78,0.224],[0.32262,29.48,0.226],[0.35654,30.19,0.223],[0.38967,30.93,0.216],[0.422,31.7,0.211],[0.45354,32.26,0.214],[0.48454,32.88,0.224],[0.51496,33.38,0.236],[0.54492,33.8,0.245],[0.5745,34.43,0.249],[0.60354,35.09,0.248],[0.63204,35.56,0.243],[0.66017,36.14,0.237],[0.68783,36.7,0.235],[0.71508,37.21,0.238],[0.74196,37.56,0.245],[0.76858,37.97,0.253],[0.79492,38.34,0.259],[0.821,38.83,0.264],[0.84675,39.28,0.265],[0.87221,39.74,0.264],[0.89738,40.27,0.263],[0.92221,40.82,0.259],[0.94671,40.96,0.255],[0.97108,40.96,0.251],[0.9955,40.96,0.246],[1.01983,40.4,0.242],[1.04458,40.2,0.239],[1.06983,39.6,0.234],[1.09471,38.96,0.23],[1.12037,37.91,0.228],[1.14675,36.7,0.228],[1.174,35.14,0.231],[1.20246,33.8,0.233],[1.23204,32.79,0.23],[1.26254,31.87,0.226],[1.29392,30.89,0.222],[1.32629,30.04,0.22],[1.35958,29.67,0.219],[1.39329,29.41,0.225],[1.42729,29.16,0.234],[1.46158,28.95,0.242],[1.49612,28.95,0.245],[1.53087,28.95,0.246],[1.56563,28.95,0.246],[1.60017,29.38,0.247],[1.63421,29.7,0.247],[1.66787,30.0,0.244],[1.70121,30.26,0.239],[1.73425,30.69,0.23],[1.76683,30.93,0.22],[1.79917,31.25,0.214],[1.83117,31.5,0.215],[1.86292,31.75,0.224],[1.89442,32.04,0.238],[1.92562,32.35,0.253],[1.95654,32.52,0.267],[1.98729,32.74,0.278],[2.01783,33.06,0.284],[2.04808,33.2,0.286],[2.07821,33.47,0.284],[2.10808,33.8,0.278],[2.13767,34.09,0.272],[2.167,34.29,0.265],[2.19617,34.53,0.259],[2.22512,34.78,0.255],[2.25387,34.93,0.252],[2.2825,35.19,0.251],[2.31092,35.4,0.25],[2.33917,35.61,0.252],[2.36725,35.87,0.252],[2.39513,35.98,0.249],[2.42292,36.25,0.245],[2.4505,36.64,0.243],[2.47779,36.87,0.243],[2.50492,36.92,0.242],[2.532,37.09,0.244],[2.55896,37.33,0.249],[2.58575,37.68,0.255],[2.61229,37.8,0.26],[2.63875,37.85,0.264],[2.66517,38.16,0.268],[2.69137,38.28,0.272],[2.7175,38.46,0.276],[2.7435,38.59,0.276],[2.76942,39.02,0.272],[2.79504,39.22,0.267],[2.82054,39.34,0.255],[2.84596,39.47,0.242],[2.87129,39.67,0.228],[2.8965,39.67,0.213],[2.92146,40.0,0.204],[2.94667,40.07,0.2],[2.97167,40.54,0.201],[2.99621,40.54,0.207],[3.02088,40.68,0.215],[3.04554,40.68,0.223],[3.07012,41.03,0.23],[3.0945,41.31,0.238],[3.11871,41.38,0.243],[3.14288,41.38,0.246],[3.16692,41.38,0.248],[3.19092,40.96,0.246],[3.21542,40.89,0.241],[3.23983,40.82,0.237],[3.2645,40.82,0.233]] },
  };
  const ENG_KEYS = Object.keys(ENGS);
  for (const key of ENG_KEYS) {
    const e = ENGS[key];
    const lay = (rs, gain) => {
      const ix = []; let lo = 1e9, hi = 0;
      for (let i = 1; i < e.mk.length - 1; i++) if (rs.some((r) => e.mk[i][0] >= r[0] && e.mk[i][0] <= r[1])) { ix.push(i); lo = Math.min(lo, e.mk[i][1]); hi = Math.max(hi, e.mk[i][1]); }
      return { ix, has: new Set(ix), lim: [lo, hi], gain };
    };
    e.key = key; e.ON = lay(e.on, 1); e.OFF = e.off ? lay(e.off, 1.1) : lay(e.on, 0.5); e.fMin = e.ON.lim[0]; e.buf = null; e.err = false; e.loading = false;
  }
  // 지금 엔진: 주소의 eng(…/911/?eng=audi) → 지난번에 고른 것 → urus
  let EN = ENGS[Q.get('eng')] || ENGS[ls.get('fx911eng')] || ENGS.urus;
  // 가상 회전수 → 녹음의 음높이. 녹음에 있는 데(약 3,000rpm 위)는 그대로, 그 아래는 덜 낮아지게(너무 느리게 틀면 늘어진 소리가 된다)
  const pitchOf = (e, rpm) => (rpm >= e.fMin * 120 ? rpm / 120 : e.fMin * Math.sqrt(rpm / (e.fMin * 120)));

  // 조각 틀기 — 엔진 한 주기마다 조각 하나. 조각은 녹음의 주기 시작 자리에 맞춰 자르고(앞뒤 한 주기씩, 세모 창), 소리가 나갈 때도 한 주기 간격으로 놓는다.
  //   그래서 겹치는 조각끼리 결이 맞는다. 처음에는 0.12초 조각을 0.2초 넘게 벗어날 때마다 되감았는데, 같은 속도로 달리면 1초에 서너 번 같은 대목을
  //   되읽어 '뾰롱뾰롱' 오락기 같은 떨림이 났다(운전자 '총총총총 뿅뿅뿅뿅 옛날 오락기게임 소리 … 이것만 딱 빼면 됨')
  //   다음 조각 고르기: 3~7 주기는 녹음을 그대로 이어 읽고(진짜 소리 그대로), 그 뒤 지금 회전수 둘레의 다른 주기로 아무 데나 건너뛴다 — 되풀이 박자가 생기지 않게
  function pick(e, lay, L, f) {
    const MK = e.mk, ff = clamp(f, L.lim[0], L.lim[1]), nx = lay.i == null ? -1 : lay.i + 1;
    if (lay.run > 0 && L.has.has(nx) && Math.abs(MK[nx][1] - ff) < ff * 0.06) { lay.run--; lay.i = nx; return nx; }
    const c = []; let near = L.ix[0], nd = 1e9;
    for (const k of L.ix) { const d = Math.abs(MK[k][1] - ff); if (d <= ff * 0.03 && k !== lay.i && k !== nx) c.push(k); if (d < nd) { nd = d; near = k; } }
    if (c.length < 6) {   // 그 둘레에 주기가 몇 없으면(녹음의 맨 아래·맨 위) 가장 가까운 여섯 가운데서 — 같은 두세 주기만 되풀이하면 기계 소리가 된다
      const by = L.ix.filter((k) => k !== lay.i && k !== nx).sort((a, b) => Math.abs(MK[a][1] - ff) - Math.abs(MK[b][1] - ff));
      c.length = 0; for (let k = 0; k < Math.min(6, by.length); k++) c.push(by[k]);
    }
    lay.i = c.length ? c[(Math.random() * c.length) | 0] : near; lay.run = 3 + ((Math.random() * 5) | 0);
    if (nx >= 0) S.jumps++;
    return lay.i;
  }
  // 조각 하나: 꼭대기가 when, 앞 조각 꼭대기(when - Tp)에서 올라와 다음 조각 꼭대기(when + Tn)에서 0 — 이웃 조각과 더하면 늘 1
  function emit(c, dest, e, lay, L, when, Tp, Tn, f, gain) {
    const i = pick(e, lay, L, f);
    if (gain <= 0.03) return;
    const MK = e.mk, m = MK[i], rate = clamp((MK[i + 1][0] - MK[i - 1][0]) / 2 * f, 0.4, 1.6);
    const src = c.createBufferSource(), g = c.createGain(), v = gain * clamp(0.3 / m[2], 0.5, 4);
    src.buffer = e.buf; src.playbackRate.value = rate;
    g.gain.setValueAtTime(0, when - Tp); g.gain.linearRampToValueAtTime(v, when); g.gain.linearRampToValueAtTime(0, when + Tn);
    src.connect(g); g.connect(dest);
    src.start(when - Tp, Math.max(0, m[0] - Tp * rate), (Tp + Tn) * rate + 0.01); src.stop(when + Tn + 0.01);
    S.grains++;
  }
  // st.t 부터 to 까지의 조각을 모두 건다. at(t) → { rpm, load }. 밟는 정도에 따라 밟는 소리·발 뗀 소리 두 겹을 섞는다
  function schedule(c, dest, e, st, to, at) {
    while (st.t < to) {
      const p = at(st.t), f = pitchOf(e, p.rpm), T = 1 / f, Tp = st.Tp || T;
      const w = clamp(p.load / 0.4, 0, 1), ws = w * w * (3 - 2 * w), base = 0.5 + 0.5 * Math.pow(p.load, 1.2);
      emit(c, dest, e, st.on, e.ON, st.t, Tp, T, f, base * Math.sqrt(ws) * e.ON.gain);
      emit(c, dest, e, st.off, e.OFF, st.t, Tp, T, f, base * Math.sqrt(1 - ws) * e.OFF.gain);
      st.Tp = T; st.t += T;
    }
  }
  const newEng = (t) => ({ t, Tp: 0, on: { i: null, run: 0 }, off: { i: null, run: 0 } });

  // 음색: 밟는 세기(load)에 따라 — 살살이면 높은 소리를 깎아 둥글고 낮게, 확 밟으면 중음(2.2kHz '앙칼진' 데)·고음을 열고 조금 더 크게
  function toneChain(c, dest) {
    const inp = c.createGain(), lp = c.createBiquadFilter(), sn = c.createBiquadFilter(), hs = c.createBiquadFilter(), g = c.createGain();
    lp.type = 'lowpass'; lp.Q.value = 0.6; lp.frequency.value = 900;
    sn.type = 'peaking'; sn.frequency.value = 2200; sn.Q.value = 0.9; sn.gain.value = -3;
    hs.type = 'highshelf'; hs.frequency.value = 4200; hs.gain.value = -6;
    g.gain.value = 0.75;
    inp.connect(lp); lp.connect(sn); sn.connect(hs); hs.connect(g); g.connect(dest);
    const set = (t, L, k) => {
      const u = clamp((L - 0.3) / 0.55, 0, 1), b = u * u * (3 - 2 * u);
      lp.frequency.setTargetAtTime(900 + 1200 * k + b * 9000, t, 0.06);
      sn.gain.setTargetAtTime(-3 + 11 * b, t, 0.06);
      hs.gain.setTargetAtTime(-6 + 10 * b, t, 0.06);
      g.gain.setTargetAtTime(0.75 + 0.5 * b, t, 0.06);
    };
    return { inp, set };
  }

  let ctx = null, G = null;
  let eng = newEng(0);
  // 소리 파일 받기 (엔진마다 한 번)
  function load(e) {
    if (!ctx || e.buf || e.err || e.loading) return;
    e.loading = true;
    fetch(e.file).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
      .then((ab) => ctx.decodeAudioData(ab)).then((b) => { e.buf = b; e.loading = false; })
      .catch(() => { e.err = true; e.loading = false; });
  }
  // 엔진 바꾸기 (시험용: 알약 옆 단추)
  function useEngine(key) {
    if (!ENGS[key]) return;
    EN = ENGS[key]; ls.set('fx911eng', key);
    eng = newEng(0); load(EN); lastText = '';
    if (engBtn) engBtn.textContent = '엔진: ' + EN.name + ' ⇄';
  }
  function build() {
    ctx = new AC();
    const master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    const out = ctx.createGain(); out.gain.value = 0.8;
    const an = ctx.createAnalyser(); an.fftSize = 8192;
    master.connect(comp); comp.connect(out); out.connect(an); an.connect(ctx.destination);
    const engBus = ctx.createGain(); engBus.gain.value = 1; engBus.connect(master);
    const tone = toneChain(ctx, engBus);
    G = { master, an, engBus, tone };
    load(EN);
  }

  const rpmIn = (gear, kmh) => kmh / KPH[gear] * 1000;
  const cruiseRpm = (v) => 1100 + 2600 * Math.pow(v / 100, 0.8);   // 시속 50 → 2,600 · 100 → 3,700 · 150 → 4,700
  function shift(to, now, blip) {
    S.gear = to; S.shiftAt = now; S.shifts++;
    if (blip) S.blipUntil = now + 0.16;       // 밟으면서 내려 변속(킥다운): 잠깐 힘을 실어 준다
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

    // 가속 페달 어림: 정속에 필요한 만큼 + 가속도(1초에 시속 4km 씩 살살 올리면 0.45쯤, 12km 넘게 확 올리면 1). 뚜렷이 줄고 있으면 발을 뗀 것(0)
    let thr = S.acc < -1.2 ? 0 : clamp(0.1 + S.kmh / 520 + S.acc / 13, 0, 1);
    if (!moving) thr = 0;
    S.thr = thr;
    const blip = wall < S.blipUntil;

    // 변속: 발을 떼고 줄어들면 내려 변속(엔진 브레이크). 발을 뗀 동안은 올려 변속하지 않는다
    let rpm = moving ? rpmIn(S.gear, S.kmh) : IDLE;
    if (moving && wall - S.shiftAt > 0.6) {
      // 같은 속도로 달릴 때의 회전수는 cruiseRpm(속도) 둘레(0.8~1.2배) — 속도가 오르면 소리도 높아진다. 세게 밟으면 더 높은 회전수까지 끈다
      const cr = cruiseRpm(S.kmh);
      const up = thr === 0 ? 6800 : Math.min(6500, Math.max(cr * 1.2, 2200 + Math.pow(thr, 1.3) * 4700)), down = thr === 0 ? Math.max(1700, cr * 0.6) : cr * 0.8;
      const lower = S.gear > 1 && (S.gear > 2 || S.kmh < 12) ? rpmIn(S.gear - 1, S.kmh) : 1e9;
      if (rpm > up && S.gear < TOP) shift(S.gear + 1, wall, false);
      else if (rpm < down && lower < 4800) shift(S.gear - 1, wall, false);   // 줄이며 내려 변속: 튀는 소리 없이 조용히 (잇달아 '웅' 하면 오락기 소리 같다)
      else if (thr > 0.8 && rpm < 3600 && lower < 6000) shift(S.gear - 1, wall, true);   // 킥다운
      rpm = rpmIn(S.gear, S.kmh);
    }
    if (S.gear === 1) rpm = Math.max(rpm, IDLE + thr * 1500);   // 출발: 클러치가 미끄러지는 동안
    rpm = clamp(rpm, IDLE, RED);
    S.rpm += (rpm - S.rpm) * Math.min(1, dt * (rpm > S.rpm ? 7 : 5));   // 변속 때 음높이가 뚝 끊기지 않고 미끄러지듯 넘어가게
    const want = wall < S.cutUntil ? 0 : blip ? Math.max(thr, 0.55) : thr;
    S.load += (want - S.load) * Math.min(1, dt * (want > S.load ? 9 : 5));

    if (!ctx || !G || ctx.state !== 'running') return paint();
    // 안내 음성이 나오는 동안은 줄인다
    if (window.speechSynthesis && speechSynthesis.speaking) S.duckUntil = Math.max(S.duckUntil, wall + 0.4);
    const duck = wall < S.duckUntil ? 0.28 : 1;
    // 오래 서 있으면(20초) 공회전 소리도 서서히 끈다
    const rest = !moving && S.stillSince && wall - S.stillSince > 20 ? 0 : 1;
    const t = ctx.currentTime;
    const set = (p, v, tc) => p.setTargetAtTime(v, t, tc || 0.035);
    // 엔진: 앞으로 0.25초 치 조각을 건다
    if (EN.buf) {
      if (eng.t < t + 0.1) eng = newEng(t + 0.2);   // 처음이거나 오래 멈춰 있었으면 지금부터 (첫 조각은 한 주기 앞에서 시작하므로 넉넉히)
      // 회전수는 실제 엔진처럼 아주 조금씩 흔들린다 (꼭 같은 높이로 이어지면 기계 소리 같다)
      const wob = 1 + 0.004 * Math.sin(wall * 2.1) + 0.003 * Math.sin(wall * 5.3 + 1);
      const now = { rpm: S.rpm * wob, load: S.load };
      schedule(ctx, G.tone.inp, EN, eng, t + 0.25, () => now);
      G.tone.set(t, S.load, S.rpm / RED);
    }
    set(G.master.gain, VOLS[S.vol] * duck * rest, duck < 1 ? 0.08 : 0.3);
    paint();
  }

  // 지도 왼쪽 위 작은 알약: 지금 단·회전수. 누르면 끔 → 작게 → 보통 → 크게
  let pill = null, engBtn = null, lastText = '';
  function paint() {
    if (!pill) return;
    const locked = !ctx || ctx.state !== 'running';
    const txt = EN.err ? EN.name + ' · 소리 파일을 못 받았어요' : S.rev === 0 ? EN.name + ' · 눌러서 들어 보기' : S.vol === 0 ? EN.name + ' 꺼짐' : locked ? EN.name + ' · 화면을 한 번 누르세요' : EN.name + ' · ' + S.gear + '단 · ' + (Math.round(S.rpm / 100) * 100).toLocaleString('en-US') + ' rpm';
    if (txt !== lastText) { pill.textContent = txt; lastText = txt; }
  }
  function mount() {
    pill = document.createElement('button');
    pill.type = 'button'; pill.id = 'fx911Pill';
    pill.setAttribute('aria-label', '엔진 효과음 (시험)');
    const row = document.createElement('div');
    row.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:9999;display:flex;gap:6px';
    const look = 'padding:6px 12px;border:0;border-radius:999px;' +
      'background:rgba(20,20,20,.72);color:#fff;font:600 13px/1.2 system-ui,sans-serif;letter-spacing:.2px;white-space:nowrap;-webkit-tap-highlight-color:transparent';
    pill.style.cssText = look;
    pill.onclick = (ev) => {
      ev.stopPropagation();
      unlock();
      if (S.rev === 0) { if (!S.vol) S.vol = 1; S.rev = Date.now() / 1000; lastText = ''; return; }   // 들어 보기 시작
      S.vol = (S.vol + 1) % VOLS.length; ls.set('fx911vol', String(S.vol));
      pill.textContent = EN.name + ' · 소리 ' + VOL_NAME[S.vol]; lastText = '';
    };
    // 엔진 바꾸기 단추: 누를 때마다 다음 녹음으로 (Urus → Audi → …)
    engBtn = document.createElement('button');
    engBtn.type = 'button'; engBtn.id = 'fx911Eng'; engBtn.style.cssText = look;
    engBtn.textContent = '엔진: ' + EN.name + ' ⇄';
    engBtn.onclick = (ev) => { ev.stopPropagation(); unlock(); useEngine(ENG_KEYS[(ENG_KEYS.indexOf(EN.key) + 1) % ENG_KEYS.length]); };
    row.appendChild(pill); row.appendChild(engBtn);
    (document.body || document.documentElement).appendChild(row);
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
  // 들어 보기(…?rev): 달리지 않고 정해 둔 속도 흐름을 되풀이 — 살살 50 까지 → 정속 → 살살 100 까지 → 정속 → 줄였다가 확 가속 → 발 떼고 멈춤. [초, 시속]
  const REV = [[0, 0], [2, 0], [14, 50], [19, 50], [31, 100], [36, 100], [40, 60], [43, 60], [47.5, 118], [50, 116], [58, 0], [61, 0]];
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
    feed, useEngine,
    get eng() { return EN.name; },
    get ready() { return !!EN.buf; },
    // 시험용: 소리 없이 한 번에 그려 본다. keys = [[초, 회전수, 밟는 정도 0~1], …] → Float32Array (스피커로 나가지 않는다)
    async render(keys, rate) {
      const dur = keys[keys.length - 1][0], c = new OfflineAudioContext(1, Math.ceil(dur * (rate || 24000)), rate || 24000), st = newEng(0.12);
      const at = (t) => { let k = 1; while (k < keys.length - 1 && keys[k][0] < t) k++; const a = keys[k - 1], b = keys[k], u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return { rpm: a[1] + u * (b[1] - a[1]), load: a[2] + u * (b[2] - a[2]) }; };
      const tone = toneChain(c, c.destination);
      for (let t = 0; t < dur; t += 0.05) { const p = at(t); tone.set(t, p.load, p.rpm / RED); }
      schedule(c, tone.inp, EN, st, dur - 0.3, at);
      return (await c.startRendering()).getChannelData(0);
    },
  };
  setInterval(tick, 50);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
