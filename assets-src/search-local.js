/* 中文离线版本地搜索：纯前端，基于 window.__SC_SEARCH__（search-index.js） */
(function () {
  'use strict';

  var root = window.__SC_SEARCH_ROOT__ || '';
  var index = window.__SC_SEARCH__ || [];
  var inputs = document.querySelectorAll('[data-local-search-form] input[name="searchfield"]');
  if (!inputs.length) return;

  function norm(s) { return String(s || '').toLowerCase(); }

  // 预计算小写字段
  var items = index.map(function (it) {
    return {
      raw: it,
      t: norm(it.t),
      e: norm(it.e),
      d: norm(it.d),
      k: norm(it.k)
    };
  });

  function scoreItem(it, q) {
    var s = 0;
    if (it.e && it.e === q) s += 120;
    else if (it.e && it.e.indexOf(q) === 0) s += 60;
    else if (it.e && it.e.indexOf(q) > -1) s += 35;
    if (it.t && it.t.indexOf(q) > -1) s += 30;
    if (it.k && it.k.indexOf(q) > -1) s += 12;
    if (it.d && it.d.indexOf(q) > -1) s += 8;
    return s;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function setup(input) {
    var form = input.form;
    var box = form && form.parentNode ? form.parentNode.querySelector('.local-search-results') : null;
    if (!box) {
      var wrap = input.closest ? input.closest('.local-search-box') : null;
      if (wrap) box = wrap.querySelector('.local-search-results');
    }
    if (!box) return;
    var selected = -1;
    var currentResults = [];

    function render(q) {
      var query = norm(q).trim();
      selected = -1;
      if (!query) {
        box.hidden = true;
        box.innerHTML = '';
        currentResults = [];
        return;
      }
      var results = [];
      for (var i = 0; i < items.length; i++) {
        var sc = scoreItem(items[i], query);
        if (sc > 0) results.push({ sc: sc, it: items[i], order: i });
      }
      results.sort(function (a, b) { return b.sc - a.sc || a.order - b.order; });
      results = results.slice(0, 12);
      currentResults = results.map(function (r) { return r.it.raw; });
      if (!results.length) {
        box.innerHTML = '<div class="lsr-empty">未找到与“' + esc(q.trim()) + '”相关的内容。可尝试实体类名（如 monster_zombie）或中文关键词。</div>';
        box.hidden = false;
        return;
      }
      var html = '';
      for (var j = 0; j < results.length; j++) {
        var it = results[j].it.raw;
        html += '<a class="lsr-item" data-i="' + j + '" href="' + esc(root + it.u) + '">' +
          '<span class="lsr-title">' + esc(it.t) + '</span>' +
          '<span class="lsr-desc">' + esc(it.d) + '</span></a>';
      }
      box.innerHTML = html;
      box.hidden = false;
      var links = box.querySelectorAll('.lsr-item');
      for (var k = 0; k < links.length; k++) {
        links[k].addEventListener('click', function () { box.hidden = true; });
      }
    }

    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      var v = input.value;
      timer = setTimeout(function () { render(v); }, 90);
    });
    input.addEventListener('focus', function () {
      if (input.value.trim()) render(input.value);
    });
    input.addEventListener('keydown', function (e) {
      var links = box.querySelectorAll('.lsr-item');
      if (!links.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        selected += (e.key === 'ArrowDown' ? 1 : -1);
        if (selected < 0) selected = links.length - 1;
        if (selected >= links.length) selected = 0;
        for (var i = 0; i < links.length; i++) links[i].classList.toggle('selected', i === selected);
        links[selected].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (selected >= 0 && links[selected]) { window.location.href = links[selected].getAttribute('href'); }
        else if (links[0]) { window.location.href = links[0].getAttribute('href'); }
      } else if (e.key === 'Escape') {
        box.hidden = true;
        input.blur();
      }
    });
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var links = box.querySelectorAll('.lsr-item');
        if (links.length) {
          var pick = selected >= 0 ? links[selected] : links[0];
          window.location.href = pick.getAttribute('href');
        } else {
          render(input.value);
        }
      });
    }
    document.addEventListener('click', function (e) {
      if (!box.hidden && !box.contains(e.target) && e.target !== input) box.hidden = true;
    });
  }

  for (var i = 0; i < inputs.length; i++) setup(inputs[i]);

  // 左侧同系列滚动列表自动定位到当前词条（仅滚动列表容器本身，不影响页面滚动）
  var scrollLists = document.querySelectorAll('.sc-side-scroll');
  for (var j = 0; j < scrollLists.length; j++) {
    var list = scrollLists[j];
    var cur = list.querySelector('.is-current');
    if (cur) {
      list.scrollTop = Math.max(0, cur.offsetTop - list.clientHeight / 2 + cur.clientHeight / 2);
    }
  }
})();
