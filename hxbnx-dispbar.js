/*!
 * hxbnx-dispbar.js —— 课件「字号 / 亮度」浮条（独立外部脚本）
 * ------------------------------------------------------------------
 * 用法：<script src="../hxbnx-dispbar.js"></script>
 *       放在 hxbnx-handwrite.js **之前**（本脚本会建 #uiBar，
 *       手写脚本检测到 #uiBar 就不再重复造自己那条）。
 *
 * 字号：四档 标准100% / 大118% / 特大136% / 超大155%
 *   ★ 2026-12-07 二次修正（强哥反馈「点了一点没变」）：
 *     ① 原倍率 1.08/1.16 太保守 —— 16px→17.28px 只差 1.3px，
 *        投屏上肉眼根本看不出，用户以为功能坏了。现改为 1.18/1.36/1.55。
 *     ② 增加「生效自检」：点完之后量一批文字元素的实际高度，
 *        若和标准档几乎没差别，说明改的变量没被页面用上，
 *        立刻自动降级到整体缩放（body zoom）——保证一定看得见变化。
 *     ③ 按钮上直接显示百分比，能一眼看出当前是哪一档。
 *
 * 探测顺序（决定改哪里）：
 *   ① zs   页面用 font-size:calc(NNpx*var(--zs,1))  → 改 --zs
 *   ② fs   页面用 --fs-body:18px 这套变量          → 按倍率重写每个 --fs-*
 *   ③ zoom 字号全写死 px，改变量无效              → 给 body 加 zoom
 *
 * 亮度：给 <html> 加 brightness 滤镜（100% 不处理），同时写 --lum 变量。
 * 两个值都记在 localStorage，各讲次共用。
 */
