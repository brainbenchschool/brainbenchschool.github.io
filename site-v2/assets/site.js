/* Brainbench High School: behaviour.
   Layout is measured once (and again on resize); the scroll loop then reads only scrollY, so nothing forces layout while
   you scroll. Moving parts (the notice board, the wheel, the hero frames) ease toward where the scroll says they should be,
   which is what makes them glide. Snap points for the magnetic pages are laid down from the same measurements.
   Reduced motion is read from <html class="reduced">. */
(() => {
  const root = document.documentElement, $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const reduced = root.classList.contains('reduced'), touch = root.classList.contains('touch');
  const clamp01 = x => Math.max(0, Math.min(1, x));

  /* ---------- languages ----------
     The page is written in English. assets/i18n.js carries Hindi, Telugu and Urdu: a key for every piece of text
     (data-i: its inner HTML; data-ix: its own words beside an icon; data-i-alt and friends: an attribute) and the
     sentences the script itself writes. The English is read here, before anything on the page is rewritten. */
  const LANGS = ['en', 'hi', 'te', 'ur'], I18N = window.BB_I18N || {};
  const CODE = { en: 'EN', hi: 'हिं', te: 'తె', ur: 'اردو' }, NAME = { en: 'English', hi: 'हिन्दी', te: 'తెలుగు', ur: 'اردو' };
  const ATTRS = { alt: 'alt', 'aria-label': 'aria-label', placeholder: 'placeholder', title: 'title', caption: 'data-caption' };
  const tHTML = $$('[data-i]').map(el => [el, el.dataset.i, el.innerHTML]);
  const tText = $$('[data-ix]').map(el => [el, el.dataset.ix, [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim())]).filter(r => r[2]).map(r => [...r, r[2].textContent]);
  const tAttr = Object.entries(ATTRS).flatMap(([k, a]) => $$(`[data-i-${k}]`).map(el => [el, a, el.getAttribute('data-i-' + k), el.getAttribute(a)]));
  const UI_EN = {
    language: 'Language', soundOn: 'Sound on', soundOff: 'Sound off', pause: 'Pause the wheel', play: 'Play the wheel',
    copy: 'Copy message', copied: 'Copied', selected: 'Selected: copy it now',
    hello: 'Hello Brainbench High School, I would like to enquire about admission.', parent: 'Parent', cls: 'Class', message: 'Message',
    age: "Child's age on 1 June {year}: {age}",
    young: 'Your child will be {age} on 1 June {year}. Nursery usually starts at 3, so do call us to plan ahead.',
    old: 'Your child will be {age} on 1 June {year}. Please call the office to discuss the right class.',
    suggest: 'Suggested class for {yr}: {cls} (age {age} on 1 June). The office will confirm.',
    chapters: ['Campus', 'Chairman', 'Classrooms', 'Celebrations', 'Achievers', 'Admissions']
  };
  let lang = 'en';
  const ui = (k, vars) => { let s = (I18N[lang] && I18N[lang].ui && I18N[lang].ui[k]) || UI_EN[k]; if (vars) s = s.replace(/\{(\w+)\}/g, (_, n) => vars[n]); return s; };
  function applyText(l) {
    const D = l !== 'en' && I18N[l] ? I18N[l].t || {} : null, rtl = l === 'ur';
    const mark = (el, tr) => { el.classList.toggle('is-tr', tr); if (tr && rtl) el.dir = 'rtl'; else el.removeAttribute('dir'); };
    tHTML.forEach(([el, k, en]) => { const tr = D && D[k]; el.innerHTML = tr != null ? tr : en; mark(el, tr != null); });
    tText.forEach(([el, k, node, en]) => { const tr = D && D[k]; node.textContent = tr != null ? en.replace(en.trim(), tr) : en; mark(el, tr != null); });
    tAttr.forEach(([el, a, k, en]) => { const tr = D && D[k]; el.setAttribute(a, tr != null ? tr : en); });
  }

  /* ---------- words for the "say" scene ---------- */
  const splitWords = p => {
    const walk = (node, hl) => {
      [...node.childNodes].forEach(n => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(t => {
            if (!t) return;
            if (/^\s+$/.test(t)) { frag.append(t); return; }
            const s = document.createElement('span'); s.className = 'w' + (hl ? ' hl' : ''); s.textContent = t; frag.append(s);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== 'SUP') walk(n, hl || n.tagName === 'MARK-HL');
      });
    };
    walk(p, false);
  };
  $$('[data-words]').forEach(splitWords);

  /* ---------- the parts the scroll loop drives ---------- */
  const nav = $('#nav'), mbar = $('.mbar'), pencil = $('.pencil'), adm = $('#admissions');
  const scenes = $$('main > section[data-tone], footer[data-tone]');
  const links = $$('.nav-links a, .dots a');
  const hero = $('.hero'), cards = $$('.hero .card');
  const say = $('.say'); let sayWords = [], mark = null, lastHl = -1;
  const readSay = () => { sayWords = say ? $$('.w', say) : []; mark = say && $('mark-hl', say); lastHl = sayWords.reduce((m, w, i) => w.classList.contains('hl') ? i : m, -1); if (mark && reduced) mark.classList.add('lit'); };
  readSay();
  if (mark && reduced) mark.classList.add('lit');
  const life = $('.life'), track = life && $('.track', life), photos = track ? $$('.ph', track) : [];
  const wheel = $('.moments'), ring = wheel && $('.wring', wheel), frames = ring ? $$('figure', ring) : [];
  const N = frames.length, STEP = N ? 360 / N : 0;

  /* ---------- measurements: on load and resize, never while scrolling ---------- */
  const M = { vh: innerHeight, max: 1, secs: [], say: null, life: null, adm: null };
  function measure() {
    const y0 = scrollY, top = el => el.getBoundingClientRect().top + y0, vh = innerHeight;
    M.vh = vh; M.max = Math.max(1, root.scrollHeight - vh);
    M.secs = scenes.map(el => ({ el, tone: el.dataset.tone, id: el.id, top: top(el), h: el.offsetHeight }));
    M.say = say ? { top: top(say), h: say.offsetHeight } : null;
    M.adm = adm ? { top: top(adm), h: adm.offsetHeight } : null;
    if (life && track && !reduced) {
      const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0, tl = track.getBoundingClientRect().left;
      const max = Math.max(0, track.scrollWidth - innerWidth + pad);
      M.life = { top: top(life), h: life.offsetHeight, max, stops: photos.map(ph => max ? clamp01((ph.getBoundingClientRect().left - tl - pad) / max) : 0) };
    } else M.life = null;
    buildSnaps(); kick();
  }

  /* ---------- magnetic pages ---------- */
  const snapBox = document.createElement('div'); snapBox.className = 'snaps'; snapBox.setAttribute('aria-hidden', 'true'); document.body.append(snapBox);
  function buildSnaps() {
    const vh = M.vh, max = M.max, pts = [];
    const add = (y, pri) => pts.push({ y: Math.round(Math.max(0, Math.min(max, y))), pri });
    M.secs.forEach(s => {
      const el = s.el, run = s.h - vh;
      if (el === say) { add(s.top, 2); if (!reduced) add(s.top + s.h - vh * 1.25, 1); return; }        // dim sentence, then fully lit
      if (el === wheel) { add(s.top, 2); if (run > vh * .15) add(s.top + run, 1); return; }               // the wheel is one page
      if (el === life && M.life) { add(s.top, 2); M.life.stops.forEach(p => add(s.top + p * run, 1)); add(s.top + run, 1); return; } // one stop per photo
      const pad = parseFloat(getComputedStyle(el).paddingTop) || 0, start = s.top - Math.max(0, 100 - pad);
      add(start, 2);
      const end = s.top + s.h - vh;                                                                        // tall scenes: a page at a time
      if (end > start + vh * .2) { const n = Math.ceil((end - start) / (vh * .86)); for (let k = 1; k <= n; k++) add(start + (end - start) * k / n, 1); }
    });
    add(max, 1);
    pts.sort((a, b) => a.y - b.y);
    const out = [];
    pts.forEach(p => { const last = out[out.length - 1]; if (last && p.y - last.y < vh * .2) { if (p.pri > last.pri) out[out.length - 1] = p; } else out.push(p); });
    snapBox.innerHTML = out.map(p => `<i style="top:${p.y}px"></i>`).join('');
    root.classList.add('snap');
  }
  // typing in the admission slip never fights the magnet (the keyboard moves the page on phones)
  const form = $('#enquiry');
  if (form) {
    form.addEventListener('focusin', () => root.classList.add('free'));
    form.addEventListener('focusout', e => { if (!form.contains(e.relatedTarget)) root.classList.remove('free'); });
  }

  /* ---------- the scroll loop ---------- */
  let raf = 0, lastT = 0, lastY = scrollY, tone = root.dataset.tone, lastOn = null, curX = 0, curA = 0, front = -1, heroPx = null;
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const near = (box, y, vh) => box && y + vh * 2 > box.top && y - vh < box.top + box.h;
  function tick(t) {
    raf = 0;
    const dt = lastT ? Math.min(64, t - lastT) : 16, ease = 1 - Math.exp(-dt / 70); lastT = t;
    const y = scrollY, vh = M.vh, mid = y + vh * .5; let moving = false;
    // tone: the scene across the middle of the screen colours the whole page
    const s = M.secs.find(s => s.top <= mid && s.top + s.h > mid);
    if (s && s.tone !== tone) { tone = s.tone; root.dataset.tone = tone; }
    const on = s ? s.id : '';
    if (on !== lastOn) { lastOn = on; links.forEach(a => a.getAttribute('href') === '#' + on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); }
    // nav tucks away while reading down, returns on the way up
    if (y > 240 && y > lastY + 4) nav.classList.add('is-min'); else if (y < lastY - 4 || y < 240) nav.classList.remove('is-min');
    lastY = y;
    if (mbar) mbar.classList.toggle('show', y > vh * .8 && !(M.adm && M.adm.top < y + vh && M.adm.top + M.adm.h > y));
    if (pencil) pencil.style.setProperty('--p', clamp01(y / M.max).toFixed(4));
    if (!reduced) {
      // hero: frames drift apart as the page leaves
      if (hero && y < vh * 1.4) {
        if (heroPx === null) heroPx = y;
        heroPx += (y - heroPx) * ease; if (Math.abs(y - heroPx) > .3) moving = true; else heroPx = y;
        cards.forEach((c, i) => { const sg = i % 2 ? 1 : -1; c.style.setProperty('--px', (sg * heroPx * .18).toFixed(1) + 'px'); c.style.setProperty('--py', (-heroPx * (.12 + (i % 4) * .05)).toFixed(1) + 'px'); });
      }
      // say: light the sentence word by word, then the highlighter
      if (M.say && near(M.say, y, vh)) {
        const p = clamp01((y - M.say.top + vh * .15) / (M.say.h - vh * 1.1)), n = Math.round(p * sayWords.length);
        sayWords.forEach((w, i) => w.classList.toggle('on', i < n)); if (mark) mark.classList.toggle('lit', n > lastHl);
      }
      // notice board: the row glides sideways while the page scrolls down
      if (M.life) {
        const L = M.life, target = -clamp01((y - L.top) / Math.max(1, L.h - vh)) * L.max;
        if (near(L, y, vh)) { curX += (target - curX) * ease; if (Math.abs(target - curX) > .25) moving = true; else curX = target; } else curX = target;
        track.style.transform = `translate3d(${curX.toFixed(2)}px,0,0)`;
      }
    }
    if (moving) kick(); else lastT = 0;
  }
  addEventListener('scroll', kick, { passive: true });
  let rz = 0; const remeasure = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(measure); };
  addEventListener('resize', remeasure); addEventListener('load', remeasure);
  if (document.fonts) document.fonts.ready.then(remeasure);
  if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe($('main'));
  measure();

  /* ---------- hero: frames follow the pointer, a little ---------- */
  if (hero && !reduced && !touch) {
    let tx = 0, ty = 0, mx = 0, my = 0, praf = 0;
    const step = () => { mx += (tx - mx) * .08; my += (ty - my) * .08; hero.style.setProperty('--mx', mx.toFixed(3)); hero.style.setProperty('--my', my.toFixed(3)); praf = Math.abs(tx - mx) + Math.abs(ty - my) > .001 ? requestAnimationFrame(step) : 0; };
    hero.addEventListener('pointermove', e => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; if (!praf) praf = requestAnimationFrame(step); });
  }
  // glass rim turns toward the pointer
  if (!touch) { const bar = $('.nav .bar'); addEventListener('pointermove', e => { const b = bar.getBoundingClientRect(); const a = Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2)) * 180 / Math.PI + 90; root.style.setProperty('--spec', a.toFixed(0) + 'deg'); }, { passive: true }); }

  /* ---------- arrivals ---------- */
  const rv = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rv.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
  $$('.rv').forEach(n => rv.observe(n));

  /* ---------- numbers count up once ---------- */
  const count = el => {
    const end = +el.dataset.count, plain = el.hasAttribute('data-plain'), start = plain ? end - 10 : 0, t0 = performance.now(), dur = 1400;
    if (reduced) { el.textContent = end; return; }
    const f = t => { const p = clamp01((t - t0) / dur), e = 1 - Math.pow(1 - p, 4); el.textContent = Math.round(start + (end - start) * e); if (p < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  };
  const co = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { count(e.target); co.unobserve(e.target); } }), { threshold: .6 });
  $$('[data-count]').forEach(n => co.observe(n));

  /* ---------- film ---------- */
  const film = $('.film'), v = film && $('video', film);
  if (v) {
    const play = $('.play', film), snd = $('.sound', film), chaps = $$('.chapters button', film), lbl = $('span', snd);
    const setSound = on => { v.muted = !on; snd.setAttribute('aria-pressed', on); lbl.textContent = ui(on ? 'soundOn' : 'soundOff'); $('.on', snd).style.display = on ? '' : 'none'; $('.off', snd).style.display = on ? 'none' : ''; };
    play.addEventListener('click', () => { setSound(true); v.currentTime = 0; v.play().catch(() => {}); film.classList.add('playing'); });
    snd.addEventListener('click', () => { setSound(v.muted); if (v.paused) { v.play(); film.classList.add('playing'); } });
    v.addEventListener('click', () => v.paused ? v.play() : v.pause());
    v.addEventListener('pause', () => { if (!v.ended) film.classList.remove('playing'); });
    v.addEventListener('play', () => film.classList.add('playing'));
    v.addEventListener('ended', () => { film.classList.remove('playing'); setSound(false); });
    chaps.forEach(c => c.addEventListener('click', () => { v.currentTime = +c.dataset.t; if (v.paused) { setSound(true); v.play(); } }));
    v.addEventListener('timeupdate', () => {
      const t = v.currentTime, d = v.duration || 29;
      chaps.forEach((c, i) => { const a = +c.dataset.t, b = chaps[i + 1] ? +chaps[i + 1].dataset.t : d; c.style.setProperty('--f', clamp01((t - a) / (b - a)).toFixed(3)); c.classList.toggle('on', t >= a && t < b); });
    });
    // the same film in four languages; chapters keep their times
    const src = $('source', v);
    document.addEventListener('bb:lang', ({ detail: l }) => {
      const sfx = l === 'en' ? '' : '-' + l, file = `media/brainbench-film${sfx}.mp4`, get = $('.get', film);   // the link is re-read: its sentence was just rewritten
      chaps.forEach((c, i) => { c.firstChild.textContent = ui('chapters')[i]; c.lang = l; });
      lbl.textContent = ui(v.muted ? 'soundOff' : 'soundOn');
      if (get) get.href = 'https://brainbenchschool.com/' + file;
      if (src.getAttribute('src') === file) return;
      const t = v.currentTime, playing = !v.paused;
      src.src = file; v.poster = `media/film-poster${sfx}.webp`; v.load();
      v.addEventListener('loadedmetadata', () => { if (t) v.currentTime = Math.min(t, v.duration - .1); if (playing) v.play().catch(() => {}); }, { once: true });
    });
    // leaving the film pauses it, so sound never plays from off-screen
    new IntersectionObserver(([e]) => { if (!e.isIntersecting && !v.paused) v.pause(); }, { threshold: .25 }).observe(v);
  }

  /* ---------- lightbox: grows from the photo that opened it ---------- */
  const lb = $('.lb'), lbImg = $('img', lb), lbCap = $('p', lb); let opener = null;
  function openLb(src, caption, from) {
    const r = from.getBoundingClientRect(); opener = from;
    lb.style.setProperty('--ox', (r.left + r.width / 2) / innerWidth * 100 + '%'); lb.style.setProperty('--oy', (r.top + r.height / 2) / innerHeight * 100 + '%');
    lbImg.src = src; lbImg.alt = caption || ''; lbCap.textContent = caption || '';
    lb.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => lb.classList.add('open'))); $('.x', lb).focus({ preventScroll: true });
  }
  const close = () => { lb.classList.remove('open'); setTimeout(() => { lb.hidden = true; }, 320); opener && opener.focus({ preventScroll: true }); };
  $$('.zoom[data-src]').forEach(b => b.addEventListener('click', () => openLb(b.dataset.src, b.dataset.caption, b)));
  lb.addEventListener('click', e => { if (e.target === lb || e.target.closest('.x')) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !lb.hidden) close(); });

  /* ---------- the wheel: it turns by itself, a photo at a time ----------
     It rests on each photo for a few seconds (the ring on the next button fills meanwhile), then glides to the next.
     It waits while the pointer is over it, while it is off-screen, while a photo is open, and when paused. Swiping
     or the arrows turn it by hand; after that it waits a little longer before carrying on. */
  const wcapN = wheel && $('.wcap .wn', wheel), wcapT = wheel && $('.wcap .wt', wheel);
  const wplay = wheel && $('.wplay', wheel), wnext = wheel && $('.wnext', wheel), wEl = wheel && $('.wheel', wheel);
  const DWELL = 3200, AFTER_HAND = 6500;
  const W = { idx: 0, from: 0, to: 0, t0: 0, dur: 1, raf: 0, timer: 0, seen: false, hover: false, paused: false, drag: null, moved: false, wait: 0 };
  function turn() {
    if (!ring) return;
    ring.style.setProperty('--a', curA.toFixed(3) + 'deg');
    frames.forEach((f, k) => { const d = ((k * STEP + curA) % 360 + 540) % 360 - 180; f.style.setProperty('--dim', (Math.min(1, Math.abs(d) / 95) * .62).toFixed(3)); });
    const k = ((Math.round(-curA / STEP) % N) + N) % N;
    if (k !== front) {
      front = k; frames.forEach((f, i) => { f.classList.toggle('front', i === k); f.tabIndex = i === k ? 0 : -1; });
      wcapN.textContent = String(k + 1).padStart(2, '0') + ' / ' + String(N).padStart(2, '0'); wcapT.textContent = frames[k].dataset.caption;
    }
  }
  const easeIO = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const playing = () => !reduced && !W.paused && W.seen && !W.hover && !W.drag && !document.hidden && lb.hidden;
  function timer(ms) {
    if (!wnext) return;
    wnext.classList.remove('ticking');
    if (ms) { wnext.style.setProperty('--wait', ms + 'ms'); void wnext.offsetWidth; wnext.classList.add('ticking'); }
  }
  function plan() {
    clearTimeout(W.timer); timer(0);
    if (W.raf || !playing()) return;
    const wait = W.wait || DWELL; W.wait = 0;
    timer(wait);
    W.timer = setTimeout(() => { if (playing()) goTo(W.idx + 1); }, wait);
  }
  function spin(t) {
    W.raf = 0;
    const p = Math.min(1, (t - W.t0) / W.dur); curA = W.from + (W.to - W.from) * easeIO(p); turn();
    if (p < 1) W.raf = requestAnimationFrame(spin); else plan();
  }
  function goTo(idx) {
    clearTimeout(W.timer); timer(0);
    W.idx = idx; W.from = curA; W.to = -idx * STEP; W.t0 = performance.now();
    W.dur = reduced ? 1 : Math.min(1800, 900 + Math.abs(W.to - W.from) / STEP * 220);
    if (!W.raf) W.raf = requestAnimationFrame(spin);
  }
  const byHand = idx => { W.wait = AFTER_HAND; goTo(idx); };
  const toFrame = k => { let d = ((k - front) % N + N) % N; if (d > N / 2) d -= N; byHand(W.idx + d); };    // the short way round
  if (ring) {
    turn();
    frames.forEach((f, k) => {
      f.addEventListener('click', () => { if (W.moved) return; k === front ? openLb(f.dataset.src, f.dataset.caption, f) : toFrame(k); });
      f.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLb(f.dataset.src, f.dataset.caption, f); } });
    });
    $('.wprev', wheel).addEventListener('click', () => byHand(W.idx - 1));
    wnext.addEventListener('click', () => byHand(W.idx + 1));
    wheel.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); byHand(W.idx + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); byHand(W.idx - 1); } });
    // pause and play: while it runs, the caption is not read aloud at every turn
    const setPaused = p => {
      W.paused = p; wheel.classList.toggle('is-paused', p);
      wplay.setAttribute('aria-pressed', String(p)); wplay.setAttribute('aria-label', ui(p ? 'play' : 'pause'));
      wcapT.setAttribute('aria-live', p ? 'polite' : 'off'); plan();
    };
    wplay.addEventListener('click', () => setPaused(!W.paused));
    document.addEventListener('bb:lang', () => { front = -1; turn(); wplay.setAttribute('aria-label', ui(W.paused ? 'play' : 'pause')); });
    if (reduced) { wheel.classList.add('is-paused'); wplay.hidden = true; wcapT.setAttribute('aria-live', 'polite'); }
    // the pointer resting on the wheel holds it still
    wEl.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { W.hover = true; plan(); } });
    wEl.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { W.hover = false; W.wait = 1400; plan(); } });
    // swipe or drag sideways to turn it; up and down still scrolls the page
    const perPx = () => STEP / Math.max(80, ring.offsetWidth * 1.05);
    wEl.addEventListener('pointerdown', e => {
      if (e.button) return;
      W.moved = false;
      W.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, a: curA, lx: e.clientX, lt: e.timeStamp, v: 0, on: false };
    });
    wEl.addEventListener('pointermove', e => {
      const D = W.drag; if (!D || e.pointerId !== D.id) return;
      const dx = e.clientX - D.x, dy = e.clientY - D.y;
      if (!D.on) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx)) { W.drag = null; plan(); return; }                                   // a scroll, not a swipe
        D.on = W.moved = true; wEl.classList.add('drag'); try { wEl.setPointerCapture(D.id); } catch (_) {}
        cancelAnimationFrame(W.raf); W.raf = 0; clearTimeout(W.timer); timer(0);
      }
      curA = D.a + dx * perPx(); turn();
      const dt = e.timeStamp - D.lt; if (dt > 0) { D.v = .75 * ((e.clientX - D.lx) / dt) + .25 * D.v; D.lx = e.clientX; D.lt = e.timeStamp; }
    });
    const release = e => {
      const D = W.drag; if (!D || e.pointerId !== D.id) return;
      W.drag = null; wEl.classList.remove('drag');
      if (!D.on) { plan(); return; }
      const fling = curA + Math.max(-2.5, Math.min(2.5, D.v)) * 240 * perPx();                                // a quick flick carries on a frame or two
      byHand(Math.round(-fling / STEP));
    };
    wEl.addEventListener('pointerup', release); wEl.addEventListener('pointercancel', release);
    // only turns while it can be seen
    new IntersectionObserver(([e]) => { W.seen = e.isIntersecting; if (W.seen) W.wait = W.wait || 1600; plan(); }, { threshold: .5 }).observe(wEl);
    document.addEventListener('visibilitychange', () => plan());
    new MutationObserver(() => plan()).observe(lb, { attributes: true, attributeFilter: ['hidden'] });
  }

  /* ---------- enquiry: WhatsApp, with a class suggestion from the date of birth ---------- */
  const f = $('#enquiry');
  if (f) {
    const classes = ['Nursery', 'LKG', 'UKG', 'Class I', 'Class II', 'Class III', 'Class IV', 'Class V', 'Class VI', 'Class VII', 'Class VIII', 'Class IX', 'Class X'];
    const now = new Date(), ref = new Date(now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear(), 5, 1), yr = `${ref.getFullYear()}–${String(ref.getFullYear() + 1).slice(2)}`;
    const hint = $('.hint', f), ready = $('.ready', f), send = $('.send', f), copy = $('.copy', f); let age = null;
    const clsName = () => { const o = f.elements.cls.selectedOptions[0]; return o ? o.textContent.trim() : f.elements.cls.value; };   // as the parent sees it
    const ageNote = () => age === null ? '' : ui('age', { year: ref.getFullYear(), age });
    const sayAge = () => {
      if (age === null) { hint.hidden = true; return; }
      const vars = { age, year: ref.getFullYear(), yr, cls: clsName() };
      hint.textContent = ui(age < 3 ? 'young' : age > 15 ? 'old' : 'suggest', vars); hint.hidden = false;
    };
    f.elements.dob.addEventListener('change', () => {
      age = null; const val = f.elements.dob.value;
      if (val) {
        const b = new Date(val); let a = ref.getFullYear() - b.getFullYear(); if (ref < new Date(ref.getFullYear(), b.getMonth(), b.getDate())) a--;
        if (!isNaN(a) && a >= 0) { age = a; if (a >= 3 && a <= 15) { f.elements.cls.value = classes[a - 3]; f.elements.cls.classList.remove('bad'); } }
      }
      sayAge();
    });
    const compose = () => {
      const t = ui('hello') + `\n${ui('parent')}: ${f.elements.name.value.trim()}\n${ui('cls')}: ${clsName()}` + (ageNote() ? `\n${ageNote()}` : '') + (f.elements.msg.value.trim() ? `\n${ui('message')}: ${f.elements.msg.value.trim()}` : '');
      $('.msg', ready).textContent = t; $('.wa', ready).href = 'https://wa.me/917799779913?text=' + encodeURIComponent(t);
    };
    f.addEventListener('submit', e => {
      e.preventDefault(); let ok = true;
      ['name', 'cls'].forEach(n => { const el = f.elements[n], bad = !el.value.trim(); el.classList.toggle('bad', bad); el.setAttribute('aria-invalid', bad); if (bad) ok = false; });
      if (!ok) { $('.bad', f).focus(); return; }
      compose();
      ready.hidden = false; send.hidden = true; $('.rt', ready).focus({ preventScroll: true }); ready.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    });
    const back = () => { ready.hidden = true; send.hidden = false; copy.textContent = ui('copy'); };
    $('.edit', ready).addEventListener('click', () => { back(); f.elements.name.focus(); });
    copy.addEventListener('click', async () => {
      const t = $('.msg', ready).textContent;
      try { await navigator.clipboard.writeText(t); copy.textContent = ui('copied'); }
      catch (err) { const r = document.createRange(); r.selectNodeContents($('.msg', ready)); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); copy.textContent = ui('selected'); }
    });
    $$('input,select,textarea', f).forEach(el => el.addEventListener('input', () => { el.classList.remove('bad'); el.removeAttribute('aria-invalid'); if (!ready.hidden) back(); }));
    document.addEventListener('bb:lang', () => { copy.textContent = ui('copy'); sayAge(); if (!ready.hidden) compose(); });
  }

  /* ---------- notice board: buttons and arrow keys step one photo ---------- */
  if (track) {
    const step = d => {
      if (M.life) {                                                                                       // pinned: move the page to the next photo's stop
        const L = M.life, run = L.h - M.vh, p = clamp01((scrollY - L.top) / Math.max(1, run));
        let i = 0; L.stops.forEach((v, j) => { if (Math.abs(v - p) < Math.abs(L.stops[i] - p)) i = j; });
        const j = Math.max(0, Math.min(L.stops.length - 1, i + d));
        scrollTo({ top: L.top + L.stops[j] * run, behavior: 'smooth' });
      } else { const ph = $('.ph', track), w = ph ? ph.getBoundingClientRect().width + 34 : 300; track.scrollBy({ left: d * w, behavior: 'auto' }); }
    };
    $('.tnav .tprev').addEventListener('click', () => step(-1)); $('.tnav .tnext').addEventListener('click', () => step(1));
    track.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } });
  }

  /* ---------- switching language ----------
     The menu in the capsule, the film's buttons and the footer's row all switch the whole page. The page keeps its
     place: whatever section was at the top of the screen is still there after the words change length. */
  const lbtn = $('.lbtn'), lmenu = $('#lmenu');
  function setLang(l, first) {
    if (!LANGS.includes(l) || (l === lang && !first)) return;
    const at = M.secs.find(s => s.top <= scrollY + 2 && s.top + s.h > scrollY), off = at ? scrollY - at.top : 0, rel = at && at.h ? off / at.h : 0;
    lang = l; applyText(l);
    root.lang = l;
    $$('.wcap .wt, .hint, .ready .msg, .lb p').forEach(e => { if (l === 'ur') e.dir = 'rtl'; else e.removeAttribute('dir'); });   // sentences the script writes
    if (say) { splitWords($('[data-words]', say) || say); readSay(); }
    $$('[data-l]').forEach(b => b.setAttribute(b.getAttribute('role') === 'menuitemradio' ? 'aria-checked' : 'aria-pressed', String(b.dataset.l === l)));
    if (lbtn) { $('.lcode', lbtn).textContent = CODE[l]; lbtn.setAttribute('aria-label', `${ui('language')}: ${NAME[l]}`); }
    document.dispatchEvent(new CustomEvent('bb:lang', { detail: l }));
    try { localStorage.setItem('bb-lang', l); } catch (_) {}
    if (!first && at) { measure(); const s = M.secs.find(x => x.el === at.el); if (s) scrollTo({ top: s.top + Math.min(rel * s.h, s.h - 1), behavior: 'instant' }); }
    else remeasure();
  }
  $$('.langs button[data-l]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.l)));
  if (lbtn && lmenu) {
    const items = $$('button', lmenu);
    const openMenu = open => { lmenu.hidden = !open; lbtn.setAttribute('aria-expanded', String(open)); if (open) (items.find(b => b.dataset.l === lang) || items[0]).focus(); };
    lbtn.addEventListener('click', () => openMenu(lmenu.hidden));
    items.forEach((b, i) => {
      b.addEventListener('click', () => { openMenu(false); setLang(b.dataset.l); lbtn.focus({ preventScroll: true }); });
      b.addEventListener('keydown', e => {
        const k = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (k) { e.preventDefault(); items[(i + k + items.length) % items.length].focus(); }
        if (e.key === 'Tab') openMenu(false);
      });
    });
    document.addEventListener('click', e => { if (!lmenu.hidden && !e.target.closest('.lpick')) openMenu(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !lmenu.hidden) { openMenu(false); lbtn.focus(); } });
  }
  let saved = 'en'; try { saved = localStorage.getItem('bb-lang') || 'en'; } catch (_) {}
  if (saved !== 'en' && I18N[saved]) setLang(saved, true);
})();
