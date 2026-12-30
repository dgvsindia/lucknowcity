/* Home page: scroll-driven 3D carousel of Lucknow places.
   Scrolling the page turns the cards around an arc; the text below follows the front card. */
(function () {
  var root = document.getElementById('pc');
  if (!root) return;
  var stage = root.querySelector('.pc-stage'), scene = root.querySelector('.pc-scene');
  var cards = [].slice.call(scene.querySelectorAll('.pc-card')), n = cards.length;
  var nameEl = document.getElementById('pcName'), descEl = document.getElementById('pcDesc'), ctaEl = document.getElementById('pcCta');
  var nav = document.querySelector('.nav');
  var DEG = Math.PI / 180, RX = 600, RZ = 450, STEP = 25;
  var wave = [], shown = [], activeI = -1, cur = 0, target = 0, raf = 0, i;
  for (i = 0; i < n; i++) { wave.push(Math.sin(i * 1.9)); shown.push(true); }

  function navH() { return nav ? nav.offsetHeight : 68; }

  function metrics() {
    var w = scene.clientWidth, mobile = w < 700;
    RX = Math.min(w * (mobile ? 0.50 : 0.40), 660);
    RZ = Math.min(w * (mobile ? 0.55 : 0.30), 520);
    STEP = mobile ? 36 : 25;
    root.style.setProperty('--navh', navH() + 'px');
    root.style.setProperty('--n', n);
  }

  function progress() {
    var r = root.getBoundingClientRect();
    var total = root.offsetHeight - stage.offsetHeight;
    if (total <= 0) return 0;
    var p = (navH() - r.top) / total;
    return p < 0 ? 0 : (p > 1 ? 1 : p);
  }

  function setActive(k) {
    if (k === activeI) return;
    if (activeI > -1) cards[activeI].classList.remove('on');
    activeI = k;
    var c = cards[k];
    c.classList.add('on');
    nameEl.textContent = c.getAttribute('data-name');
    descEl.textContent = c.getAttribute('data-desc');
    ctaEl.textContent = c.getAttribute('data-cta');
    ctaEl.setAttribute('href', c.getAttribute('data-href'));
  }

  function render(t) {
    for (var k = 0; k < n; k++) {
      var el = cards[k], phi = (k - t) * STEP, a = Math.abs(phi);
      if (a > 118) { if (shown[k]) { el.style.display = 'none'; shown[k] = false; } continue; }
      if (!shown[k]) { el.style.display = ''; shown[k] = true; }
      var rad = phi * DEG, c = Math.cos(rad), f = (c + 1) / 2;
      var x = Math.sin(rad) * RX, z = (c - 1) * RZ, y = -(1 - f) * 70 + wave[k] * 12;
      var o = a <= 70 ? 1 : 1 - (a - 70) / 48;
      el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,' + z.toFixed(1) + 'px) rotateY(' + (-phi * 0.28).toFixed(2) + 'deg)';
      el.style.opacity = o.toFixed(3);
      el.style.zIndex = Math.round(f * 100);
      el.style.pointerEvents = o > 0.3 ? 'auto' : 'none';
      el.style.setProperty('--dim', Math.min(0.72, (1 - f) * 0.8).toFixed(3));
    }
    var act = Math.round(t);
    setActive(act < 0 ? 0 : (act > n - 1 ? n - 1 : act));
  }

  function tick() {
    cur += (target - cur) * 0.12;
    if (Math.abs(target - cur) < 0.0008) { cur = target; raf = 0; } else { raf = requestAnimationFrame(tick); }
    render(cur);
  }

  function onScroll() {
    target = progress() * (n - 1);
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function jump() { metrics(); cur = target = progress() * (n - 1); render(cur); }

  scene.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('.pc-card') : null;
    if (!el) return;
    var k = +el.getAttribute('data-i');
    if (k === Math.round(cur)) { location.href = el.getAttribute('data-href'); return; }
    var top = root.getBoundingClientRect().top + window.pageYOffset;
    var total = root.offsetHeight - stage.offsetHeight;
    window.scrollTo(0, top - navH() + (k / (n - 1)) * total);
  });
  scene.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.classList.contains('pc-card')) { e.target.click(); }
  });

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', jump);
  jump();
  root.classList.add('ready');
})();
