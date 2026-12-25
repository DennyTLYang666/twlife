/* APP 外框：外觀、置頂、最近使用、全站搜尋、篩選收合、回到頂部。
   外框的 HTML（標題列、分頁列）由 build/build_site.py 在建置時放進每一頁，這裡只接行為。
   資料只存在這台裝置（localStorage：tw_theme、tw_pins、tw_recent），不送出去。 */
(function () {
  'use strict';
  var html = document.documentElement;
  var ROOT = new URL('../', document.currentScript.src).href;
  var KIND = html.dataset.app;

  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 無痕模式不給存 */ } }

  /* ---------- 外觀：在畫面出來之前就決定，避免閃一下 ---------- */
  var dark = matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    var t = load('tw_theme', 'auto');
    html.dataset.theme = t === 'auto' ? (dark.matches ? 'dark' : 'light') : t;
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = KIND === 'home' ? (html.dataset.theme === 'dark' ? '#0d3a47' : '#0b5f74') : html.dataset.theme === 'dark' ? '#182226' : '#ffffff';
  }
  applyTheme();
  dark.addEventListener('change', applyTheme);

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'class') n.className = props[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else if (k === 'text') n.textContent = props[k];
      else n.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.append(c); });
    return n;
  }
  function icon(id) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'use');
    s.setAttribute('class', 'app-ic'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('href', '#i-' + id); s.append(p); return s;
  }

  /* 打字停下來才往下傳，注音還沒選字時不算；不然每按一鍵就整頁重畫一次 */
  function calm(sel) {
    var t;
    function wait(e) {
      if (e.appReady || !e.target.matches(sel)) return;
      if (e.type === 'input') e.stopImmediatePropagation();
      clearTimeout(t);
      if (e.type === 'input' && e.isComposing) return;
      t = setTimeout(function () { var ev = new Event('input', { bubbles: true }); ev.appReady = true; e.target.dispatchEvent(ev); }, 180);
    }
    document.addEventListener('input', wait, true); document.addEventListener('compositionend', wait, true);
  }

  /* ---------- 這一頁是什麼 ---------- */
  function relPath() { return decodeURI(location.href.split(/[?#]/)[0].slice(ROOT.length)).replace(/index(\.html)?$/, '').replace(/\.html$/, ''); }
  function here() {
    if (KIND === 'house' || KIND === 'biz') {
      var id = location.hash.slice(1), t = (window.APP_TOOLS || {})[KIND + ':' + id];
      return t ? { url: relPath() + '#' + id, title: t, sub: '試算' } : null;
    }
    if (html.dataset.appRoot) return null;
    return { url: relPath(), title: html.dataset.appTitle, sub: html.dataset.appSub || '' };
  }

  /* ---------- 置頂與最近使用 ---------- */
  function pins() { return load('tw_pins', []); }
  function isPinned(url) { return pins().some(function (p) { return p.url === url; }); }
  function togglePin(it) {
    var on = isPinned(it.url), list = pins().filter(function (p) { return p.url !== it.url; });
    if (!on) list.unshift(it);
    save('tw_pins', list);
    toast(on ? '已取消置頂' : '已置頂到首頁');
    return !on;
  }
  function visit(it) {
    if (!it) return;
    save('tw_recent', [it].concat(load('tw_recent', []).filter(function (r) { return r.url !== it.url; })).slice(0, 8));
  }
  function pinButton(it, cls) {
    var b = el('button', { type: 'button', class: cls }, [icon('pin')]);
    function draw(on) { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', (on ? '取消置頂：' : '置頂：') + it.title); b.title = on ? '取消置頂' : '置頂到首頁'; }
    draw(isPinned(it.url));
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); draw(togglePin(it)); });
    return b;
  }
  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('app-toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('on'); }, 1800);
  }

  /* ---------- 全站搜尋 ---------- */
  var data = null, exam = null, examFail = false, scope = '';
  var SCOPES = [['', '全部'], ['calc', '試算'], ['docs', '文件'], ['prod', '商品'], ['exam', '考試']];
  function norm(s) { return String(s).normalize('NFKC').toLowerCase().replace(/臺/g, '台'); }
  /* 第 5 欄是建置時就整理好的搜尋文字，手機不用再算 */
  function prep(rows) { return rows.map(function (r) { return { type: r[0], title: r[1], sub: r[2], url: r[3], nx: r[4] }; }); }
  function getJSON(f) { return fetch(ROOT + 'app/' + f).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function find(list, terms) {
    var hit = [];
    list.forEach(function (e) {
      if (!terms.every(function (t) { return e.nx.includes(t); })) return;
      if (!e.nt) e.nt = norm(e.title);
      hit.push([terms.reduce(function (s, t) { return s + (e.nt.startsWith(t) ? 4 : e.nt.includes(t) ? 3 : 0); }, 0), e]);
    });
    return hit.sort(function (a, b) { return b[0] - a[0]; }).map(function (h) { return h[1]; });
  }
  function marked(s, terms) {
    var out = document.createDocumentFragment(), low = norm(s), i = 0;
    if (low.length !== s.length) { out.append(s); return out; }   // 正規化後長度變了，位置對不上就不標
    while (i < s.length) {
      var best = -1, len = 0;
      terms.forEach(function (t) { var p = low.indexOf(t, i); if (p >= 0 && (best < 0 || p < best)) { best = p; len = t.length; } });
      if (best < 0) break;
      out.append(s.slice(i, best), el('mark', { text: s.slice(best, best + len) })); i = best + len;
    }
    out.append(s.slice(i)); return out;
  }
  function itemLink(it, title) {
    var a = el('a', { class: 'app-row', href: /^https?:/.test(it.url) ? it.url : ROOT + encodeURI(it.url) }, [
      el('span', { class: 'app-row-t' }, [title || document.createTextNode(it.title)]), it.sub ? el('span', { class: 'app-row-s', text: it.sub }) : null]);
    if (/\.pdf$/i.test(it.url) || /^https?:/.test(it.url)) { a.target = '_blank'; a.rel = 'noopener'; }
    a.addEventListener('click', function () { if (/\.pdf$/i.test(it.url)) visit({ url: it.url, title: it.title, sub: it.sub }); });
    return a;
  }
  function drawSearch() {
    var box = document.getElementById('app-results'), q = document.getElementById('app-q').value.trim();
    var terms = norm(q).split(/\s+/).filter(Boolean);
    box.replaceChildren();
    if (!terms.length) { box.append(el('p', { class: 'app-hint', text: '可以打一個以上的關鍵字，用空白隔開，例如「美元 儲蓄」。' })); return; }
    if (!data) { box.append(el('p', { class: 'app-hint', text: '載入中…' })); return; }
    var all = find(data.concat(exam || []), terms), n = 0;
    SCOPES.slice(1).forEach(function (s) {
      if (scope && scope !== s[0]) return;
      var rows = all.filter(function (e) { return e.type === s[0]; }), max = scope ? 60 : 6;
      if (!rows.length) return;
      n += rows.length;
      var list = el('div', { class: 'app-list' }, rows.slice(0, max).map(function (e) { return itemLink(e, marked(e.title, terms)); }));
      box.append(el('h2', { class: 'app-h' }, [s[1] + ' ', el('small', { text: String(rows.length) })]), list);
      if (rows.length > max && !scope) list.append(el('button', { type: 'button', class: 'app-row app-more', text: '看全部 ' + rows.length + ' 筆' + s[1], onclick: function () { setScope(s[0]); } }));
      else if (rows.length > max) list.append(el('p', { class: 'app-hint', text: '只列前 ' + max + ' 筆，請再加關鍵字縮小範圍。' }));
    });
    if (!n) box.append(el('p', { class: 'app-hint', text: '找不到「' + q + '」。換短一點的詞' + (scope ? '，或改選「全部」。' : '再試。') }));
    if (!exam && (!scope || scope === 'exam')) box.append(el('p', { class: 'app-hint', text: examFail ? '考試條文與題目讀不到，連上網路後再開一次搜尋。' : '考試條文與題目載入中…' }));
  }
  function setScope(s) {
    scope = s;
    document.querySelectorAll('#app-scopes button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.s === s)); });
    drawSearch();
  }
  function openSearch() {
    var d = document.getElementById('app-search');
    if (!d.open) d.showModal();
    document.getElementById('app-q').focus();
    drawSearch();
    if (!data) getJSON('search.json').then(function (r) { data = prep(r); drawSearch(); })
      .catch(function () { document.getElementById('app-results').replaceChildren(el('p', { class: 'app-hint', text: '搜尋資料讀不到，請確認網路後再開一次搜尋。' })); });
    if (!exam) { examFail = false; getJSON('search-exam.json').then(function (r) { exam = prep(r); drawSearch(); }).catch(function () { examFail = true; if (data) drawSearch(); }); }  }

  /* ---------- 首頁：置頂、最近、建議 ---------- */
  function face(url) {
    var k = /^applications\//.test(url) ? 'docs' : /^product\//.test(url) ? 'prod' : /^exam\//.test(url) ? 'exam' : 'calc';
    return el('span', { class: 'app-face', 'data-k': k }, [icon({ docs: 'doc', prod: 'shield', exam: 'book', calc: 'calc' }[k])]);
  }
  function faced(it) { var a = itemLink(it); a.prepend(face(it.url)); return a; }
  function drawHome() {
    var P = pins(), R = load('tw_recent', []).filter(function (r) { return !isPinned(r.url); }).slice(0, 5);
    var pinBox = document.getElementById('home-pins'), recBox = document.getElementById('home-recent');
    pinBox.replaceChildren.apply(pinBox, P.map(function (p) {
      return el('div', { class: 'app-pair' }, [faced(p), el('button', { type: 'button', class: 'app-pin', 'aria-pressed': 'true', 'aria-label': '取消置頂：' + p.title, title: '取消置頂', onclick: function () { togglePin(p); drawHome(); } }, [icon('pin')])]);
    }));
    document.getElementById('home-pins-empty').hidden = !!P.length; pinBox.hidden = !P.length;
    recBox.replaceChildren.apply(recBox, R.map(faced));
    document.getElementById('home-recent-sec').hidden = !R.length;
    var used = P.concat(R).map(function (x) { return x.url; }), left = 0;
    document.querySelectorAll('#home-suggest > a').forEach(function (a) { a.hidden = used.includes(a.dataset.url); if (!a.hidden) left++; });
    document.getElementById('home-suggest-sec').hidden = !left;
  }
  function bindHome() {
    drawHome();
    document.querySelectorAll('#home-theme button').forEach(function (b) {
      function on() { return load('tw_theme', 'auto') === b.dataset.v; }
      b.setAttribute('aria-pressed', String(on()));
      b.addEventListener('click', function () {
        save('tw_theme', b.dataset.v); applyTheme();
        document.querySelectorAll('#home-theme button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });
  }

  /* ---------- 試算頁：即時篩選＋分類 ---------- */
  function bindCalc() {
    var q = document.getElementById('calc-q'), secs = [].slice.call(document.querySelectorAll('.calc-sec')), g = '';
    function draw() {
      var t = norm(q.value.trim()).split(/\s+/).filter(Boolean), n = 0;
      secs.forEach(function (s) {
        var c = 0;
        s.querySelectorAll('.app-row').forEach(function (r) { var ok = t.every(function (x) { return norm(r.textContent).includes(x); }); r.hidden = !ok; if (ok) c++; });
        s.hidden = !c || !!(g && s.dataset.g !== g); if (!s.hidden) n += c;
      });
      document.getElementById('calc-none').hidden = !!n;
    }
    q.addEventListener('input', draw);
    document.querySelectorAll('#calc-groups button').forEach(function (b) {
      b.addEventListener('click', function () {
        g = b.dataset.g;
        document.querySelectorAll('#calc-groups button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        draw(); scrollTo(0, 0);
      });
    });
  }

  /* ---------- 長篩選收成一顆「篩選」（手機） ---------- */
  function foldFilters(host, count) {
    var b = el('button', { type: 'button', class: 'app-fold', 'aria-expanded': 'false' }, [icon('sliders'), el('span', { text: '篩選' })]);
    function draw() { var n = count(); b.lastChild.textContent = n ? '篩選 ' + n : '篩選'; b.classList.toggle('on', n > 0); }
    b.addEventListener('click', function () { b.setAttribute('aria-expanded', String(html.classList.toggle('app-filters-open'))); });
    host.append(b);
    ['input', 'change', 'click'].forEach(function (ev) { document.addEventListener(ev, function () { setTimeout(draw, 0); }); });
    draw();
  }
  /* 清單會重畫，用觀察器補上置頂鈕 */
  function pinRows(list, sel, item, put) {
    function run() { list.querySelectorAll(sel).forEach(function (r) { if (r.dataset.pin) return; r.dataset.pin = '1'; var it = item(r); if (it) put(r, pinButton(it, 'app-pin')); }); }
    new MutationObserver(run).observe(list, { childList: true }); run();
  }
  function bindDocs() {
    calm('#q');
    foldFilters(document.querySelector('.filters'), function () { return ['dir', 'type', 'kind', 'from', 'to'].filter(function (k) { return document.getElementById(k).value; }).length; });
    pinRows(document.getElementById('list'), '.doc', function (r) {
      var a = r.querySelector('.f a'); if (!a) return null;
      var u = a.href.indexOf(ROOT) === 0 ? decodeURI(a.href.slice(ROOT.length)) : a.href, it = { url: u, title: r.querySelector('.t').textContent.trim(), sub: '文件' };
      a.addEventListener('click', function () { visit(it); });
      return it;
    }, function (r, b) { r.append(b); });
  }
  function bindProd() {
    var q = document.getElementById('q');
    calm('#q,#age');
    foldFilters(document.querySelector('.bar .row'), function () {
      return document.querySelectorAll('.bar .chip[aria-pressed="true"]:not([data-v=""])').length + (document.getElementById('age').value ? 1 : 0) + (document.getElementById('risk').value ? 1 : 0);
    });
    pinRows(document.getElementById('grid'), '.card', function (r) {
      var n = r.querySelector('.name').textContent.trim(); return { url: relPath() + '#q=' + n, title: n, sub: '商品' };
    }, function (r, b) { r.querySelector('.top').append(b); });
    function fromHash() {
      var m = /^#q=(.+)/.exec(location.hash); if (!m) return;
      q.value = decodeURIComponent(m[1]); q.dispatchEvent(new Event('input', { bubbles: true }));
      visit({ url: relPath() + '#q=' + q.value, title: q.value, sub: '商品' });
    }
    addEventListener('hashchange', fromHash); fromHash();
  }

  /* ---------- 兩個工具箱：直接開到指定工具，沒指定就回試算頁 ---------- */
  function bindTool() {
    var shown = false;
    function go() {
      var it = here(), id = location.hash.slice(1);
      if (!it && !(KIND === 'biz' && id === 'history')) { location.replace(ROOT + 'calc/'); return; }
      if (KIND === 'biz') {
        document.querySelector('#sideNav [data-page="' + (it ? 'all' : 'history') + '"]').click();
        if (it) document.querySelector('#content [data-tool="' + id + '"]').click();
      }
      document.getElementById('app-title').textContent = it ? it.title : '試算紀錄';
      document.title = (it ? it.title : '試算紀錄') + '｜保險工作台';
      if (it) visit(it);
      setPin(it);
      if (shown) scrollTo(0, 0); shown = true;
    }
    addEventListener('hashchange', go); go();
  }

  /* Excel 元件有 900KB，按了匯出 Excel 才載 */
  function bindExcel() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-export="xlsx"]'), m = document.querySelector('meta[name="app-xlsx"]');
      if (!b || !m || window.XLSX || b.dataset.tried) return;
      e.stopPropagation(); toast('準備 Excel…');
      var s = el('script', { src: m.content });
      s.onload = s.onerror = function () { b.dataset.tried = '1'; b.click(); delete b.dataset.tried; };
      document.head.append(s);
    }, true);
  }

  /* 條文捲到才排版，所以跳到某一條時上面的高度是估的；對準幾次直到不再移動 */
  function bindChapter() {
    var run = 0;
    function aim() {
      var e = document.getElementById(location.hash.split('/')[1] || ''), me = ++run, n = 0, last;
      if (!e) return;
      (function again() {
        var y = Math.round(e.getBoundingClientRect().top);
        if (me !== run || n++ > 20 || (y === last && n > 3)) return;
        last = y; e.scrollIntoView({ block: 'start' }); requestAnimationFrame(again);
      })();
    }
    ['pointerdown', 'wheel', 'keydown'].forEach(function (n) { addEventListener(n, function () { run++; }, { passive: true }); });
    addEventListener('hashchange', function () { setTimeout(aim, 0); }); addEventListener('load', aim);
  }

  function setPin(it) {
    var slot = document.getElementById('app-pin-slot');
    slot.replaceChildren.apply(slot, it ? [pinButton(it, 'app-btn')] : []);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var back = document.getElementById('app-back');
    if (back) back.addEventListener('click', function (e) {
      if (history.length > 1 && document.referrer.indexOf(ROOT) === 0) { e.preventDefault(); history.back(); }
    });
    document.querySelectorAll('[data-app-search]').forEach(function (b) { b.addEventListener('click', openSearch); });
    var d = document.getElementById('app-search'), q = document.getElementById('app-q'), tm;
    SCOPES.forEach(function (s) { document.getElementById('app-scopes').append(el('button', { type: 'button', class: 'app-chip', 'data-s': s[0], 'aria-pressed': String(!s[0]), text: s[1], onclick: function () { setScope(s[0]); } })); });
    function soon(e) { clearTimeout(tm); if (!(e.type === 'input' && e.isComposing)) tm = setTimeout(drawSearch, 150); }
    q.addEventListener('input', soon); q.addEventListener('compositionend', soon);
    document.getElementById('app-search-x').addEventListener('click', function () { d.close(); });
    document.getElementById('app-results').addEventListener('click', function (e) { if (e.target.closest('a')) d.close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && !e.target.closest('input,textarea,select') && !d.open) { e.preventDefault(); openSearch(); }
    });

    if (KIND === 'biz') { bindExcel(); calm('.field input'); }
    if (KIND === 'rate') calm('main input[type=text],main input[type=number]');
    if (KIND === 'house' || KIND === 'biz') bindTool();
    else { var it = here(); visit(it); setPin(it); }
    if (KIND === 'home') bindHome();
    if (KIND === 'examch') bindChapter();
    if (KIND === 'calc') bindCalc();
    if (KIND === 'docs') bindDocs();
    if (KIND === 'prod') bindProd();

    var up = document.getElementById('app-up');
    up.addEventListener('click', function () { scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
    addEventListener('scroll', function () { up.classList.toggle('on', scrollY > 700); }, { passive: true });

    if ('serviceWorker' in navigator && isSecureContext) {
      var sw = navigator.serviceWorker, had = !!sw.controller, touched = false;
      ['pointerdown', 'keydown'].forEach(function (n) { addEventListener(n, function () { touched = true; }, { once: true }); });
      // 剛打開、還沒操作時換了新版，就直接換上；其他時候等下次開頁
      sw.addEventListener('controllerchange', function () { if (had && !touched && html.dataset.appRoot && performance.now() < 15000) location.reload(); had = true; });
      sw.register(ROOT + 'sw.js').catch(function () { /* 沒有離線功能，其他照常 */ });
      // 其餘頁面等閒下來再慢慢存，之後點開就不用等網路
      if (!(navigator.connection && navigator.connection.saveData)) setTimeout(function () { sw.ready.then(function (r) { r.active.postMessage('warm'); }); }, 4000);
    }
  });
  /* 從上一頁快取回來時，首頁的置頂與最近要重畫 */
  addEventListener('pageshow', function (e) { if (e.persisted) { applyTheme(); if (KIND === 'home') drawHome(); } });
})();
