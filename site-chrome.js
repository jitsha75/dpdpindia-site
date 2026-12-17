/* DPDPIndia.in · shared header and footer behaviour (Dec 2026)
   Menu button, touch-friendly dropdowns, search button, skip link. */
(function () {
  'use strict';
  function ready(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
  ready(function () {
    var nav = document.querySelector('.sx-nav');
    var ham = document.querySelector('.sx-ham');
    var mm = document.getElementById('sx-mm');
    var root = document.documentElement;

    function setTop() { if (nav && mm) mm.style.setProperty('--sx-mm-top', Math.max(0, nav.getBoundingClientRect().bottom) + 'px'); }
    function closeMenu() {
      if (!mm) return;
      mm.classList.remove('open'); root.classList.remove('sx-lock');
      if (ham) { ham.setAttribute('aria-expanded', 'false'); ham.setAttribute('aria-label', 'Open menu'); }
    }
    if (ham && mm) {
      ham.addEventListener('click', function () {
        var open = !mm.classList.contains('open');
        if (open) { setTop(); mm.classList.add('open'); root.classList.add('sx-lock'); ham.setAttribute('aria-expanded', 'true'); ham.setAttribute('aria-label', 'Close menu'); }
        else closeMenu();
      });
      mm.addEventListener('click', function (e) { if (e.target.closest('a')) closeMenu(); });
      window.addEventListener('resize', function () { if (window.innerWidth >= 1100) closeMenu(); else setTop(); });
    }

    /* Touch screens: first tap on a menu heading opens its dropdown, second tap follows the link */
    var touch = window.matchMedia('(hover: none)').matches;
    document.querySelectorAll('.sx-item').forEach(function (item) {
      var link = item.querySelector(':scope > a');
      if (!link || !item.querySelector('.sx-drop')) return;
      link.addEventListener('click', function (e) {
        if (!touch) return;
        if (!item.classList.contains('open')) {
          e.preventDefault();
          document.querySelectorAll('.sx-item.open').forEach(function (o) { if (o !== item) o.classList.remove('open'); });
          item.classList.add('open');
        }
      });
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.sx-item')) document.querySelectorAll('.sx-item.open').forEach(function (o) { o.classList.remove('open'); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeMenu(); document.querySelectorAll('.sx-item.open').forEach(function (o) { o.classList.remove('open'); }); }
    });

    /* Search: open the site search (site-global.js, Ctrl/Cmd+K) where available */
    document.querySelectorAll('[data-sx-search]').forEach(function (b) {
      b.addEventListener('click', function () {
        closeMenu();
        if (document.getElementById('g-search-overlay') || document.getElementById('g-search-input')) {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: true, bubbles: true }));
          setTimeout(function () { var i = document.getElementById('g-search-input'); if (i) i.focus(); }, 60);
        } else {
          window.location.href = 'knowledge-base.html#kbSearchInput';
        }
      });
    });

    /* Skip link target */
    var skip = document.querySelector('.sx-skip');
    var main = document.querySelector('main, [role="main"], article, .article-body, .ai-main, .page-wrap, .layout, .page, .kb-hero, .hero');
    if (skip && main) {
      if (!main.id) main.id = 'sx-main';
      skip.setAttribute('href', '#' + main.id);
      skip.addEventListener('focus', function () { skip.style.left = '1rem'; skip.style.top = '0.5rem'; skip.style.background = '#1B2B3A'; skip.style.color = '#fff'; skip.style.padding = '0.6rem 1rem'; skip.style.borderRadius = '4px'; });
      skip.addEventListener('blur', function () { skip.style.left = '-9999px'; });
    }
    if (location.hash === '#kbSearchInput') { var k = document.getElementById('kbSearchInput'); if (k) k.focus(); }
  });
})();
