/* Brainbench High School: behaviour.
   One rAF loop reads scroll position and writes everything that depends on it (tone, pinned scenes, nav);
   IntersectionObservers only start things once. Reduced motion is read from <html class="reduced">. */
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

  /* ---------- the scroll loop ---------- */
  const tones = $$('[data-tone]').filter(n => n !== root), nav = $('#nav'), mbar = $('.mbar');
  const say = $('.say'), sayWords = say ? $$('.w', say) : [];
  const life = $('.life'), track = life && $('.track', life);
  const links = $$('.nav-links a'), ids = links.map(a => a.getAttribute('href').slice(1));
  const hero = $('.hero'), cards = $$('.hero .card');
  let lastY = scrollY, ticking = false, tone = root.dataset.tone;
  function frame() {
    ticking = false;
    const vh = innerHeight, mid = vh * .5, y = scrollY;
    // tone: the section across the middle of the screen colours the whole page
    const band = tones.find(t => { const r = t.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
    if (band && band.dataset.tone !== tone) { tone = band.dataset.tone; root.dataset.tone = tone; }
    // nav: links tuck away while reading down, come back on the way up
    if (y > 240 && y > lastY + 4) nav.classList.add('is-min'); else if (y < lastY - 4 || y < 240) nav.classList.remove('is-min');
    lastY = y;
    let on = ''; ids.forEach(id => { const el = document.getElementById(id); if (!el) return; const r = el.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) on = id; });
    links.forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + on));
    if (mbar) mbar.classList.toggle('show', y > vh * .8 && !isIn('#admissions', vh));
    if (reduced) return;
    // hero: photographs drift apart as the page leaves
    if (hero && y < vh * 1.2) cards.forEach((c, i) => { const s = i % 2 ? 1 : -1; c.style.setProperty('--px', (s * y * .18).toFixed(1) + 'px'); c.style.setProperty('--py', (-y * (.12 + i * .05)).toFixed(1) + 'px'); });
    // say: light the sentence word by word
    if (say) { const r = say.getBoundingClientRect(), p = clamp01((-r.top + vh * .15) / (r.height - vh * 1.1)); const n = Math.round(p * sayWords.length); sayWords.forEach((w, i) => w.classList.toggle('on', i < n)); }
    // life: the row of photographs slides sideways while the page scrolls down
    if (life && track && !touch) { const r = life.getBoundingClientRect(), p = clamp01(-r.top / (r.height - vh)); const max = track.scrollWidth - innerWidth + parseFloat(getComputedStyle(track).paddingLeft); track.style.setProperty('--tx', (-p * Math.max(0, max)).toFixed(1) + 'px'); }
  }
  const isIn = (q, vh) => { const el = $(q); if (!el) return false; const r = el.getBoundingClientRect(); return r.top < vh && r.bottom > 0; };
  const kick = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', kick, { passive: true }); addEventListener('resize', kick); frame();

  /* ---------- hero: cards follow the pointer, a little ---------- */
  if (hero && !reduced && !touch) {
    let tx = 0, ty = 0, mx = 0, my = 0, raf = 0;
    const step = () => { mx += (tx - mx) * .08; my += (ty - my) * .08; hero.style.setProperty('--mx', mx.toFixed(3)); hero.style.setProperty('--my', my.toFixed(3)); raf = Math.abs(tx - mx) + Math.abs(ty - my) > .001 ? requestAnimationFrame(step) : 0; };
    hero.addEventListener('pointermove', e => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; if (!raf) raf = requestAnimationFrame(step); });
    cards.forEach(c => c.style.transition = 'transform .12s linear');
  }
  // glass rim turns toward the pointer
  if (!touch) addEventListener('pointermove', e => { const b = $('.nav .bar').getBoundingClientRect(); const a = Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2)) * 180 / Math.PI + 90; root.style.setProperty('--spec', a.toFixed(0) + 'deg'); }, { passive: true });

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
    play.addEventListener('click', () => { setSound(true); v.currentTime = 0; v.play(); film.classList.add('playing'); });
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
    // leaving the film pauses it, so sound never plays from off-screen
    new IntersectionObserver(([e]) => { if (!e.isIntersecting && !v.paused) v.pause(); }, { threshold: .25 }).observe(v);
  }

  /* ---------- lightbox ---------- */
  const lb = $('.lb'), lbImg = $('img', lb), lbCap = $('p', lb); let opener = null;
  const close = () => { lb.classList.remove('open'); setTimeout(() => { lb.hidden = true; }, 320); opener && opener.focus(); };
  $$('.zoom[data-src]').forEach(b => b.addEventListener('click', () => {
    const r = b.getBoundingClientRect(); opener = b;
    lb.style.setProperty('--ox', (r.left + r.width / 2) / innerWidth * 100 + '%'); lb.style.setProperty('--oy', (r.top + r.height / 2) / innerHeight * 100 + '%');
    lbImg.src = b.dataset.src; lbImg.alt = b.dataset.caption || ''; lbCap.textContent = b.dataset.caption || '';
    lb.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => lb.classList.add('open'))); $('.x', lb).focus();
  }));
  lb.addEventListener('click', e => { if (e.target === lb || e.target.closest('.x')) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !lb.hidden) close(); });

  /* ---------- enquiry: WhatsApp, with a class suggestion from the date of birth ---------- */
  const f = $('#enquiry');
  if (f) {
    const classes = ['Nursery', 'LKG', 'UKG', 'Class I', 'Class II', 'Class III', 'Class IV', 'Class V', 'Class VI', 'Class VII', 'Class VIII', 'Class IX', 'Class X'];
    const now = new Date(), ref = new Date(now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear(), 5, 1), yr = `${ref.getFullYear()}–${String(ref.getFullYear() + 1).slice(2)}`;
    const hint = $('.hint', f); let ageNote = '';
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
      window.open('https://wa.me/917799779913?text=' + encodeURIComponent(t), '_blank', 'noopener');
    });
    $$('input,select', f).forEach(el => el.addEventListener('input', () => { el.classList.remove('bad'); el.removeAttribute('aria-invalid'); }));
  }

  /* ---------- map: loaded only when it is about to be seen ---------- */
  const map = $('[data-map]');
  if (map) new IntersectionObserver(([e], o) => { if (!e.isIntersecting) return; o.disconnect(); const i = document.createElement('iframe'); i.src = map.dataset.map; i.title = 'Map showing Brainbench High School'; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer-when-downgrade'; map.innerHTML = ''; map.append(i); }, { rootMargin: '400px' }).observe(map);
})();
