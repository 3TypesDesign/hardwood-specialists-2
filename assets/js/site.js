/* Hardwood Specialists — site behaviour (vanilla JS, no dependencies) */
(function () {
  'use strict';

  /* ---------- Analytics events (no-op until GA4 gtag is added to <head>) ---------- */
  function trackEvent(name, params) {
    if (typeof window.gtag === 'function') { window.gtag('event', name, params || {}); }
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) { return; }
    var href = a.getAttribute('href');
    if (href.indexOf('tel:') === 0) { trackEvent('phone_click', { link_url: href }); }
    else if (href.indexOf('mailto:') === 0) { trackEvent('email_click', { link_url: href }); }
    else if (href.indexOf('maps.app.goo.gl') !== -1 || href.indexOf('google.com/maps') !== -1) { trackEvent('get_directions', { link_url: href }); }
  });

  var header = document.getElementById('site-header');
  var heroWrap = document.getElementById('hero-wrap');
  var hero = document.getElementById('top');

  /* ---------- Mobile menu ---------- */
  var menuBtn = document.getElementById('menu-toggle');
  var mobileNav = document.getElementById('mobile-nav');
  function setMenu(open) {
    if (!menuBtn || !mobileNav) { return; }
    mobileNav.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    updateHeader();
  }
  if (menuBtn) {
    menuBtn.addEventListener('click', function () { setMenu(mobileNav.hidden); });
  }
  document.querySelectorAll('[data-close-menu]').forEach(function (el) {
    el.addEventListener('click', function () { setMenu(false); });
  });

  /* ---------- Header: transparent over hero, solid after ---------- */
  function updateHeader() {
    if (!header || !hero) { return; }
    var headH = header.offsetHeight;
    var solid = hero.getBoundingClientRect().bottom <= headH + 2 || (mobileNav && !mobileNav.hidden);
    header.classList.toggle('hs-head-solid', !!solid);
    header.classList.toggle('hs-head', !solid);
  }

  /* ---------- Hero layout: pull hero under header ---------- */
  function layoutHero() {
    if (!hero) { return; }
    if (heroWrap && header) { heroWrap.style.marginTop = (-header.offsetHeight) + 'px'; hero.style.setProperty('--hs-head-h', header.offsetHeight + 'px'); }
    updateHeader();
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) { return; }
    ticking = true;
    window.requestAnimationFrame(function () { ticking = false; updateHeader(); });
  }, { passive: true });
  window.addEventListener('resize', layoutHero);
  layoutHero();
  window.addEventListener('load', layoutHero);

  /* ---------- Hero spatial scene: WebGL depth parallax (pointer on desktop, slow drift on touch) ---------- */
  (function () {
    var canvas = document.getElementById('hero-3d');
    var photo = hero && hero.querySelector('.hs-hero-img');
    if (!canvas || !photo) { return; }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }
    var gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false });
    if (!gl) { return; }

    var vs = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
    // Layered ray-marched depth parallax (a "3D photo"), three layers sorted by distance:
    //  1. the original photo (depth in R)
    //  2. mid plate: near furniture removed + AI-inpainted (depth in G)
    //  3. back plate: pillars removed too (depth in B)
    // Each layer is ray-marched; wherever a layer gets pulled apart at an object edge (stretch > ~2x), the next layer
    // behind it shows through instead of smeared pixels. At rest the page shows exactly the original photo.
    var fs = 'precision highp float;uniform sampler2D uImg,uMid,uBg,uDep;uniform vec2 uM;uniform vec4 uC;uniform float uS,uZ;varying vec2 v;' +
      'const float F=.42;const vec2 TX=vec2(1./1200.,1./800.);' +
      'float dd(vec2 p,vec3 c){return dot(texture2D(uDep,p).rgb,c);}' +
      'vec2 march(vec2 uv,vec2 k,vec3 c){float st=1./56.;float z=1.;' +
      'for(int i=0;i<57;i++){if(dd(uv+k*(z-F),c)>=z){break;}z-=st;}' +
      'float lo=max(z,0.),hi=min(z+st,1.);for(int j=0;j<7;j++){float m=(lo+hi)*.5;if(dd(uv+k*(m-F),c)>=m){lo=m;}else{hi=m;}}' +
      'return uv+k*(lo-F);}' +
      // p = s - k*d(s): dp/ds = 1 - k.grad(d); where that exceeds ~2 the layer is being torn open at an edge
      'float tear(vec2 s,vec2 k,vec3 c){vec2 g=vec2(dd(s+vec2(TX.x,0.),c)-dd(s-vec2(TX.x,0.),c),dd(s+vec2(0.,TX.y),c)-dd(s-vec2(0.,TX.y),c))/(2.*TX);' +
      'return smoothstep(.6,1.4,-dot(k,g));}' +
      'void main(){vec2 q=.5+(v-.5)/uZ;vec2 uv=uC.zw+q*uC.xy;vec2 k=uM*vec2(1.,1.5)*uS;' +
      'vec3 R=vec3(1.,0.,0.),G=vec3(0.,1.,0.),B=vec3(0.,0.,1.);' +
      'vec2 s1=march(uv,k,R);vec4 c1=texture2D(uImg,clamp(s1,0.,1.));float w1=tear(s1,k,R);' +
      'if(w1<=0.){gl_FragColor=c1;return;}' +
      'vec2 s2=march(uv,k,G);vec4 c2=texture2D(uMid,clamp(s2,0.,1.));float w2=tear(s2,k,G);' +
      'if(w2>0.){vec2 s3=march(uv,k,B);c2=mix(c2,texture2D(uBg,clamp(s3,0.,1.)),w2);}' +
      'gl_FragColor=mix(c1,c2,w1);}';
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    var prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { return; }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var uM = gl.getUniformLocation(prog, 'uM'), uC = gl.getUniformLocation(prog, 'uC'), uS = gl.getUniformLocation(prog, 'uS'), uZ = gl.getUniformLocation(prog, 'uZ');
    gl.uniform1i(gl.getUniformLocation(prog, 'uImg'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'uDep'), 1);
    gl.uniform1i(gl.getUniformLocation(prog, 'uMid'), 2);
    gl.uniform1i(gl.getUniformLocation(prog, 'uBg'), 3);

    function tex(unit, im) {
      var t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); // keep depth values exact
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    }
    function load(src) {
      return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = src; });
    }

    var imgW = 3, imgH = 2;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5); // 3-layer ray march is heavy; 1.5x is plenty for a photo
      var w = hero.offsetWidth, h = hero.offsetHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      var ca = w / h, ia = imgW / imgH, sx = 1, sy = 1, ox = 0, oy = 0;
      if (ca > ia) { sy = ia / ca; oy = (1 - sy) * 0.55; } else { sx = ca / ia; ox = (1 - sx) * 0.5; }
      gl.uniform4f(uC, sx, sy, ox, oy);
      var strength = w < 700 ? 0.06 : 0.05;
      gl.uniform1f(uS, strength);
      // zoom in just enough that the largest shift never reveals the photo's edge
      gl.uniform1f(uZ, 1 / (1 - 2 * 1.5 * 0.6 * strength));
    }

    var tx = 0, ty = 0, cx = 0, cy = 0, lastPointer = -1e9, visible = true, running = false;
    var coarse = window.matchMedia && window.matchMedia('(hover: none)').matches;
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') { return; }
      var r = hero.getBoundingClientRect();
      if (e.clientY > r.bottom) { return; }
      tx = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1));
      ty = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1));
      lastPointer = performance.now();
    }, { passive: true });

    function frame(now) {
      if (!visible || document.hidden) { running = false; return; }
      if (coarse || now - lastPointer > 3000) {
        var t = now / 1000;
        tx = Math.sin(t * 0.9);
        ty = Math.sin(t * 0.6 + 1.2) * 0.45;
      }
      cx += (tx - cx) * 0.14; cy += (ty - cy) * 0.14;
      gl.uniform2f(uM, cx, cy);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      window.requestAnimationFrame(frame);
    }
    function start() { if (!running && visible && !document.hidden) { running = true; window.requestAnimationFrame(frame); } }

    Promise.all([load(photo.currentSrc || photo.src), load(canvas.getAttribute('data-depth')), load(canvas.getAttribute('data-mid')), load(canvas.getAttribute('data-bg'))]).then(function (ims) {
      imgW = ims[0].naturalWidth; imgH = ims[0].naturalHeight;
      tex(0, ims[0]); tex(1, ims[1]); tex(2, ims[2]); tex(3, ims[3]);
      resize();
      window.addEventListener('resize', resize);
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (en) { visible = en[0].isIntersecting; start(); }).observe(hero);
      }
      document.addEventListener('visibilitychange', start);
      start();
      canvas.classList.add('is-on');
    }).catch(function () {});
  })();

  /* ---------- Endless inline sliders (Gallery #gal-*, Showroom #show-*) ----------
     The 19 real slides sit between a cloned set before and after them. Whenever scrolling settles on a clone,
     the track jumps (invisibly: same pixels) by one set width back to the matching real slide, so there is
     no first or last photo. The centred photo is full size; the rest scale/fade via --f (see site.css). */
  function initSlider(p) {
    var track = document.getElementById(p + '-track');
    if (!track) { return; }
    var real = Array.prototype.slice.call(track.querySelectorAll('.hs-slide'));
    var n = real.length;
    if (!n) { return; }
    function clone(s) {
      var c = s.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      c.removeAttribute('aria-label');
      var im = c.querySelector('img'); if (im) { im.setAttribute('alt', ''); im.setAttribute('loading', 'lazy'); }
      return c;
    }
    var before = document.createDocumentFragment(), after = document.createDocumentFragment();
    real.forEach(function (s) { before.appendChild(clone(s)); after.appendChild(clone(s)); });
    track.insertBefore(before, real[0]);
    track.appendChild(after);
    var all = Array.prototype.slice.call(track.querySelectorAll('.hs-slide')); // 3n: clones | real | clones
    var prev = document.getElementById(p + '-prev'), next = document.getElementById(p + '-next');
    var count = document.getElementById(p + '-count'), bar = document.getElementById(p + '-bar');
    if (prev) { prev.disabled = false; }
    var pad = function (k) { return (k < 10 ? '0' : '') + k; };
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function mid(el) { var r = el.getBoundingClientRect(); return r.left + r.width / 2; }
    function trackMid() { var r = track.getBoundingClientRect(); return r.left + r.width / 2; }
    function current() {
      var c = trackMid(), best = 0, d = Infinity;
      all.forEach(function (s, i) { var dd = Math.abs(mid(s) - c); if (dd < d) { d = dd; best = i; } });
      return best;
    }
    function center(i, smooth) {
      track.scrollTo({ left: track.scrollLeft + mid(all[i]) - trackMid(), behavior: smooth && !reduce ? 'smooth' : 'auto' });
    }
    function go(i) { center(Math.max(0, Math.min(all.length - 1, i)), true); }
    function setWidth() { return all[n].offsetLeft - all[0].offsetLeft; }
    // jump from a clone back to the same photo in the real set (pixel-identical, so nothing visibly moves)
    function normalize() {
      var i = current();
      if (i >= n && i < 2 * n) { return; }
      track.classList.add('is-jumping');
      track.scrollLeft += (i < n ? 1 : -1) * setWidth();
      void track.offsetWidth;
      track.classList.remove('is-jumping');
      update();
    }
    var raf = 0;
    function update() {
      raf = 0;
      var c = trackMid(), i = 0, d = Infinity;
      all.forEach(function (s, k) {
        var w = s.offsetWidth, dist = Math.abs(mid(s) - c);
        if (dist < d) { d = dist; i = k; }
        var f = Math.max(0, 1 - dist / (w * 0.85 + 8));
        f = f * f * (3 - 2 * f);
        s.firstElementChild.style.setProperty('--f', f.toFixed(3));
      });
      var r = i % n;
      if (count) { count.innerHTML = '<b>' + pad(r + 1) + '</b> / ' + pad(n); }
      if (bar) { bar.style.width = ((r + 1) / n * 100).toFixed(2) + '%'; }
    }
    // settle detection: no scroll events for 140ms and no finger / mouse still down
    var idle = 0, down = false, touching = false;
    function settleLater() { window.clearTimeout(idle); idle = window.setTimeout(function () { if (!down && !touching) { normalize(); } }, 140); }
    track.addEventListener('scroll', function () { if (!raf) { raf = window.requestAnimationFrame(update); } settleLater(); }, { passive: true });
    track.addEventListener('touchstart', function () { touching = true; }, { passive: true });
    track.addEventListener('touchend', function () { touching = false; settleLater(); }, { passive: true });
    track.addEventListener('touchcancel', function () { touching = false; settleLater(); }, { passive: true });
    window.addEventListener('resize', function () { var i = current(); center(i, false); update(); });
    if (prev) { prev.addEventListener('click', function () { go(current() - 1); }); }
    if (next) { next.addEventListener('click', function () { go(current() + 1); }); }
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(current() + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(current() - 1); }
      else if (e.key === 'Home') { e.preventDefault(); go(n); }
      else if (e.key === 'End') { e.preventDefault(); go(2 * n - 1); }
    });
    // mouse drag (touch already scrolls natively)
    var startX = 0, startLeft = 0, startIdx = 0, moved = false;
    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) { return; }
      down = true; moved = false; startX = e.clientX; startLeft = track.scrollLeft; startIdx = current();
    });
    window.addEventListener('pointermove', function (e) {
      if (!down) { return; }
      var dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 4) { moved = true; track.classList.add('is-dragging'); }
      if (moved) { track.scrollLeft = startLeft - dx; }
    });
    window.addEventListener('pointerup', function () {
      if (!down) { return; }
      down = false;
      if (moved) {
        var dx = track.scrollLeft - startLeft, i = current();
        if (dx > 60) { i = Math.max(i, startIdx + 1); } else if (dx < -60) { i = Math.min(i, startIdx - 1); } else { i = startIdx; }
        track.classList.remove('is-dragging');
        go(i);
      } else { settleLater(); }
    });
    track.addEventListener('click', function (e) { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
    // clicking a side photo brings it to the centre
    all.forEach(function (s, k) { s.addEventListener('click', function () { if (!moved) { go(k); } }); });
    track.style.paddingLeft = track.style.paddingRight = '0px';
    center(n, false); // start on the first real photo, with clones on both sides
    update();
  }
  initSlider('gal');
  initSlider('show');

  /* ---------- Lightbox (swipe left/right, swipe down to close) ---------- */
  var DATA = window.HS_PHOTOS || { gal: [], show: [] };
  var lb = document.getElementById('lightbox');
  var lbInner = document.getElementById('lb-inner');
  var track = document.getElementById('lb-track');
  var tpl = document.getElementById('lb-slide');
  var countEl = document.getElementById('lb-count');
  var prevBtn = document.getElementById('lb-prev');
  var nextBtn = document.getElementById('lb-next');
  var closeBtn = document.getElementById('lb-close');
  var items = [], index = 0, opener = null;

  function setIndex(i) {
    index = i;
    if (countEl) { countEl.textContent = (i + 1) + ' / ' + items.length; }
    if (prevBtn) { prevBtn.disabled = i <= 0; }
    if (nextBtn) { nextBtn.disabled = i >= items.length - 1; }
  }
  function goTo(i, smooth) {
    i = Math.max(0, Math.min(items.length - 1, i));
    track.scrollTo({ left: i * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    setIndex(i);
  }
  function openLb(set, i, btn) {
    if (!lb || !track || !tpl) { return; }
    items = DATA[set] || [];
    opener = btn || null;
    track.innerHTML = '';
    items.forEach(function (p) {
      var node = tpl.content.firstElementChild.cloneNode(true);
      var img = node.querySelector('img');
      img.src = p.src; img.alt = p.alt;
      var cap = node.querySelector('figcaption');
      if (cap) { cap.textContent = p.cap; }
      track.appendChild(node);
    });
    lb.setAttribute('aria-label', (set === 'show' ? 'Showroom photos' : 'Project photos'));
    lb.hidden = false;
    lb.style.background = 'rgba(5,6,7,0.97)';
    if (lbInner) { lbInner.style.transform = ''; }
    window.requestAnimationFrame(function () { goTo(i, false); try { lb.focus({ preventScroll: true }); } catch (e) { lb.focus(); } });
  }
  function closeLb() {
    if (!lb) { return; }
    lb.hidden = true;
    touch = null;
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    if (opener && opener.focus) { try { opener.focus({ preventScroll: true }); } catch (e) {} }
  }
  document.querySelectorAll('[data-lb-set]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      openLb(btn.getAttribute('data-lb-set'), parseInt(btn.getAttribute('data-lb-index'), 10) || 0, btn);
    });
  });
  if (closeBtn) { closeBtn.addEventListener('click', closeLb); }
  if (prevBtn) { prevBtn.addEventListener('click', function () { goTo(index - 1, true); }); }
  if (nextBtn) { nextBtn.addEventListener('click', function () { goTo(index + 1, true); }); }
  if (lb) {
    lb.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); goTo(index + 1, true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(index - 1, true); }
      else if (e.key === 'Escape') { e.preventDefault(); closeLb(); }
    });
  }
  if (track) {
    track.addEventListener('scroll', function () {
      if (!track.clientWidth) { return; }
      var i = Math.round(track.scrollLeft / track.clientWidth);
      if (i !== index && i >= 0 && i < items.length) { setIndex(i); }
    }, { passive: true });
    var touch = null;
    track.addEventListener('touchstart', function (e) {
      var p = e.touches[0]; if (!p) { return; }
      touch = { x: p.clientX, y: p.clientY, dy: 0, mode: '' };
      if (lbInner) { lbInner.style.transition = 'none'; }
    }, { passive: true });
    track.addEventListener('touchmove', function (e) {
      var p = e.touches[0]; if (!touch || !p) { return; }
      var dx = p.clientX - touch.x, dy = p.clientY - touch.y;
      if (!touch.mode && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) { touch.mode = (dy > 0 && dy > Math.abs(dx)) ? 'down' : 'side'; }
      if (touch.mode === 'down') {
        touch.dy = Math.max(0, dy);
        var k = Math.min(1, touch.dy / 400);
        if (lbInner) { lbInner.style.transform = 'translate3d(0,' + touch.dy + 'px,0) scale(' + (1 - k * 0.15) + ')'; }
        lb.style.background = 'rgba(5,6,7,' + (0.97 - k * 0.6).toFixed(3) + ')';
      }
    }, { passive: true });
    var endTouch = function () {
      var t = touch; touch = null; if (!t) { return; }
      if (t.mode === 'down' && t.dy > 110) { closeLb(); return; }
      if (lbInner) { lbInner.style.transition = 'transform 260ms ease'; lbInner.style.transform = ''; }
      lb.style.background = 'rgba(5,6,7,0.97)';
    };
    track.addEventListener('touchend', endTouch);
    track.addEventListener('touchcancel', endTouch);
  }

  /* ---------- Estimate form ---------- */
  var form = document.getElementById('estimate-form');
  var thanks = document.getElementById('form-thanks');
  var resetBtn = document.getElementById('form-reset');
  if (form && thanks) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var showThanks = function () { form.hidden = true; thanks.hidden = false; };
      var action = form.getAttribute('action') || '';
      // Spam honeypot: real visitors never fill this hidden field.
      var trap = form.querySelector('[name="_gotcha"]');
      if (trap && trap.value) { showThanks(); return; }
      trackEvent('generate_lead', { form: 'estimate', project_type: (form.elements.type || {}).value || '' });
      if (action.indexOf('YOUR_FORM_ID') !== -1) {
        // Endpoint not configured yet: never drop a lead silently — hand it to the visitor's email app instead.
        // Replace YOUR_FORM_ID in index.html with the real Formspree form id to submit in-page.
        var f = form.elements, lines = [
          'Name: ' + f.name.value, 'Phone: ' + f.phone.value, 'Email: ' + f.email.value,
          'Project type: ' + f.type.value, '', f.message.value
        ];
        window.location.href = 'mailto:info@hardwoodspecialists.com?subject=' +
          encodeURIComponent('Estimate request — ' + f.name.value) + '&body=' + encodeURIComponent(lines.join('\n'));
        showThanks();
        return;
      }
      var btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; }
      fetch(action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) { throw new Error('Request failed'); } showThanks(); form.reset(); })
        .catch(function () { alert('Sorry, something went wrong. Please call us at (727) 322-9663.'); })
        .then(function () { if (btn) { btn.disabled = false; } });
    });
  }
  if (resetBtn && form && thanks) {
    resetBtn.addEventListener('click', function () { thanks.hidden = true; form.hidden = false; });
  }
})();
