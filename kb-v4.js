/* DPDPIndia.in · Knowledge Base design layer v4 (Dec 2026)
   Companion to kb-v4.css. Legacy templates paint many content panels dark
   with their own class names; this script finds any large dark panel in the
   page body, lightens it, and fixes any text that would then fail WCAG AA
   contrast. Navigation, masthead and footer are left as designed.
   Runs only in light mode; the site's dark-mode toggle is untouched. */
(function () {
  'use strict';
  var SKIP = '.sx-masthead, .sx-nav, .sx-mm, .sx-footer, nav, .nv3-nav, .nv3-masthead, .nv3-mm, .masthead, footer, .footer, .site-footer, .g-search-overlay, [data-k-keep]';

  function rgb(str) {
    var m = str && str.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    var p = m[1].split(',').map(function (x) { return parseFloat(x); });
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function lum(c) {
    function ch(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }
  function contrast(a, b) {
    var x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function ownBg(el) {
    var cs = getComputedStyle(el);
    var c = rgb(cs.backgroundColor);
    if (c && c.a > 0.5) return c;
    if (cs.backgroundImage && cs.backgroundImage.indexOf('gradient') > -1) {
      var g = rgb(cs.backgroundImage);
      if (g && g.a > 0.5) return g;
    }
    return null;
  }
  function effectiveBg(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var c = ownBg(n);
      if (c) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }
  function saturated(c) {
    var mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b);
    return mx - mn > 60;
  }
  function hue(c) {
    var r = c.r / 255, g = c.g / 255, b = c.b / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
    if (!d) return 0;
    if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; return h < 0 ? h + 360 : h;
  }
  /* purple, violet, teal, cyan and bright blue are outside the brand palette */
  function offBrand(c) {
    if (!saturated(c) || lum(c) < 0.06) return false;
    var h = hue(c);
    return h >= 160 && h <= 330;
  }
  function cssName(p) { return p.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }); }
  function hasText(el) {
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue.trim().length > 1) return true;
    }
    return false;
  }

  function normalise() {
    if (document.documentElement.getAttribute('data-theme') === 'dark') return;
    if (!document.body.classList.contains('kb4')) return;
    var all = document.body.querySelectorAll('*');
    var i, el, r;

    /* 1. Lighten large dark panels */
    for (i = 0; i < all.length; i++) {
      el = all[i];
      if (el.closest(SKIP)) continue;
      if (/^(TH|THEAD|TR|BUTTON|KBD|CODE|svg|path|IMG|INPUT|SELECT|OPTION)$/i.test(el.tagName)) continue;
      var bg = ownBg(el);
      if (!bg || lum(bg) > 0.2) continue;
      r = el.getBoundingClientRect();
      var big = (r.width >= 240 && r.height >= 72) || (r.width >= 100 && r.height >= 110);
      if (!big) continue;                                    /* keep badges, chips, number circles */
      el.classList.add('k-lit');
      if (r.width > window.innerWidth * 0.85) el.classList.add('k-lit-page');
    }

    /* 2. Bring off-brand hues (purple, teal, bright blue) into the navy family */
    for (i = 0; i < all.length; i++) {
      el = all[i];
      if (el.closest(SKIP)) continue;
      var st = getComputedStyle(el);
      ['borderLeftColor', 'borderTopColor'].forEach(function (prop) {
        var w = parseFloat(st[prop.replace('Color', 'Width')]) || 0;
        var c = rgb(st[prop]);
        if (w >= 2 && c && c.a > 0.5 && offBrand(c)) el.style.setProperty(cssName(prop), '#1B2B3A', 'important');
      });
      var b = rgb(st.backgroundColor);
      if (b && b.a > 0.05 && offBrand(b)) {
        el.style.setProperty('background-color', (b.a < 0.5 || lum(b) > 0.45) ? '#F2EDE2' : '#1B2B3A', 'important');
      }
      var f = rgb(st.color);
      if (f && offBrand(f) && hasText(el)) el.style.setProperty('color', '#1B2B3A', 'important');
    }

    /* 3. Fix text that now fails contrast */
    for (i = 0; i < all.length; i++) {
      el = all[i];
      if (el.closest(SKIP) || el.closest('th, .status-pill')) continue;
      if (!hasText(el)) continue;
      var cs = getComputedStyle(el);
      var fg = rgb(cs.color);
      if (!fg) continue;
      var bgc = effectiveBg(el);
      var size = parseFloat(cs.fontSize) || 16;
      var bold = parseInt(cs.fontWeight, 10) >= 600;
      var need = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;
      if (contrast(fg, bgc) >= need) continue;
      if (lum(bgc) < 0.2) continue;                          /* still a dark chip: leave */
      if (/^H[1-4]$/.test(el.tagName)) el.classList.add('k-ink-head');
      else if (saturated(fg)) el.classList.add('k-ink-accent');
      else el.classList.add('k-ink');
    }
  }

  function skipLink() {
    if (document.querySelector('.k-skip, .sx-skip')) return;
    var target = document.querySelector('main, [role="main"], article, .article-body, .ai-main, .main, .page-wrap, .layout');
    if (!target) return;
    if (!target.id) target.id = 'k-main';
    var a = document.createElement('a');
    a.className = 'k-skip';
    a.href = '#' + target.id;
    a.textContent = 'Skip to main content';
    document.body.insertBefore(a, document.body.firstChild);
  }

  function run() { skipLink(); normalise(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  window.addEventListener('load', normalise);
  new MutationObserver(function () { normalise(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
