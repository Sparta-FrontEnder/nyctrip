/* ============================================================
   main.js — 折叠/展开 + 长按打卡（带确认）+ Toast + 撤销 + 清空
   ============================================================ */

(function () {
  'use strict';

  const PAGE_KEY = 'visited::' + location.pathname;

  // 记录每个 timeline 的原始子元素顺序（DOM 引用数组）
  const originalOrders = new Map();

  /* ---------- 工具 ---------- */
  function loadVisited() {
    try { return JSON.parse(localStorage.getItem(PAGE_KEY) || '[]'); }
    catch (e) { return []; }
  }
  function saveVisited(arr) {
    try { localStorage.setItem(PAGE_KEY, JSON.stringify(arr)); } catch (e) {}
  }
  function itemKey(item) {
    const el = item.querySelector('.tl-name');
    return el ? el.textContent.trim() : '';
  }

  /* ---------- 记录原始顺序 ---------- */
  function captureOriginalOrders() {
    document.querySelectorAll('.timeline').forEach(function (timeline) {
      // 存储所有直接子元素的引用（此时还没有被 reorder）
      originalOrders.set(timeline, Array.from(timeline.children));
    });
  }

  // 把 timeline 内未打卡的元素（及分隔线之前的部分）按原始顺序重排
  function restoreOriginalOrder(timeline) {
    const original = originalOrders.get(timeline);
    if (!original) return;

    const sep = timeline.querySelector('.visited-sep');

    // 按原始顺序，把非 visited、非 sep 的元素依次插到 sep 之前（或末尾）
    original.forEach(function (el) {
      if (!timeline.contains(el)) return;       // 已被移除，跳过
      if (el === sep) return;                   // 分隔线本身跳过
      if (el.classList.contains('visited')) return; // 已打卡的不动
      timeline.insertBefore(el, sep || null);
    });
  }

  /* ---------- Toast（支持撤销按钮） ---------- */
  function showToast(msg, undoFn) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }

    clearTimeout(t._timer);

    if (undoFn) {
      t.innerHTML = '<span>' + msg + '</span><button id="toast-undo">撤销</button>';
      document.getElementById('toast-undo').addEventListener('click', function () {
        t.classList.remove('show');
        clearTimeout(t._timer);
        undoFn();
      });
    } else {
      t.innerHTML = '<span>' + msg + '</span>';
    }

    t.classList.add('show');
    t._timer = setTimeout(() => t.classList.remove('show'), 4000);
  }

  /* ---------- 确认弹窗 ---------- */
  function buildConfirmUI() {
    if (document.getElementById('confirm-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'confirm-overlay';
    overlay.innerHTML =
      '<div id="confirm-sheet">' +
        '<div class="cs-hint">长按打卡</div>' +
        '<div class="cs-name" id="cs-item-name"></div>' +
        '<div class="cs-btns">' +
          '<button class="cs-ok"  id="cs-ok">确认打卡 ✅</button>' +
          '<button class="cs-cancel" id="cs-cancel">取消</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeConfirm();
    });
    document.getElementById('cs-cancel').addEventListener('click', closeConfirm);
  }

  function showConfirm(item) {
    buildConfirmUI();
    const isVisited = item.classList.contains('visited');

    document.getElementById('cs-item-name').textContent = itemKey(item);

    const hint  = document.querySelector('#confirm-sheet .cs-hint');
    const okBtn = document.getElementById('cs-ok');

    if (isVisited) {
      hint.textContent   = '取消打卡';
      okBtn.textContent  = '确认取消 ↩';
      okBtn.className    = 'cs-ok undo';
    } else {
      hint.textContent   = '确认打卡？';
      okBtn.textContent  = '确认打卡 ✅';
      okBtn.className    = 'cs-ok';
    }

    const newOk = okBtn.cloneNode(true);
    okBtn.parentNode.replaceChild(newOk, okBtn);
    newOk.addEventListener('click', function () {
      closeConfirm();
      triggerVisit(item);
    });

    document.getElementById('confirm-overlay').classList.add('show');
    if (navigator.vibrate) navigator.vibrate([40]);
  }

  function closeConfirm() {
    const overlay = document.getElementById('confirm-overlay');
    if (overlay) overlay.classList.remove('show');
  }

  /* ---------- Google Maps 链接 ---------- */
  function initMapLinks() {
    document.querySelectorAll('.tl-item').forEach(function (item) {
      const nameEl  = item.querySelector('.tl-name');
      const nameRow = item.querySelector('.tl-name-row');
      if (!nameEl || !nameRow) return;

      const name = nameEl.textContent.trim();
      const url  = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name);

      const link = document.createElement('a');
      link.className  = 'tl-map-link';
      link.href       = url;
      link.target     = '_blank';
      link.rel        = 'noopener noreferrer';
      link.textContent = '地图';

      // 防止点地图链接时触发折叠或长按
      link.addEventListener('click', function (e) { e.stopPropagation(); });
      link.addEventListener('mousedown',  function (e) { e.stopPropagation(); });
      link.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });

      nameRow.appendChild(link);
    });
  }

  /* ---------- 折叠 / 展开 ---------- */
  function initCollapse() {
    document.querySelectorAll('.tl-item').forEach(function (item) {
      const nameRow = item.querySelector('.tl-name-row');
      if (!nameRow) return;

      const arrow = document.createElement('span');
      arrow.className = 'tl-toggle';
      arrow.textContent = '▾';
      nameRow.appendChild(arrow);

      // 默认折叠
      item.classList.add('collapsed');

      nameRow.addEventListener('click', function (e) {
        if (e.target.closest('a, .tag')) return;
        item.classList.toggle('collapsed');
      });
    });
  }

  /* ---------- 打卡（长按 → 弹窗确认） ---------- */
  function initLongPress() {
    const visited = loadVisited();

    // 先恢复 visited class
    document.querySelectorAll('.tl-item').forEach(function (item) {
      if (visited.includes(itemKey(item))) {
        item.classList.add('visited');
      }
    });

    // 在 reorder 之前记录原始顺序
    captureOriginalOrders();

    // 把已打卡的挪到底部
    reorderTimelines();

    // 绑定长按事件
    document.querySelectorAll('.tl-item').forEach(function (item) {
      if (item.classList.contains('faded')) return;

      let timer = null;
      let moved = false;

      function start() {
        moved = false;
        timer = setTimeout(function () {
          if (!moved) showConfirm(item);
        }, 600);
      }
      function cancel() { clearTimeout(timer); }

      item.addEventListener('touchstart',  start,  { passive: true });
      item.addEventListener('touchend',    cancel);
      item.addEventListener('touchcancel', cancel);
      item.addEventListener('touchmove',   function () { moved = true; cancel(); });

      item.addEventListener('mousedown',  start);
      item.addEventListener('mouseup',    cancel);
      item.addEventListener('mouseleave', cancel);
    });
  }

  /* ---------- 执行打卡 / 取消打卡 ---------- */
  function triggerVisit(item) {
    const visited  = loadVisited();
    const key      = itemKey(item);
    const timeline = item.closest('.timeline');
    if (!timeline) return;

    if (item.classList.contains('visited')) {
      // —— 取消打卡 ——
      item.classList.remove('visited');
      const idx = visited.indexOf(key);
      if (idx > -1) visited.splice(idx, 1);
      saveVisited(visited);

      // 先把 item 插回去（暂时放在 sep 前），再整体按原始顺序重排
      const sep = timeline.querySelector('.visited-sep');
      timeline.insertBefore(item, sep || null);
      restoreOriginalOrder(timeline);

      // 如果已打卡区域清空，移除分隔线
      if (!timeline.querySelector('.tl-item.visited')) {
        const sep2 = timeline.querySelector('.visited-sep');
        if (sep2) sep2.remove();
      }

      showToast('已取消打卡', function () { triggerVisit(item); });

    } else {
      // —— 标记打卡 ——
      item.classList.add('visited');
      if (!visited.includes(key)) visited.push(key);
      saveVisited(visited);

      ensureSeparator(timeline);
      // transit 跟随 item 一起挪到底部
      moveTransitWith(item, timeline);
      timeline.appendChild(item);

      if (navigator.vibrate) navigator.vibrate([60]);
      showToast('✅ 已打卡！', function () { triggerVisit(item); });
    }
  }

  // 把 item 紧前面的 .tl-transit 也挪到 item 后面（append）
  function moveTransitWith(item, timeline) {
    const prev = item.previousElementSibling;
    if (prev && prev.classList.contains('tl-transit')) {
      timeline.appendChild(prev);
    }
  }

  /* ---------- 分隔线 + 清空按钮 ---------- */
  function ensureSeparator(timeline) {
    if (!timeline.querySelector('.visited-sep')) {
      const sep = document.createElement('div');
      sep.className = 'visited-sep';

      const label = document.createElement('div');
      label.className = 'visited-sep-label';
      label.textContent = '— 已打卡 —';
      sep.appendChild(label);

      const clearBtn = document.createElement('button');
      clearBtn.className = 'visited-clear-btn';
      clearBtn.textContent = '清空';
      clearBtn.addEventListener('click', function () {
        clearAllVisited(timeline);
      });
      sep.appendChild(clearBtn);

      timeline.appendChild(sep);
    }
  }

  function clearAllVisited(timeline) {
    const visitedItems = Array.from(timeline.querySelectorAll('.tl-item.visited'));
    if (!visitedItems.length) return;

    const snapshot = visitedItems.slice();

    // 批量取消打卡 class
    visitedItems.forEach(function (item) { item.classList.remove('visited'); });

    // 更新 localStorage
    const allVisited = loadVisited();
    const keys = snapshot.map(itemKey);
    saveVisited(allVisited.filter(function (k) { return !keys.includes(k); }));

    // 按原始顺序重排，然后移除分隔线
    restoreOriginalOrder(timeline);
    const sep = timeline.querySelector('.visited-sep');
    if (sep) sep.remove();

    // Toast 提供整体撤销
    showToast('已清空 ' + snapshot.length + ' 个打卡', function () {
      snapshot.forEach(function (item) {
        item.classList.add('visited');
        const visited = loadVisited();
        const key = itemKey(item);
        if (!visited.includes(key)) visited.push(key);
        saveVisited(visited);
        ensureSeparator(timeline);
        moveTransitWith(item, timeline);
        timeline.appendChild(item);
      });
    });
  }

  /* ---------- 初始化时把已打卡挪到底部 ---------- */
  function reorderTimelines() {
    document.querySelectorAll('.timeline').forEach(function (timeline) {
      const visitedItems = Array.from(timeline.querySelectorAll('.tl-item.visited'));
      if (!visitedItems.length) return;
      ensureSeparator(timeline);
      visitedItems.forEach(function (item) {
        const prev = item.previousElementSibling;
        if (prev && prev.classList.contains('tl-transit')) {
          timeline.appendChild(prev);
        }
        timeline.appendChild(item);
      });
    });
  }

  /* ---------- 启动 ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    initMapLinks();
    initCollapse();
    initLongPress();
  });

})();
