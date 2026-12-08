/* Brainbench High School: behaviour.
   Layout is measured once (and again on resize); the scroll loop then reads only scrollY, so nothing forces layout while
   you scroll. Moving parts (the notice board, the wheel, the hero frames) ease toward where the scroll says they should be,
   which is what makes them glide. Snap points for the magnetic pages are laid down from the same measurements.
   Reduced motion is read from <html class="reduced">. */
(() => {
  const root = document.documentElement, $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const reduced = root.classList.contains('reduced'), touch = root.classList.contains('touch');
  const clamp01 = x => Math.max(0, Math.min(1, x));

  /* ---------- words for the "say" scene ---------- */
  $$('[data-words]').forEach(p => {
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
  });

  /* ---------- the parts the scroll loop drives ---------- */
  const nav = $('#nav'), mbar = $('.mbar'), pencil = $('.pencil'), adm = $('#admissions');
  const scenes = $$('main > section[data-tone], footer[data-tone]');
  const links = $$('.nav-links a, .dots a');
  const hero = $('.hero'), cards = $$('.hero .card');
  const say = $('.say'), sayWords = say ? $$('.w', say) : [], mark = say && $('mark-hl', say);
  const lastHl = sayWords.reduce((m, w, i) => w.classList.contains('hl') ? i : m, -1);
  if (mark && reduced) mark.classList.add('lit');
  const life = $('.life'), track = life && $('.track', life), photos = track ? $$('.ph', track) : [];
  const wheel = $('.moments'), ring = wheel && $('.ring', wheel), frames = ring ? $$('figure', ring) : [];
  const N = frames.length, STEP = N ? 360 / N : 0;

  /* ---------- measurements: on load and resize, never while scrolling ---------- */
  const M = { vh: innerHeight, max: 1, secs: [], say: null, life: null, wheel: null, adm: null };
  function measure() {
    const y0 = scrollY, top = el => el.getBoundingClientRect().top + y0, vh = innerHeight;
    M.vh = vh; M.max = Math.max(1, root.scrollHeight - vh);
    M.secs = scenes.map(el => ({ el, tone: el.dataset.tone, id: el.id, top: top(el), h: el.offsetHeight }));
    M.say = say ? { top: top(say), h: say.offsetHeight } : null;
    M.adm = adm ? { top: top(adm), h: adm.offsetHeight } : null;
    M.wheel = wheel && !reduced ? { top: top(wheel), h: wheel.offsetHeight } : null;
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
      if (el === wheel && M.wheel) { for (let k = 0; k < N; k++) add(s.top + run * k / (N - 1), k ? 1 : 2); return; } // one stop per frame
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
      // moments: the wheel turns one frame per stop
      if (M.wheel) {
        const W = M.wheel, target = -clamp01((y - W.top) / Math.max(1, W.h - vh)) * (N - 1) * STEP;
        if (near(W, y, vh)) { curA += (target - curA) * ease; if (Math.abs(target - curA) > .02) moving = true; else curA = target; } else curA = target;
        turn();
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

  /* ---------- the wheel ---------- */
  const wcapN = wheel && $('.wcap b', wheel), wcapT = wheel && $('.wcap span', wheel);
  function turn() {
    if (!ring) return;
    ring.style.setProperty('--a', curA.toFixed(3) + 'deg');
    frames.forEach((f, k) => { let d = ((k * STEP + curA) % 360 + 540) % 360 - 180; f.style.setProperty('--dim', (Math.min(1, Math.abs(d) / 95) * .62).toFixed(3)); });
    const k = ((Math.round(-curA / STEP) % N) + N) % N;
    if (k !== front) {
      front = k; frames.forEach((f, i) => { f.classList.toggle('front', i === k); f.tabIndex = i === k ? 0 : -1; });
      wcapN.textContent = String(k + 1).padStart(2, '0') + ' / ' + String(N).padStart(2, '0'); wcapT.textContent = frames[k].dataset.caption;
    }
  }
  const goFrame = k => {
    k = Math.max(0, Math.min(N - 1, k));
    if (M.wheel) scrollTo({ top: M.wheel.top + (M.wheel.h - M.vh) * k / (N - 1), behavior: reduced ? 'auto' : 'smooth' });
    else { curA = -k * STEP; turn(); }                                                                 // reduced motion: no pinned scroll, just turn
  };
  if (ring) {
    turn();
    frames.forEach((f, k) => {
      f.addEventListener('click', () => k === front ? openLb(f.dataset.src, f.dataset.caption, f) : goFrame(k));
      f.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLb(f.dataset.src, f.dataset.caption, f); } });
    });
    $('.wprev', wheel).addEventListener('click', () => goFrame(front - 1));
    $('.wnext', wheel).addEventListener('click', () => goFrame(front + 1));
    wheel.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); goFrame(front + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); goFrame(front - 1); } });
  }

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
    const setSound = on => { v.muted = !on; snd.setAttribute('aria-pressed', on); lbl.textContent = on ? 'Sound on' : 'Sound off'; $('.on', snd).style.display = on ? '' : 'none'; $('.off', snd).style.display = on ? 'none' : ''; };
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
    const names = { en: ['Campus', 'Chairman', 'Classrooms', 'Celebrations', 'Achievers', 'Admissions'], hi: ['कैंपस', 'चेयरमैन', 'कक्षाएँ', 'समारोह', 'होनहार', 'प्रवेश'], te: ['క్యాంపస్', 'చైర్మన్', 'తరగతులు', 'వేడుకలు', 'విజేతలు', 'ప్రవేశాలు'], ur: ['کیمپس', 'چیئرمین', 'کلاس روم', 'تقریبات', 'کامیاب طلبہ', 'داخلے'] };
    const src = $('source', v), get = $('.get', film);
    $$('.langs button', film).forEach(b => b.addEventListener('click', () => {
      const l = b.dataset.l, sfx = l === 'en' ? '' : '-' + l, file = `media/brainbench-film${sfx}.mp4`;
      $$('.langs button', film).forEach(o => o.setAttribute('aria-pressed', o === b));
      chaps.forEach((c, i) => { c.firstChild.textContent = names[l][i]; c.lang = l; });
      if (get) get.href = 'https://brainbenchschool.com/' + file;
      if (src.getAttribute('src') === file) return;
      const t = v.currentTime, playing = !v.paused;
      src.src = file; v.poster = `media/film-poster${sfx}.webp`; v.load();
      v.addEventListener('loadedmetadata', () => { if (t) v.currentTime = Math.min(t, v.duration - .1); if (playing) v.play().catch(() => {}); }, { once: true });
    }));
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

  /* ---------- enquiry: WhatsApp, with a class suggestion from the date of birth ---------- */
  const f = $('#enquiry');
  if (f) {
    const classes = ['Nursery', 'LKG', 'UKG', 'Class I', 'Class II', 'Class III', 'Class IV', 'Class V', 'Class VI', 'Class VII', 'Class VIII', 'Class IX', 'Class X'];
    const now = new Date(), ref = new Date(now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear(), 5, 1), yr = `${ref.getFullYear()}–${String(ref.getFullYear() + 1).slice(2)}`;
    const hint = $('.hint', f), ready = $('.ready', f), send = $('.send', f), copy = $('.copy', f); let ageNote = '';
    f.elements.dob.addEventListener('change', () => {
      ageNote = ''; hint.hidden = true; const val = f.elements.dob.value; if (!val) return;
      const b = new Date(val); let age = ref.getFullYear() - b.getFullYear(); if (ref < new Date(ref.getFullYear(), b.getMonth(), b.getDate())) age--;
      if (isNaN(age) || age < 0) return;
      let msg;
      if (age < 3) msg = `Your child will be ${age} on 1 June ${ref.getFullYear()}. Nursery usually starts at 3, so do call us to plan ahead.`;
      else if (age > 15) msg = `Your child will be ${age} on 1 June ${ref.getFullYear()}. Please call the office to discuss the right class.`;
      else { const c = classes[age - 3]; f.elements.cls.value = c; f.elements.cls.classList.remove('bad'); msg = `Suggested class for ${yr}: ${c} (age ${age} on 1 June). The office will confirm.`; }
      ageNote = `Child's age on 1 June ${ref.getFullYear()}: ${age}`; hint.textContent = msg; hint.hidden = false;
    });
    f.addEventListener('submit', e => {
      e.preventDefault(); let ok = true;
      ['name', 'cls'].forEach(n => { const el = f.elements[n], bad = !el.value.trim(); el.classList.toggle('bad', bad); el.setAttribute('aria-invalid', bad); if (bad) ok = false; });
      if (!ok) { $('.bad', f).focus(); return; }
      const t = `Hello Brainbench High School, I would like to enquire about admission.\nParent: ${f.elements.name.value.trim()}\nClass: ${f.elements.cls.value}` + (ageNote ? `\n${ageNote}` : '') + (f.elements.msg.value.trim() ? `\nMessage: ${f.elements.msg.value.trim()}` : '');
      $('.msg', ready).textContent = t; $('.wa', ready).href = 'https://wa.me/917799779913?text=' + encodeURIComponent(t);
      ready.hidden = false; send.hidden = true; $('.rt', ready).focus({ preventScroll: true }); ready.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    });
    const back = () => { ready.hidden = true; send.hidden = false; copy.textContent = 'Copy message'; };
    $('.edit', ready).addEventListener('click', () => { back(); f.elements.name.focus(); });
    copy.addEventListener('click', async () => {
      const t = $('.msg', ready).textContent;
      try { await navigator.clipboard.writeText(t); copy.textContent = 'Copied'; }
      catch (err) { const r = document.createRange(); r.selectNodeContents($('.msg', ready)); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); copy.textContent = 'Selected: copy it now'; }
    });
    $$('input,select,textarea', f).forEach(el => el.addEventListener('input', () => { el.classList.remove('bad'); el.removeAttribute('aria-invalid'); if (!ready.hidden) back(); }));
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
})();
