// Общие функции для всех экранов.
// Любая ошибка видна на экране, а не превращается в пустую страницу.
window.addEventListener('error', (e) => {
  if (e.target && e.target.tagName && e.target.tagName !== 'SCRIPT') return; // картинки не считаем
  const box = document.createElement('div');
  box.className = 'card';
  box.style.cssText = 'border-color:#ff6b78;color:#ff6b78;margin:12px 0';
  box.textContent = 'Ошибка: ' + (e.message || (e.target && e.target.src) || 'неизвестная') + '. Сделайте скриншот и пришлите.';
  (document.querySelector('.wrap') || document.body).prepend(box);
}, true);
const S = (() => {
  let offset = 0; // разница часов сервера и устройства
  const query = new URLSearchParams(location.search);
  // онлайн-режим: страница открыта не с локального сервера, а из интернета (https)
  const ONLINE = location.protocol === 'https:' || location.protocol === 'file:' || query.has('online');
  const room = () => String(query.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  let transport = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[data-src="${src}"]`)) { resolve(); return; }
      const el = document.createElement('script');
      el.src = src;
      el.dataset.src = src;
      el.onload = resolve;
      el.onerror = () => reject(new Error('Не загрузился ' + src));
      document.head.appendChild(el);
    });
  }

  // params: { role, id?, key? }; extra: { onMessage } для онлайн-режима
  function connect(params, onState, onStatus, extra = {}) {
    if (ONLINE) return connectOnline(params, onState, onStatus, extra);
    let es;
    let retry;
    function open() {
      es = new EventSource('/events?' + new URLSearchParams(params));
      es.onopen = () => onStatus && onStatus(true);
      es.onmessage = (e) => {
        const st = JSON.parse(e.data);
        offset = st.now - Date.now();
        onState(st);
      };
      es.onerror = () => {
        onStatus && onStatus(false);
        if (es.readyState === EventSource.CLOSED) {
          clearTimeout(retry);
          retry = setTimeout(open, 2000);
        }
      };
    }
    open();
    return { close: () => es && es.close() };
  }

  function connectOnline(params, onState, onStatus, extra) {
    const st = (s) => { offset = s.now - Date.now(); onState(s); };
    const status = (on, msg) => onStatus && onStatus(on, msg);
    const local = params.role === 'host' && !room();
    // скрипты качаются параллельно (раньше — по очереди, это лишние секунды на медленном интернете)
    const ready = Promise.all([loadScript('vendor/paho-mqtt-min.js'), loadScript('online.js'), local ? loadScript('engine.js') : null])
      .then(() => {
        transport = local
          ? SvoyakOnline.startHost({ onState: st, onStatus: status, store })
          : SvoyakOnline.connectRemote({ code: room(), hello: () => ({ t: 'hello', ...params }), onState: st, onStatus: status, onMessage: extra.onMessage });
        return transport;
      })
      .catch((e) => status(false, e.message));
    return { close: () => ready.then(() => transport && transport.close()), ready };
  }

  async function post(body) {
    if (ONLINE) {
      if (!transport) throw new Error('Подключаемся…');
      return transport.post(body);
    }
    const r = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({ error: 'Нет связи с сервером' }));
    if (!r.ok || j.error) throw new Error(j.error || 'Ошибка');
    return j;
  }

  const serverNow = () => Date.now() + offset;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function store(key, val) {
    try {
      if (val === undefined) return localStorage.getItem(key);
      if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, val);
    } catch { return null; }
  }

  function playerId() {
    let id = store('svoyak.id');
    if (!id) {
      id = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      store('svoyak.id', id);
    }
    return id;
  }

  let ctx;
  function beep(freq = 880, ms = 180, type = 'square', vol = 0.15) {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.value = vol;
      o.connect(g).connect(ctx.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000);
      o.stop(ctx.currentTime + ms / 1000 + 0.02);
    } catch { /* звук не обязателен */ }
  }
  // браузеры разрешают звук только после касания
  document.addEventListener('pointerdown', () => { if (!ctx) beep(1, 1, 'sine', 0.0001); }, { once: true });

  const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* нет */ } };

  let toastTimer;
  function toast(text) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2500);
  }

  function nameOf(st, id) {
    const p = st.players.find((x) => x.id === id);
    return p ? p.name : '—';
  }

  // табло: темы строками, цены столбцами
  function boardHtml(st, { clickable = false, cats = null } = {}) {
    const cols = Math.max(...st.board.themes.map((t) => t.cells.length), 1);
    return `<div class="board" style="--cols:${cols}">` + st.board.themes.map((t, ti) => `
      <div class="trow">
        <div class="theme">${esc(t.name)}</div>
        ${t.cells.map((c, qi) => {
          const cat = cats && cats[ti] && cats[ti][qi] ? ' cat' : '';
          if (clickable && !c.used) return `<button class="cell${cat}" data-pick="${ti}:${qi}" aria-label="${esc(t.name)} за ${c.price}">${c.price}</button>`;
          return `<div class="cell${c.used ? ' used' : ''}">${c.used ? '' : c.price}</div>`;
        }).join('')}
      </div>`).join('') + '</div>';
  }

  function scoresHtml(st, { me = null } = {}) {
    const sorted = [...st.players].sort((a, b) => b.score - a.score);
    return '<div class="scores">' + sorted.map((p) => `
      <div class="score-row${p.id === me ? ' me' : ''}${p.id === st.answering ? ' answering' : ''}">
        <span class="dot${p.online ? ' on' : ''}" title="${p.online ? 'в сети' : 'не в сети'}"></span>
        <span class="nm">${esc(p.name)}${p.id === me ? ' (вы)' : ''}</span>
        ${p.id === st.chooser && st.phase === 'board' ? '<span class="chip">выбирает</span>' : ''}
        <span class="sc${p.score < 0 ? ' neg' : ''}">${p.score}</span>
      </div>`).join('') + '</div>';
  }

  // полоса таймера: elapsed от start до start+ms
  const ANSWER_MS = 10000;
  function tickTimers() {
    document.querySelectorAll('[data-timer-start]').forEach((el) => {
      const start = Number(el.dataset.timerStart);
      const ms = Number(el.dataset.timerMs) || ANSWER_MS;
      const left = Math.max(0, 1 - (serverNow() - start) / ms);
      const bar = el.querySelector('i');
      if (bar) bar.style.transform = `scaleX(${left})`;
      const sec = el.parentElement && el.parentElement.querySelector('[data-timer-sec]');
      if (sec) sec.textContent = Math.ceil(left * ms / 1000);
    });
    requestAnimationFrame(tickTimers);
  }
  requestAnimationFrame(tickTimers);

  // картинки из галереи ведущего: приходят отдельным сообщением и лежат в памяти
  const imgCache = new Map();
  const imgListeners = [];
  function cacheImage(id, data) {
    if (!id || !data || imgCache.get(id) === data) return;
    imgCache.set(id, data);
    imgListeners.forEach((f) => { try { f(id); } catch { /* не важно */ } });
  }
  const onImage = (f) => imgListeners.push(f);

  function mediaUrl(src) {
    if (!src) return '';
    if (String(src).startsWith('local:')) return ONLINE ? imgCache.get(src.slice(6)) || '' : '/img/' + src.slice(6);
    if (/^(https?:)?\/\//.test(src) || src.startsWith('/')) return src;
    return (ONLINE ? '../media/' : '/media/') + src.split('/').map(encodeURIComponent).join('/');
  }
  function imageHtml(q) {
    if (!q) return '';
    return (q.big ? `<div class="q-big">${esc(q.big)}</div>` : '')
      + (q.image ? (q.imgReady === false ? '<p class="center"><b>Картинка загружается у всех… покажем одновременно</b></p>'
        : mediaUrl(q.image) ? `<img class="q-img" src="${esc(mediaUrl(q.image))}" alt=""${q.imageFallback ? ` onerror="this.onerror=null;this.src='${esc(q.imageFallback)}'"` : ''}>` : '<p class="muted center">Картинка загружается…</p>') : '');
  }

  // мелодия нотами: "E5/1 B4/.5 -/.5 …" (нота/длительность в долях, "-" — пауза)
  let melodyStop = null;
  function playMelody(str, bpm = 120) {
    stopMelody();
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
    } catch { return; }
    const beat = 60 / (Number(bpm) || 120);
    const SEMI = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
    const master = ctx.createGain();
    master.gain.value = 0.18;
    master.connect(ctx.destination);
    let t = ctx.currentTime + 0.08;
    for (const tok of String(str).trim().split(/\s+/)) {
      const [n, d] = tok.split('/');
      const dur = (Number(d) || 1) * beat;
      const m = /^([A-G])(#|b)?(\d)$/.exec(n);
      if (m) {
        const semis = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = 440 * Math.pow(2, semis / 12);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(1, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.08, dur * 0.92));
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + dur);
      }
      t += dur;
    }
    melodyStop = () => { try { master.disconnect(); } catch { /* уже */ } };
  }
  function stopMelody() { if (melodyStop) { melodyStop(); melodyStop = null; } }

  // QR-код ссылки (svg), если библиотека загружена
  async function qrSvg(text, cell = 5) {
    try {
      await loadScript('vendor/qrcode.js');
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
    } catch { return ''; }
  }

  // особые вопросы: название и правило
  const SPECIAL = {
    cat: { label: 'Кот в мешке', rule: 'Выбравший передаёт вопрос другому игроку. Сам вопрос появится после передачи.' },
    norisk: { label: 'Без риска', rule: 'Кто первым нажмёт — отвечает. Верно — вдвое больше, ошибка без минуса.' },
    auction: { label: 'Ставка', rule: 'Кто первым нажмёт — ставит от цены вопроса до всего счёта и отвечает.' },
    plusminus: { label: 'Плюс на минус', rule: 'Кто первым нажмёт — у того счёт меняет знак: +300 станет −300, а −300 станет +300.' },
    bonus: { label: 'Бонус', rule: 'Какой — узнаете, когда кто-то нажмёт кнопку.' },
    gift: { label: 'Попроси баллы', rule: 'Кто первым нажмёт — просит у ведущего баллы. Сколько дать, решает ведущий.' },
    plus: { label: 'Быстрые баллы', rule: 'Кто первым нажмёт — получает баллы.' },
    annul: { label: 'Аннуляция', rule: 'Кто первым нажал — его счёт обнуляется.' },
    minus: { label: 'Минус баллы', rule: 'Дебаф: кто первым нажал — теряет баллы.' },
    swap: { label: 'Обмен баллами', rule: 'Кто первым нажал — меняется счётом с любым игроком на выбор.' },
    tax: { label: 'Налог', rule: 'Дебаф: кто первым нажал — отдаёт баллы тому, у кого меньше всех.' },
    luck: { label: 'Удача', rule: 'Выбравший получает баллы просто так.' },
    approx: { label: 'Отвечай приблизительно', rule: 'Кто первым нажмёт — отвечает. Засчитывается и примерный ответ.' },
  };
  function specialHtml(q) {
    const s = q && SPECIAL[q.type];
    return s ? `<div class="special"><span class="tag">${s.label}</span><span>${s.rule}</span></div>` : '';
  }

  const VERSION = '41 · быстрее загрузка, кнопка «Поделиться»';
  // сетка тем финала; clickable — можно убирать
  function finalGridHtml(fs, clickable) {
    return '<div class="fgrid">' + fs.options.map((o) => (clickable && !o.removed
      ? `<button class="fopt" data-rmfinal="${o.i}">${esc(o.theme)}</button>`
      : `<div class="fopt${o.removed ? ' removed' : ''}">${esc(o.theme)}</div>`)).join('') + '</div>';
  }

  // карточки-бонусы вместо вопроса (у них нет «Ответ:»)
  const isCard = (type) => ['gift', 'plusminus', 'plus', 'luck', 'annul', 'minus', 'tax', 'swap'].includes(type);

  // ---- клипы YouTube: играют с секунды start до end, потом можно досмотреть ----
  let ytReady = null;
  let ytPlayer = null;
  let ytHost = null;
  function loadYT() {
    if (!ytReady) {
      ytReady = new Promise((resolve) => {
        const prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(); };
        loadScript('https://www.youtube.com/iframe_api').catch(() => resolve());
        setTimeout(resolve, 10000);
      });
    }
    return ytReady;
  }
  // Плеер один на страницу. Играет только по команде ведущего; первое нажатие игрока на сам плеер
  // «разблокирует» звук на iPhone — это воспроизведение сразу ставим на паузу.
  let ytAllow = false;
  let ytUnlocked = false;
  const unlockListeners = [];
  const onVideoUnlock = (f) => unlockListeners.push(f);
  // свой файл (video.src из media/) — обычный <video>, правила те же: играет только по команде ведущего
  let lv = null;
  let lvEnd = 0;
  const markUnlocked = () => { if (!ytUnlocked) { ytUnlocked = true; unlockListeners.forEach((f) => f()); } };
  function localPlayer(el, video) {
    if (lv && lv.parentNode === el) { // тот же элемент — на iPhone он остаётся «разблокированным»
      if (lv.dataset.src !== video.src) { lv.dataset.src = video.src; lv.src = mediaUrl(video.src); }
      return lv;
    }
    if (ytHost === el) { ytPlayer = null; ytHost = null; }
    el.innerHTML = '';
    lv = document.createElement('video');
    lv.setAttribute('playsinline', '');
    lv.playsInline = true;
    lv.controls = true;
    lv.preload = 'auto';
    lv.dataset.src = video.src;
    lv.src = mediaUrl(video.src);
    lv.style.cssText = 'width:100%;height:100%;background:#000';
    lv.addEventListener('play', () => { if (!ytAllow) { lv.pause(); markUnlocked(); } });
    lv.addEventListener('timeupdate', () => { if (lvEnd && lv.currentTime >= lvEnd) { lv.pause(); lvEnd = 0; } });
    lv.addEventListener('pause', () => { ytAllow = false; });
    lv.addEventListener('ended', () => { ytAllow = false; });
    el.appendChild(lv);
    return lv;
  }
  function createPlayer(el, onReady) {
    if (lv && lv.parentNode === el) lv = null;
    el.innerHTML = '<div id="ytPlayerBox"></div>';
    ytHost = el;
    ytPlayer = new window.YT.Player('ytPlayerBox', {
      width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, controls: 1, fs: 0, iv_load_policy: 3 }, // fs: 0 — без полноэкранного режима, где шторка не закрывает название
      events: {
        onReady: (e) => onReady(e.target),
        onStateChange: (e) => {
          if (e.data === 1 && !ytAllow) { // играет без команды ведущего — это разблокировка
            e.target.pauseVideo();
            if (!ytUnlocked) { ytUnlocked = true; unlockListeners.forEach((f) => f()); }
          }
          if (e.data === 1 && ytAllow && !ytUnlocked) { ytUnlocked = true; unlockListeners.forEach((f) => f()); }
          if (e.data === 0 || e.data === 2) ytAllow = false;
        },
      },
    });
  }
  // подготовить плеер к вопросу, ничего не играя
  async function prepareVideo(el, video) {
    if (video.src) { ytAllow = false; const v = localPlayer(el, video); v.pause(); return; }
    await loadYT();
    if (!window.YT || !window.YT.Player) return;
    if (ytPlayer && ytHost === el && ytPlayer.cueVideoById) { ytAllow = false; ytPlayer.cueVideoById({ videoId: video.id, startSeconds: video.start || 0 }); return; }
    createPlayer(el, (p) => p.cueVideoById({ videoId: video.id, startSeconds: video.start || 0 }));
  }
  // part: 'clip' — с начала (len секунд или до end), 'rest' — продолжить с from
  async function playVideo(el, video, part, len, from) {
    const start = video.start || 0;
    if (video.src) {
      const v = localPlayer(el, video);
      ytAllow = true;
      lvEnd = part === 'rest' ? 0 : len ? start + Number(len) : video.end || 0;
      try { v.currentTime = part === 'rest' ? from || video.end || start : start; } catch { /* ещё не загрузилось */ }
      v.muted = false;
      try { await v.play(); markUnlocked(); } catch { ytAllow = false; toast('Нажмите на видео, чтобы включить звук'); }
      return;
    }
    let opts;
    if (part === 'rest') opts = { videoId: video.id, startSeconds: from || video.end || start };
    else {
      const end = len ? start + Number(len) : video.end;
      opts = { videoId: video.id, startSeconds: start, ...(end ? { endSeconds: end } : {}) };
    }
    ytAllow = true;
    if (ytPlayer && ytHost === el && ytPlayer.loadVideoById) { ytPlayer.loadVideoById(opts); return; }
    await loadYT();
    if (!window.YT || !window.YT.Player) { toast('YouTube не загрузился'); return; }
    createPlayer(el, (p) => { ytAllow = true; p.loadVideoById(opts); });
  }
  const videoUnlocked = () => ytUnlocked;
  // шторка поверх плеера: 'full' — закрыть всё (песни, звуки), 'top' — только название ролика
  function setVideoCover(el, mode) {
    let c = el.querySelector('.vcover');
    if (!mode) { if (c) c.remove(); return; }
    if (!c) { c = document.createElement('div'); el.appendChild(c); }
    c.className = 'vcover ' + mode;
    c.textContent = mode === 'full' ? '♪ Слушаем…' : mode === 'unlock' ? '👆 Нажмите сюда один раз, чтобы слышать звук' : '';
  }
  function stopVideo() { ytAllow = false; lvEnd = 0; try { if (lv) lv.pause(); if (ytPlayer && ytPlayer.pauseVideo) ytPlayer.pauseVideo(); } catch { /* нет плеера */ } }
  // ссылка YouTube -> { id, start }
  function parseYouTube(url) {
    const s = String(url || '').trim();
    const m = /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/.exec(s) || /^([A-Za-z0-9_-]{11})$/.exec(s);
    if (!m) return null;
    const t = /[?&#]t=(\d+)/.exec(s);
    return { id: m[1], start: t ? Number(t[1]) : 0 };
  }
  // "1:23" или "83" -> секунды
  const toSec = (v) => { const p = String(v || '').trim().split(':').map(Number); return p.some(isNaN) ? 0 : p.reduce((a, x) => a * 60 + x, 0); };

  // заранее загрузить картинку и сообщить, когда готово (или не получилось)
  const preloaded = new Set();
  function preloadImage(url, done) {
    if (!url) return;
    if (preloaded.has(url)) { done(); return; }
    const img = new Image();
    img.onload = () => { preloaded.add(url); done(); };
    img.onerror = () => done();
    img.src = url;
  }

  return { preloadImage, prepareVideo, onVideoUnlock, videoUnlocked, setVideoCover, cacheImage, onImage, isCard, playVideo, stopVideo, parseYouTube, toSec, finalGridHtml, VERSION, playMelody, stopMelody, SPECIAL, specialHtml, ONLINE, room, qrSvg, transport: () => transport, mediaUrl, imageHtml, connect, post, serverNow, esc, store, playerId, beep, vibrate, toast, nameOf, boardHtml, scoresHtml, ANSWER_MS };
})();
