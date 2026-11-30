/* 冉冉國際地產官網：前端互動
   表單前端驗證與送出。
   R3.1：表單有 data-endpoint 時，送到官網進件服務（只接受新增）；沒有時維持預覽版不送出。
         前端驗證只是方便使用者，後端會再驗證一次。
   R1.1：欄位錯誤改為「輸入時」即時更新，不在離開欄位時重新驗證整張表單，
         避免錯誤訊息消失造成按鈕位移、點不到「送出」。 */
(function () {
  'use strict';

  // ---------- 表單 ----------
  var messages = {
    name: '請填寫姓名。',
    phone: '請填寫聯絡電話，例如 0912345678 或 03-1234567。',
    contact: '請填寫電話或 Email。',
    contactFormat: '請填寫有效的電話（例如 0912345678）或 Email。',
    consent: '請勾選同意，我們才能使用這些資料與你聯繫。'
  };
  var phoneOk = function (v) { return /^[0-9+()\-\s#]{8,20}$/.test(v) && v.replace(/\D/g, '').length >= 8; };

  function errorEl(form, input) {
    var ids = (input.getAttribute('aria-describedby') || '').split(/\s+/);
    for (var i = 0; i < ids.length; i++) {
      if (!ids[i]) continue;
      var el = form.querySelector('#' + ids[i] + '.error');
      if (el) return el;
    }
    var fs = input.closest('fieldset');
    return fs ? fs.querySelector('.error') : null;
  }

  function setError(form, input, msg) {
    var el = errorEl(form, input);
    if (msg) {
      input.setAttribute('aria-invalid', 'true');
      if (el) { el.textContent = msg; el.hidden = false; }
    } else {
      input.removeAttribute('aria-invalid');
      if (el) { el.textContent = ''; el.hidden = true; }
    }
  }

  // 單一欄位的錯誤訊息；radio 以整組判斷，回傳 [要標示的元素, 訊息]
  function check(form, input) {
    var name = input.name;
    if (input.type === 'radio') {
      var group = form.querySelectorAll('input[name="' + name + '"]');
      var any = false;
      for (var g = 0; g < group.length; g++) if (group[g].checked) any = true;
      return [group[0], group[0].required && !any ? (messages[name] || '請選擇一項。') : ''];
    }
    if (input.type === 'checkbox') {
      return [input, input.required && !input.checked ? (messages[name] || '請勾選此項。') : ''];
    }
    var v = (input.value || '').trim();
    if (input.required && !v) return [input, messages[name] || '請填寫此欄。'];
    if (input.maxLength > 0 && v.length > input.maxLength) return [input, '內容超過長度，請精簡後再試。'];
    if (name === 'phone' && v && !phoneOk(v)) return [input, messages.phone];
    if (name === 'contact' && v && !(phoneOk(v) || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v))) return [input, messages.contactFormat];
    return [input, ''];
  }

  function validate(form) {
    var firstInvalid = null;
    var seen = {};
    var inputs = form.querySelectorAll('input, select, textarea');
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      if (input.type === 'radio') { if (seen[input.name]) continue; seen[input.name] = true; }
      var r = check(form, input);
      setError(form, r[0], r[1]);
      if (r[1] && !firstInvalid) firstInvalid = r[0];
    }
    return firstInvalid;
  }

  var loadedAt = Date.now();
  // 每張表單各自計算填寫時間（從頁面載入或上次送出成功起算）
  function startedAt(form) { return Number(form.getAttribute('data-started') || loadedAt); }
  var SENDING = '送出中，請稍候……';
  var OK_MSG = '已收到你的資料，我們會盡快與你聯繫。';
  var NET_ERR = '目前無法送出，請確認網路連線後再試一次；你填的內容都還在。';

  // 依表單類型組出送給進件服務的資料；欄位名稱與後端一致
  function payload(form) {
    var type = form.getAttribute('data-form');
    var v = function (name) { var el = form.elements[name]; return el && typeof el.value === 'string' ? el.value.trim() : ''; };
    var data = {
      form: type,
      website: v('website'),
      elapsedMs: Date.now() - startedAt(form),
      page: location.pathname,
      consent: !!(form.elements.consent && form.elements.consent.checked)
    };
    if (type === 'landowner') {
      // R3.2：只收姓名、電話，以及選填的土地位置與想詢問的事
      ['name', 'phone', 'parcel', 'note'].forEach(function (k) { data[k] = v(k); });
    } else {
      ['name', 'contact', 'org', 'note'].forEach(function (k) { data[k] = v(k); });
    }
    return data;
  }

  function send(form, status, button) {
    var endpoint = form.getAttribute('data-endpoint');
    var testEnv = form.getAttribute('data-env') === 'test';
    var prefix = testEnv ? '［測試環境］' : '';
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 20000) : null;
    form.setAttribute('aria-busy', 'true');
    button.disabled = true;
    status.removeAttribute('data-tone');
    status.textContent = SENDING;
    // text/plain：避免瀏覽器先送 CORS 預檢（進件服務不處理 OPTIONS）
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload(form)),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) { return res.json(); }).then(function (r) {
      if (r && r.ok === true) {
        status.setAttribute('data-tone', 'ok');
        status.textContent = prefix + OK_MSG;
        form.reset();
        form.setAttribute('data-started', String(Date.now()));
        form.setAttribute('data-sent', 'true');
      } else {
        status.setAttribute('data-tone', 'error');
        status.textContent = prefix + ((r && r.message) || '資料格式有誤，請檢查後再送出。');
      }
    }).catch(function () {
      status.setAttribute('data-tone', 'error');
      status.textContent = prefix + NET_ERR;
    }).then(function () {
      if (timer) clearTimeout(timer);
      form.removeAttribute('aria-busy');
      button.disabled = false;
    });
  }

  var forms = document.querySelectorAll('form[data-form]');
  for (var f = 0; f < forms.length; f++) {
    (function (form) {
      var status = form.querySelector('.form-status');
      var submitted = false;
      var submitButton = form.querySelector('[data-js-submit]');
      if (submitButton) submitButton.disabled = false;
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        submitted = true;
        var invalid = validate(form);
        status.hidden = false;
        if (invalid) {
          status.textContent = '有欄位需要補充，請依紅字說明修改後再送出。';
          invalid.focus();
          return;
        }
        if (form.getAttribute('aria-busy') === 'true') return; // 送出中，避免重複送出
        if (form.getAttribute('data-endpoint')) {
          send(form, status, form.querySelector('button[type=submit]'));
          return;
        }
        status.textContent = '預覽版：資料已通過檢查，但不會送出。正式版上線後，這裡會顯示送出結果。';
      });
      // 送出過一次後，只更新正在輸入的那個欄位，不重新檢查整張表單
      function onEdit(e) {
        if (!submitted) return;
        var t = e.target;
        if (!t.name) return;
        var r = check(form, t);
        if (!r[1]) setError(form, r[0], '');
        if (!form.querySelector('[aria-invalid="true"]')) status.hidden = true;
      }
      form.addEventListener('input', onEdit);
      form.addEventListener('change', function (e) {
        // 選單、勾選與單選在 change 時更新；文字欄位已由 input 處理
        if (/^(select-one|checkbox|radio)$/.test(e.target.type)) onEdit(e);
      });
    })(forms[f]);
  }

  // R4: progressively enhanced navigation and manual photo story. No scroll locks, autoplay or cursor replacement.
  document.querySelectorAll('[data-menu]').forEach(function (menu) {
    var summary = menu.querySelector('summary');
    menu.addEventListener('toggle', function () { summary.setAttribute('aria-expanded', String(menu.open)); });
    summary.setAttribute('aria-expanded', 'false');
    menu.addEventListener('keydown', function (event) { if (event.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); } });
    menu.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { menu.open = false; }); });
    document.addEventListener('click', function (event) { if (menu.open && !menu.contains(event.target)) menu.open = false; });
  });
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var reveals = document.querySelectorAll('.reveal');
  if (reveals.length) {
    if (reduce || !('IntersectionObserver' in window)) {
      reveals.forEach(function (el) { el.classList.add('is-in'); });
    } else {
      var rio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add('is-in'); rio.unobserve(en.target); }
        });
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
      reveals.forEach(function (el) { rio.observe(el); });
    }
  }
  var box = document.querySelector('[data-land]');
  if (box) {
    var items = Array.from(box.querySelectorAll('.land-item')), cur = 0;
    var load = function (item) { var img = item.querySelector('img[data-src]'); if (img) { img.srcset = img.dataset.srcset; img.src = img.dataset.src; img.removeAttribute('data-src'); img.removeAttribute('data-srcset'); img.removeAttribute('data-near'); } };
    function show(i) {
      cur = (i + items.length) % items.length;
      items.forEach(function (el, k) { el.hidden = k !== cur; el.setAttribute('aria-hidden', k === cur ? 'false' : 'true'); });
      load(items[cur]); box.querySelector('[data-land-n]').textContent = String(cur + 1).padStart(2, '0');
    }
    box.classList.add('r4-gallery');
    box.querySelector('.land-ctrl').hidden = false;
    box.querySelector('[data-land-prev]').addEventListener('click', function () { show(cur - 1); });
    box.querySelector('[data-land-next]').addEventListener('click', function () { show(cur + 1); });
    box.addEventListener('keydown', function (event) { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); show(cur + (event.key === 'ArrowLeft' ? -1 : 1)); } });
    var start = null;
    box.addEventListener('touchstart', function (e) { start = e.touches[0].clientX; }, {passive:true});
    box.addEventListener('touchend', function (e) { if (start !== null && Math.abs(e.changedTouches[0].clientX - start) > 50) show(cur + (e.changedTouches[0].clientX < start ? 1 : -1)); start = null; }, {passive:true});
    // Only load the first photograph when the section approaches the viewport.
    if ('IntersectionObserver' in window) { var io = new IntersectionObserver(function (entries) { if (entries.some(function (e) { return e.isIntersecting; })) { load(items[0]); io.disconnect(); } }, {rootMargin:'300px'}); io.observe(box); } else load(items[0]);
    items.forEach(function (el,k) { el.hidden = k !== 0; el.setAttribute('aria-hidden',k===0?'false':'true'); });
  }

  // 換頁插圖轉場（參考 Gehl）：點站內連結時，沙色從下往上蓋住、換一張插圖，再前往新頁面
  var sp = window.rrSplash;
  if (sp && !sp.reduce) {
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#' || /^(mailto|tel|javascript):/i.test(href)) return;
      var url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      e.preventDefault();
      sp.setImg(sp.pick());
      sp.el.className = 'splash is-cover';
      setTimeout(function () { location.href = url.href; }, 620);
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) sp.el.className = 'splash'; });
  }
})();