(function () {
  'use strict';
  if (window.__hxbnxDispbar) return;
  window.__hxbnxDispbar = true;

  var FS   = [1, 1.18, 1.36, 1.55];
  var FS_N = ['标准', '大', '特大', '超大'];
  var LU   = [100, 92, 85, 78, 110];
  var K_FS = 'hxbnx_zs_i', K_LU = 'hxbnx_lum2';

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) { return null; }
  }

  var iFs = 0, iLu = 0;
  var a = parseInt(ls(K_FS), 10); if (a >= 0 && a < FS.length) iFs = a;
  var b = parseInt(ls(K_LU), 10); if (b >= 0 && b < LU.length) iLu = b;

  var root = document.documentElement;
  var mode = 'zoom';        // zs / fs / zoom（探测得到的首选方式）
  var useZoom = false;      // 变量方式实测无效 → 强制走整体缩放
  var rootVars = {};        // :root 里声明的变量（fs 模式要用）
  var styleEl = null;       // fs 模式注入的覆盖样式
  var probes = [];          // 自检取样元素
  var baseFonts = [];       // 标准档时这批元素的字号（基准）

  /* ---------- 判断字号策略 ---------- */
  function readCss() {
    var out = '', ss = document.querySelectorAll('style');
    for (var i = 0; i < ss.length; i++) out += (ss[i].textContent || '') + '\n';
    // 外部样式表拿不到 textContent，但 30 讲/67 讲的变量都写在内联 style 里
    return out;
  }

  function readRootVars(css) {
    var map = {}, re = /:root\s*\{([^}]*)\}/g, m;
    while ((m = re.exec(css))) {
      var body = m[1];
      var r2 = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+)/g, mm;
      while ((mm = r2.exec(body))) map[mm[1]] = String(mm[2]).trim();
    }
    return map;
  }

  function resolveMode() {
    var css = readCss();
    rootVars = readRootVars(css);
    // ① --zs 真的被 font-size 用到（font-size:calc(19px * var(--zs,1))）
    if (/font-size\s*:[^;}]*var\(\s*--zs/i.test(css)) return 'zs';
    // ② --fs-xx: 18px 这一套（67 讲老课件）
    for (var k in rootVars) {
      if (k.indexOf('--fs-') === 0 && /^\d+(\.\d+)?px$/.test(rootVars[k])) return 'fs';
    }
    // ③ 都不是 → 整体缩放
    return 'zoom';
  }

  /* ---------- 自检：量一批文字元素的实际高度 ---------- */
  function pickProbes() {
    var out = [], all = document.querySelectorAll('body *');
    for (var i = 0; i < all.length && out.length < 12; i++) {
      var e = all[i];
      if (e.children.length) continue;                     // 只看叶子
      if (e.id === 'uiBar' || (e.closest && e.closest('#uiBar'))) continue;
      var t = (e.textContent || '').trim();
      if (t.length < 2) continue;
      var r = e.getBoundingClientRect();
      if (r.height < 4) continue;
      out.push(e);
    }
    return out;
  }

  function probeFonts() {
    var out = [];
    for (var i = 0; i < probes.length; i++) {
      out.push(parseFloat(getComputedStyle(probes[i]).fontSize) || 0);
    }
    return out;
  }

  /* ---------- DOM ---------- */
  var css = ''
    + '#uiBar{position:fixed;left:14px;bottom:14px;z-index:99999;display:flex;gap:6px;'
    + '  opacity:.45;transition:opacity .18s;user-select:none;'
    + '  font-family:"PingFang SC","Microsoft YaHei",sans-serif}'
    + '#uiBar:hover,#uiBar.touched{opacity:1}'
    + '#uiBar button{height:30px;padding:0 11px;border:1px solid rgba(255,255,255,.16);'
    + '  border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.3);background:rgba(18,26,20,.9);color:#dbe6d8;font-size:13px;'
    + '  line-height:1;cursor:pointer;font-family:inherit;display:flex;align-items:center;gap:5px;'
    + '  backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);transition:border-color .15s,color .15s}'
    + '#uiBar button b{font-weight:700;font-size:12px;opacity:.85}'
    + '#uiBar button:hover{border-color:#9ccb8c;color:#fff}'
    + '#uiBar button:active{transform:translateY(1px)}'
    + '@media print{#uiBar{display:none!important}}';

  function buildBar() {
    var st = document.createElement('style');
    st.id = 'hxbnx-dispbar-style';
    st.textContent = css;
    (document.head || root).appendChild(st);

    var bar = document.createElement('div');
    bar.id = 'uiBar';
    /* 挂在 documentElement（body 之外）：整体缩放给 body 加 zoom 时，
       控制条本身不被一起放大，也永远压在内容之上 */
    (document.documentElement || document.body).appendChild(bar);

    function mk() {
      var el = document.createElement('button');
      el.type = 'button';
      bar.appendChild(el);
      return el;
    }
    var fsBtn = mk(); fsBtn.id = 'fsBtn';
    var luBtn = mk(); luBtn.id = 'lumBtn';

    // 触屏：hover 失效，点完亮 2 秒
    function flash() {
      bar.classList.add('touched');
      clearTimeout(bar.__t);
      bar.__t = setTimeout(function () { bar.classList.remove('touched'); }, 2000);
    }
    var lastTouch = 0;
    function bind(el, fn) {
      el.addEventListener('click', function () {
        if (Date.now() - lastTouch < 600) return;
        fn(); flash();
      });
      el.addEventListener('touchstart', function (e) {
        lastTouch = Date.now(); e.preventDefault(); fn(); flash();
      }, { passive: false });
    }

    bind(fsBtn, function () {
      iFs = (iFs + 1) % FS.length;
      ls(K_FS, iFs); apply();
    });
    bind(luBtn, function () {
      iLu = (iLu + 1) % LU.length;
      ls(K_LU, iLu); apply();
    });

    return { fsBtn: fsBtn, luBtn: luBtn };
  }

  var ui = null;

  /* ---------- 清掉所有字号痕迹 ---------- */
  function clearFont() {
    root.style.setProperty('--zs', '1');
    root.style.fontSize = '';
    if (document.body) document.body.style.zoom = '';
    if (styleEl) styleEl.textContent = '';
  }

  /* ---------- 应用 ---------- */
  function apply() {
    if (!ui) return;
    var mul = FS[iFs];

    // ---- ① 先把上一档的效果清干净，回到标准档 ----
    clearFont();

    // ---- ② 按探测到的体系设值 ----
    if (mode === 'zs' && !useZoom) {
      root.style.setProperty('--zs', String(mul));
    } else if (mode === 'fs' && !useZoom) {
      var out = ':root{';
      for (var k in rootVars) {
        var v = rootVars[k];
        if (k.indexOf('--fs-') === 0 && /^\d+(\.\d+)?px$/.test(v)) {
          out += k + ':' + (parseFloat(v) * mul).toFixed(2) + 'px;';
        } else {
          out += k + ':' + v + ';';
        }
      }
      out += '}';
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'hxbnx-dispbar-zs';
        (document.head || root).appendChild(styleEl);
      }
      styleEl.textContent = out;
    }

    // ---- ③ 自检：这次改动到底让多少元素真变大了？ ----
    // 判据用「变化元素占比」而不是「总高度」——因为只要标题变了高度就会涨，
    // 会把「正文全被 !important 锁死」的坏情况掩盖过去。
    // 变量模式改的是 computed font-size，整体缩放（zoom）不改，所以此法只用于变量模式。
    if (iFs > 0 && baseFonts.length && mode !== 'zoom' && !useZoom) {
      var now = probeFonts(), ch = 0;
      for (var j = 0; j < now.length; j++) {
        if (Math.abs(now[j] - baseFonts[j]) > 0.3) ch++;
      }
      if (ch / now.length < 0.5) {
        // 改了变量但一半以上的内容没反应（如字号被 !important 锁死 / 用了别处写死的 px）
        // → 永久降级为整体缩放，保证一定看得见变化
        useZoom = true;
        window.__hxbnxDispMode = 'zoom';
        try {
          console.log('[hxbnx] 变量只影响 ' + ch + '/' + now.length +
            ' 处，覆盖面不足，已自动切换为整体缩放');
        } catch (e) {}
      }
    }

    // ---- ④ 整体缩放（探测就是 zoom，或变量方式实测无效） ----
    // 注意：这里**不再**设 --zs。整体缩放已经放大过一遍，
    // 若页面其实偷偷用了 --zs，两边叠加会变成 1.55×1.55≈2.4 倍，过头。
    if (mode === 'zoom' || useZoom) {
      if (document.body) {
        document.body.style.zoom = (iFs === 0 || mul === 1) ? '' : String(mul);
      }
    }

    // ---- 亮度 ----
    var v = LU[iLu];
    root.style.filter = v === 100 ? '' : 'brightness(' + (v / 100) + ')';
    root.style.setProperty('--lum', String(v / 100));

    // ---- 按钮文字 ----
    ui.fsBtn.innerHTML = '<b>Aa</b> ' + FS_N[iFs] + ' ' + Math.round(mul * 100) + '%';
    ui.luBtn.innerHTML = '<b>☀</b> ' + v + '%';
    var howName = (mode === 'zoom' || useZoom) ? '整体缩放'
      : mode === 'zs' ? '--zs 变量' : '--fs-* 变量';
    ui.fsBtn.title = '字号：' + FS_N.map(function (n, j) {
      return n + ' ' + Math.round(FS[j] * 100) + '%';
    }).join(' / ') + '（循环切换，自动记住）· 当前方式：' + howName;
    ui.luBtn.title = '亮度：100% → 92% → 85% → 78% → 110%，循环（自动记住）';

    // 通知手写脚本：字号变了，笔迹按锚点跟随重排（v7 起支持）
    try { window.dispatchEvent(new Event('hxbnx-fontsize')); } catch (e) {}
  }

  /* ---------- 启动 ---------- */
  function init() {
    // 已有控制条（课件自带，或 handwrite 抢跑建的 #fsBtn）→ 不重复造，避免两条打架
    // #fsBtn 重复最坑：点击会落到手写脚本那条，表现就是「点了只变一点点」
    if (document.getElementById('uiBar') || document.getElementById('fsBtn')) {
      try { console.log('[hxbnx] 已有控制条，字号/亮度条让路'); } catch (e) {}
      return;
    }

    mode = resolveMode();
    window.__hxbnxDispMode = mode;
    ui = buildBar();

    // 量基准：先回到标准档量一次，再应用记住的档位
    probes = pickProbes();
    clearFont();
    baseFonts = probeFonts();

    apply();

    try {
      console.log('[hxbnx] 字号/亮度条已加载（' + mode + ' 模式，取样 ' + probes.length + ' 个元素）');
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
