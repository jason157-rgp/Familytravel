/* 關西：企劃書與 App 共用的小工具（不放行程資料，資料在 trip.js） */
(function () {
  'use strict';
  var T = window.TRIP;
  var K = window.KIT = {};

  K.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  K.store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    json: function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  };

  /* 現在時間（行程地時區）；?date=2027-01-04&time=10:20 可預覽任一時刻 */
  var params = new URLSearchParams(location.search);
  K.preview = !!params.get('date');
  K.now = function () {
    if (params.get('date')) {
      var hm = (params.get('time') || '09:00').split(':');
      return { date: params.get('date'), min: (+hm[0]) * 60 + (+hm[1]) };
    }
    var p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: T.tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, min: (+p.hour % 24) * 60 + (+p.minute) };
  };
  /* 真實的今天（預覽模式也用真實日期判斷天氣預報抓不抓得到） */
  K.realNow = function () {
    var p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: T.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, min: 0 };
  };
  K.min = function (t) { var m = /(\d{1,2}):(\d{2})/.exec(t); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  /* 時間點的分鐘數（換成行程地時間）；tz: 'TW' 的台灣時間加 1 小時 */
  K.itemMin = function (it) { var m = K.min(it.t); return m == null ? null : m + (it.tz === 'TW' ? 60 : 0); };
  K.hm = function (m) { m = ((m % 1440) + 1440) % 1440; return (m / 60 | 0) + ':' + ('0' + m % 60).slice(-2); };
  K.daysTo = function (date, real) {
    var n = real ? K.realNow() : K.now(), a = Date.UTC.apply(null, n.date.split('-').map(function (x, i) { return i === 1 ? x - 1 : +x; })),
      b = Date.UTC.apply(null, date.split('-').map(function (x, i) { return i === 1 ? x - 1 : +x; }));
    return Math.round((b - a) / 864e5);
  };

  K.navUrl = function (key) { var p = T.places[key]; return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.q || p.n); };
  K.mapUrl = function (key) { var p = T.places[key]; return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.q || p.n); };
  K.telUrl = function (t) { return 'tel:' + t.replace(/[^\d+]/g, ''); };

  /* 天氣：Open-Meteo，結果暫存在手機 3 小時；預報只到 16 天內 */
  var WMO = { 0: '☀️ 晴', 1: '🌤 晴時多雲', 2: '⛅ 多雲', 3: '☁️ 陰', 45: '🌫 霧', 48: '🌫 霧', 51: '🌦 毛毛雨', 53: '🌦 毛毛雨', 55: '🌦 毛毛雨', 61: '🌧 小雨', 63: '🌧 雨', 65: '🌧 大雨', 80: '🌦 陣雨', 81: '🌧 陣雨', 82: '⛈ 大陣雨', 95: '⛈ 雷雨', 96: '⛈ 雷雨', 99: '⛈ 雷雨' };
  K.weather = function (day, cb) {
    var loc = T.wx[day.wx], ahead = K.daysTo(day.d, true);
    if (ahead > 15) { cb({ note: '出發前兩週才有預報（' + loc.n + '）' }); return; }
    if (ahead < 0) { cb(null); return; }
    var key = T.key + '-wx-' + day.d + '-' + day.wx, hit = K.store.json(key, null);
    if (hit && Date.now() - hit.at < 3 * 3600e3) { cb(hit); return; }
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + loc.lat + '&longitude=' + loc.lon +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=' + encodeURIComponent(T.tz) + '&start_date=' + day.d + '&end_date=' + day.d;
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var d = j.daily; if (!d || !d.time || !d.time.length) throw 0;
      var o = { at: Date.now(), loc: loc.n, w: WMO[d.weather_code[0]] || '天氣代碼 ' + d.weather_code[0], hi: Math.round(d.temperature_2m_max[0]), lo: Math.round(d.temperature_2m_min[0]), pop: d.precipitation_probability_max[0], wind: Math.round(d.wind_speed_10m_max[0]) };
      K.store.set(key, JSON.stringify(o)); cb(o);
    }).catch(function () { cb(hit || { note: '天氣暫時抓不到（' + loc.n + '），晚點再看' }); });
  };
  /* 購物清單（企劃書與 App 共用）：勾選存在 <key>-state 的 shop，兩頁同一個瀏覽器會同步 */
  var SK = T.key + '-state';
  K.shopState = function () { return K.store.json(SK, {}).shop || {}; };
  K.shopSet = function (id, on) {
    var st = K.store.json(SK, {}); st.shop = st.shop || {};
    if (on) st.shop[id] = 1; else delete st.shop[id];
    K.store.set(SK, JSON.stringify(st)); return st.shop;
  };
  K.shopLeft = function (k, st) { var g = T.shop.filter(function (x) { return x.k === k; })[0], n = g.items.filter(function (x) { return !st[x.id]; }).length; return n ? '剩 ' + n + ' 項' : '買齊了'; };
  /* 行程時間點上的購物按鈕 */
  K.shopLinks = function (it, cls, st) {
    return (it.shop || []).map(function (k) {
      var g = T.shop.filter(function (x) { return x.k === k; })[0];
      return '<a class="' + cls + '" href="#shop-' + k + '">🛒 ' + K.esc(g.s) + '（<span data-left="' + k + '">' + K.shopLeft(k, st) + '</span>）</a>';
    }).join('');
  };
  /* 清單本體：每個店家一區，附上會經過的行程時間 */
  K.shopHtml = function (st) {
    return T.shop.map(function (g) {
      var at = [];
      T.days.forEach(function (d) { d.items.forEach(function (it) { if ((it.shop || []).indexOf(g.k) >= 0) at.push('<a href="#' + it.id + '" data-go="' + it.id + '">' + K.esc(d.label) + ' ' + K.esc(it.t) + '</a>'); }); });
      return '<section class="shop-g" id="shop-' + g.k + '"><h3>' + K.esc(g.g) + '</h3><p class="shop-w">' + K.esc(g.w) + '</p>' +
        (at.length ? '<p class="shop-at">↩ 看行程：' + at.join('') + '</p>' : '') +
        g.items.map(function (x) {
          var ok = !!st[x.id];
          return '<label class="' + (ok ? 'ok' : '') + '"><input type="checkbox" data-sh="' + x.id + '"' + (ok ? ' checked' : '') + '><span>' + (x.who ? '<em>' + K.esc(x.who) + '</em>' : '') + K.esc(x.n) + '<i>' + K.esc(x.d) + '</i>' + (x.img ? '<img src="' + K.esc(x.img) + '" alt="' + K.esc(x.n) + ' 包裝" width="130" height="137">' : '') + '</span></label>';
        }).join('') + '</section>';
    }).join('');
  };
  /* 依最新勾選狀態更新畫面上的框框與按鈕數字 */
  K.shopPaint = function (st) {
    document.querySelectorAll('[data-sh]').forEach(function (c) { c.checked = !!st[c.dataset.sh]; c.parentNode.classList.toggle('ok', c.checked); });
    document.querySelectorAll('[data-left]').forEach(function (e) { e.textContent = K.shopLeft(e.dataset.left, st); });
  };

  K.wxText = function (o) {
    if (!o) return '';
    if (o.note) return o.note;
    var t = new Date(o.at);
    return o.loc + '　' + o.w + '　' + o.lo + '–' + o.hi + '°C' + (o.pop != null ? '　降雨 ' + o.pop + '%' : '') + (o.wind ? '　風 ' + o.wind + ' km/h' : '') +
      '<small>Open-Meteo・' + (t.getMonth() + 1) + '/' + t.getDate() + ' ' + K.hm(t.getHours() * 60 + t.getMinutes()) + ' 更新</small>';
  };

  /* 短欄位的名稱與順序（App 與企劃書共用） */
  K.FIELDS = [['go', '怎麼去'], ['pay', '付款'], ['card', '刷卡'], ['kid', '小魚乾'], ['book', '預約']];
  /* 剩餘刷卡額度（App 與企劃書共用） */
  K.quotaHtml = function (q) {
    var n = function (x) { return Math.round(x).toLocaleString('en-US'); };
    return q.items.map(function (x) {
      var out = x.left <= 0, p = Math.max(0, Math.min(100, x.left / x.max * 100));
      var v = out ? '用完了' : x.unit ? '剩 ' + x.left + ' ' + x.unit : 'NT$' + n(x.left) + '<small>約 ¥' + n(Math.floor(x.left / q.rate / 100) * 100) + '</small>';
      return '<div class="qt' + (out ? ' out' : p <= 20 ? ' low' : '') + '"><div class="qt-h"><span><b>' + K.esc(x.c) + '</b>' + K.esc(x.w) + '</span><strong>' + v + '</strong></div>' +
        '<div class="qt-b"><i style="width:' + p + '%"></i></div>' + (p <= 50 ? '<p>用完後：' + K.esc(x.next) + '</p>' : '') + '</div>';
    }).join('');
  };
  // 待辦：未完成依 at（日期）排，同一天重要的在前；已完成依完成日排
  /* 文件清單與急用電話（App 與企劃書共用）；date 有給就把當天會用到的排最前面 */
  K.docsHtml = function (date, btn) {
    var T = window.TRIP, a = (T.docs || []).slice(), hot = function (x) { return date && x.d.length < 7 && x.d.indexOf(date) >= 0; };
    a = a.filter(hot).concat(a.filter(function (x) { return !hot(x); }));
    return a.map(function (x) { return '<a class="doc' + (hot(x) ? ' hot' : '') + '" href="' + K.esc(x.u) + '" target="_blank" rel="noopener"><b>' + (hot(x) ? '<em>今天</em>' : '') + K.esc(x.n) + '</b><small>' + K.esc(x.w) + '</small></a>'; }).join('');
  };
  K.sosHtml = function () {
    return (window.TRIP.sos || []).map(function (x) { return '<a class="doc" href="' + K.telUrl(/^0/.test(x.t) ? '+81' + x.t.slice(1) : x.t) + '"><b>' + K.esc(x.n) + '</b><span class="tel">' + K.esc(x.t) + '</span><small>' + K.esc(x.w) + '</small></a>'; }).join('');
  };
  K.LV = { high: '重要', mid: '一般', low: '有空再做' };
  // 有 day 的待辦只在那一天才顯示（date 不給就全部顯示）
  K.todos = function (list, date) {
    var rank = { high: 0, mid: 1, low: 2 }, open = [], done = [];
    list.forEach(function (x) { if (date && !x.done && x.day && x.day !== date) return; (x.done ? done : open).push(x); });
    open.sort(function (a, b) { return (a.at || '9999') < (b.at || '9999') ? -1 : (a.at || '9999') > (b.at || '9999') ? 1 : (a.lv in rank ? rank[a.lv] : 1) - (b.lv in rank ? rank[b.lv] : 1); });
    done.sort(function (a, b) { return a.done < b.done ? -1 : a.done > b.done ? 1 : 0; });
    return { open: open, done: done };
  };
})();
