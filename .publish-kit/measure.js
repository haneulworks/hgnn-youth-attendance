/*
 * publish-kit 측정 스크립트
 *
 * 사용법 (브라우저의 JavaScript 실행 도구에서, 검수할 사이트와 같은 주소의 탭에서):
 *   1) 이 파일 내용을 그대로 실행한다            → "publish-kit measure ready"
 *   2) kitMeasureAt('/about.html', 768, ['.l-header', '.c-section-title__heading'])
 *                                                  → "started"
 *   3) 1초쯤 뒤 JSON.stringify(window.__kitResult) → 결과 (status가 'loading'이면 조금 뒤 다시)
 *
 * kitMeasureAt은 지정한 폭의 iframe 안에 페이지를 열어 잰다. 창 크기를 바꾸는 방식과 달리
 * 미디어쿼리가 정확히 그 폭으로 적용된다. iframe은 같은 출처(같은 호스트·포트)여야 한다.
 * 여러 폭을 한 번에: kitMeasureWidths(url, [360, 767, 768], selectors) → window.__kitResults
 */
(function () {
  function toHex(value) {
    if (!value) return value;
    return value.replace(/rgba?\(([^)]+)\)/g, function (_, inner) {
      var p = inner.split(/[ ,/]+/).filter(Boolean).map(function (s) { return s.trim(); });
      var h = function (n) { return Math.round(Number(n)).toString(16).padStart(2, '0'); };
      var hex = '#' + h(p[0]) + h(p[1]) + h(p[2]);
      if (p.length > 3) {
        var a = p[3].indexOf('%') > -1 ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
        if (a < 1) hex += h(a * 255);
      }
      return hex.toUpperCase();
    });
  }

  function round(n) { return Math.round(n * 100) / 100; }

  function baseOf(el) {
    var b = el.parentElement && el.parentElement.closest('[data-kit-base], .l-container, section, header, footer, main');
    return b || el.ownerDocument.body;
  }

  function hasOwnText(el) {
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.textContent.trim()) return true;
    }
    return false;
  }

  function measureEl(el, win) {
    var cs = win.getComputedStyle(el);
    var r = el.getBoundingClientRect();
    var base = baseOf(el);
    var br = base.getBoundingClientRect();
    var out = {
      tag: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''),
      base: base.tagName.toLowerCase() + (base.className && typeof base.className === 'string' ? '.' + base.className.trim().split(/\s+/)[0] : ''),
      x: round(r.left - br.left),
      y: round(r.top - br.top),
      width: round(r.width),
      height: round(r.height),
      color: toHex(cs.color),
      backgroundColor: toHex(cs.backgroundColor),
      backgroundImage: cs.backgroundImage !== 'none' ? cs.backgroundImage.slice(0, 120) : 'none',
      borderColor: [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor].map(toHex).join(' '),
      borderWidth: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].join(' '),
      borderRadius: cs.borderRadius,
      padding: cs.padding,
      margin: cs.margin,
      gap: cs.rowGap + ' ' + cs.columnGap,
      boxShadow: toHex(cs.boxShadow),
      opacity: cs.opacity,
      display: cs.display,
      position: cs.position
    };
    if (hasOwnText(el) || /^(H[1-6]|P|SPAN|A|BUTTON|LABEL|LI|TIME|STRONG|EM)$/.test(el.tagName)) {
      out.fontFamily = cs.fontFamily.split(',')[0].replace(/["']/g, '');
      out.fontSize = cs.fontSize;
      out.fontWeight = cs.fontWeight;
      out.lineHeight = cs.lineHeight;
      out.lineHeightRatio = cs.lineHeight === 'normal' ? 'normal' : round(parseFloat(cs.lineHeight) / parseFloat(cs.fontSize));
      out.letterSpacing = cs.letterSpacing;
      out.letterSpacingEm = cs.letterSpacing === 'normal' ? 0 : round(parseFloat(cs.letterSpacing) / parseFloat(cs.fontSize) * 1000) / 1000;
      out.textAlign = cs.textAlign;
      out.lines = cs.lineHeight === 'normal' ? null : Math.round(r.height / parseFloat(cs.lineHeight));
    }
    var problems = [];
    if (el.scrollWidth > el.clientWidth + 1 && /hidden|clip/.test(cs.overflowX)) problems.push('가로 잘림 가능');
    if (el.scrollHeight > el.clientHeight + 1 && /hidden|clip/.test(cs.overflowY)) problems.push('세로 잘림 가능');
    var docW = el.ownerDocument.documentElement.clientWidth;
    if (r.right > docW + 1 && cs.position !== 'fixed') problems.push('화면 오른쪽 밖으로 넘침 (' + round(r.right - docW) + 'px)');
    if (r.left < -1 && cs.position !== 'fixed') problems.push('화면 왼쪽 밖으로 넘침');
    if (problems.length) out.problems = problems;
    return out;
  }

  window.kitMeasure = function (selectors, doc, win) {
    doc = doc || document;
    win = win || window;
    var result = {};
    selectors.forEach(function (sel) {
      var list = [];
      try {
        var nodes = doc.querySelectorAll(sel);
        for (var i = 0; i < nodes.length && i < 20; i++) list.push(measureEl(nodes[i], win));
        if (nodes.length > 20) list.push({ note: '처음 20개만 측정 (전체 ' + nodes.length + '개)' });
        if (!nodes.length) list.push({ note: '요소 없음' });
      } catch (e) {
        list.push({ note: '선택자 오류: ' + e.message });
      }
      result[sel] = list;
    });
    return result;
  };

  window.kitOverlaps = function (selector, doc) {
    doc = doc || document;
    var els = Array.prototype.slice.call(doc.querySelectorAll(selector || 'section > *, .l-container > *'));
    var hits = [];
    for (var i = 0; i < els.length; i++) {
      for (var j = i + 1; j < els.length; j++) {
        if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
        if (els[i].parentElement !== els[j].parentElement) continue;
        var a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
        if (!a.width || !b.width) continue;
        var ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        var oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1 && oy > 1) hits.push({ a: els[i].className || els[i].tagName, b: els[j].className || els[j].tagName, overlap: round(ox) + 'x' + round(oy) });
      }
    }
    return hits;
  };

  function openFrame(url, width, height, done) {
    var f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;left:0;top:0;width:' + width + 'px;height:' + (height || 1000) + 'px;border:0;visibility:hidden;z-index:-1;pointer-events:none;';
    f.onload = function () {
      var d = f.contentDocument, w = f.contentWindow;
      var ready = d.fonts && d.fonts.ready ? d.fonts.ready : Promise.resolve();
      ready.then(function () {
        setTimeout(function () { done(f, d, w); }, 500);
      });
    };
    f.src = url;
    document.body.appendChild(f);
  }

  window.kitMeasureAt = function (url, width, selectors, height) {
    window.__kitResult = { status: 'loading', url: url, width: width };
    openFrame(url, width, height, function (f, d, w) {
      try {
        window.__kitResult = {
          status: 'done',
          url: url,
          width: width,
          viewportWidth: w.innerWidth,
          contentWidth: d.documentElement.clientWidth,
          pageOverflowX: d.documentElement.scrollWidth > d.documentElement.clientWidth ? (d.documentElement.scrollWidth - d.documentElement.clientWidth) + 'px 넘침' : false,
          overlaps: window.kitOverlaps(null, d),
          items: window.kitMeasure(selectors, d, w)
        };
      } catch (e) {
        window.__kitResult = { status: 'error', message: String(e) };
      }
      f.remove();
    });
    return 'started';
  };

  window.kitMeasureWidths = function (url, widths, selectors, height) {
    window.__kitResults = { status: 'loading', done: 0, total: widths.length, byWidth: {} };
    var i = 0;
    (function next() {
      if (i >= widths.length) { window.__kitResults.status = 'done'; return; }
      var width = widths[i++];
      openFrame(url, width, height, function (f, d, w) {
        try {
          window.__kitResults.byWidth[width] = {
            viewportWidth: w.innerWidth,
            pageOverflowX: d.documentElement.scrollWidth > d.documentElement.clientWidth ? (d.documentElement.scrollWidth - d.documentElement.clientWidth) + 'px 넘침' : false,
            overlaps: window.kitOverlaps(null, d),
            items: window.kitMeasure(selectors, d, w)
          };
        } catch (e) {
          window.__kitResults.byWidth[width] = { error: String(e) };
        }
        f.remove();
        window.__kitResults.done++;
        next();
      });
    })();
    return 'started';
  };

  /*
   * 화면 구간 검수 (피그마 없이도 동작)
   * kitSweep(url, selectors, { from: 320, to: 1920, step: 40, breakpoints: [768, 1024, 1440], extra: [...] })
   * 폭을 촘촘히 돌며 같은 요소의 값을 재고, 이웃한 두 폭 사이에서
   *   - 튐: 값이 크게 바뀜 (브레이크포인트 경계가 아닌 곳이면 '구간 안 튐', 경계면 '경계 변화')
   *   - 역전: 화면이 넓어지는데 글자 크기·여백·폭이 줄어듦
   *   - 넘침·겹침·잘림
   * 을 표시한다. 결과는 window.__kitSweep (status가 'done'이 될 때까지 다시 읽는다).
   */
  window.kitSweep = function (url, selectors, opts) {
    opts = opts || {};
    var from = opts.from || 320, to = opts.to || 1920, step = opts.step || 40;
    var bps = opts.breakpoints || [768, 1024, 1440];
    var set = {};
    for (var w = from; w <= to; w += step) set[w] = 1;
    set[to] = 1;
    bps.forEach(function (b) { set[b] = 1; set[b - 1] = 1; });
    (opts.extra || []).forEach(function (x) { set[x] = 1; });
    var widths = Object.keys(set).map(Number).filter(function (x) { return x >= from && x <= to; }).sort(function (a, b) { return a - b; });
    var PROPS = ['width', 'height', 'x', 'fontSize', 'lineHeight', 'paddingLeft', 'paddingTop', 'gap'];
    var GROW = { fontSize: 1, paddingLeft: 1, paddingTop: 1, gap: 1, lineHeight: 1 };
    var series = {};
    var pageIssues = [];
    window.__kitSweep = { status: 'loading', done: 0, total: widths.length };

    function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }

    var i = 0;
    (function next() {
      if (i >= widths.length) return finish();
      var width = widths[i++];
      openFrame(url, width, opts.height, function (f, d, win) {
        try {
          var de = d.documentElement;
          if (de.scrollWidth > de.clientWidth + 1) pageIssues.push({ width: width, issue: '가로 넘침', value: (de.scrollWidth - de.clientWidth) + 'px' });
          var ov = window.kitOverlaps(null, d);
          if (ov.length) pageIssues.push({ width: width, issue: '겹침', value: ov.slice(0, 3) });
          selectors.forEach(function (sel) {
            var el = d.querySelector(sel);
            series[sel] = series[sel] || [];
            if (!el) { series[sel].push({ width: width, missing: true }); return; }
            var cs = win.getComputedStyle(el), r = el.getBoundingClientRect();
            var base = baseOf(el).getBoundingClientRect();
            var row = {
              width: width,
              hidden: cs.display === 'none' || cs.visibility === 'hidden',
              values: {
                width: round(r.width), height: round(r.height), x: round(r.left - base.left),
                fontSize: num(cs.fontSize), lineHeight: num(cs.lineHeight),
                paddingLeft: num(cs.paddingLeft), paddingTop: num(cs.paddingTop), gap: num(cs.columnGap)
              },
              problems: measureEl(el, win).problems || []
            };
            series[sel].push(row);
          });
        } catch (e) {
          pageIssues.push({ width: width, issue: '측정 오류', value: String(e) });
        }
        f.remove();
        window.__kitSweep.done++;
        next();
      });
    })();

    function crossesBp(a, b) { return bps.some(function (bp) { return a < bp && b >= bp; }); }

    function finish() {
      var findings = [];
      var MIN_JUMP = { fontSize: 1.5, lineHeight: 2 };
      Object.keys(series).forEach(function (sel) {
        var rows = series[sel];
        rows.forEach(function (r) { (r.problems || []).forEach(function (p) { findings.push({ selector: sel, type: '깨짐', width: r.width, detail: p }); }); });
        for (var k = 1; k < rows.length; k++) {
          var a = rows[k - 1], b = rows[k];
          if (a.missing || b.missing) { if (a.missing !== b.missing) findings.push({ selector: sel, type: crossesBp(a.width, b.width) ? '경계 변화' : '구간 안 튐', between: [a.width, b.width], detail: a.missing ? '요소 생김' : '요소 없어짐' }); continue; }
          if (a.hidden !== b.hidden) { findings.push({ selector: sel, type: crossesBp(a.width, b.width) ? '경계 변화' : '구간 안 튐', between: [a.width, b.width], detail: b.hidden ? '숨겨짐' : '보이기 시작' }); continue; }
        }
        // 속성별로, 이웃 구간의 변화율과 비교해 갑자기 꺾이는 곳을 찾는다 (유동 폭은 일정하게 변하므로 걸리지 않음)
        PROPS.forEach(function (p) {
          var pts = rows.filter(function (r) { return !r.missing && !r.hidden && r.values[p] != null; })
            .map(function (r) { return { w: r.width, v: r.values[p] }; });
          var rate = [];
          for (var k = 1; k < pts.length; k++) rate.push((pts[k].v - pts[k - 1].v) / (pts[k].w - pts[k - 1].w));
          for (var k = 1; k < pts.length; k++) {
            var a = pts[k - 1], b = pts[k];
            var diff = b.v - a.v, gap = b.w - a.w;
            if (Math.abs(diff) < 1) continue;
            var atBp = crossesBp(a.w, b.w);
            var near = [];
            if (k - 2 >= 0) near.push(rate[k - 2]);
            if (k < rate.length) near.push(rate[k]);
            var baseRate = near.length ? near.reduce(function (s, x) { return s + x; }, 0) / near.length : 0;
            var excess = Math.abs(diff - baseRate * gap);
            var limit = Math.max(MIN_JUMP[p] || 8, Math.abs(a.v) * 0.15);
            if (GROW[p] && diff <= -1) {
              findings.push({ selector: sel, type: atBp ? '경계 역전' : '역전', prop: p, between: [a.w, b.w], from: a.v, to: b.v, detail: '화면이 넓어지는데 값이 줄어듦' });
            } else if (excess > limit) {
              findings.push({ selector: sel, type: atBp ? '경계 변화' : '구간 안 튐', prop: p, between: [a.w, b.w], from: a.v, to: b.v });
            }
          }
        });
      });
      var severity = { '구간 안 튐': 0, '역전': 0, '깨짐': 0, '나타남/사라짐': 1, '경계 역전': 1, '경계 변화': 2 };
      findings.sort(function (x, y) { return (severity[x.type] || 0) - (severity[y.type] || 0); });
      window.__kitSweep = {
        status: 'done',
        url: url,
        widths: widths,
        pageIssues: pageIssues,
        findings: findings,
        note: '경계 변화는 브레이크포인트에서 의도한 변화일 수 있음. 구간 안 튐·역전·깨짐을 먼저 본다.',
        series: opts.withSeries ? series : undefined
      };
    }
    return 'started (' + widths.length + '개 폭)';
  };

  return 'publish-kit measure ready';
})();
