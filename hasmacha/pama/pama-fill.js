/* pama-fill.js - fills the Pama Mortgages power-of-attorney form (pensya.info/hasmacha/pama/)
   The template (/hasmacha/forms/pama.pdf) already holds the advisor's details, signature and the
   "signed remotely" clarification on page 3. Coordinates: PDF points from the TOP of the page. */
(function (root) {
  'use strict';
  var MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

  function dateValues(d) {
    d = d || new Date();
    var dd = d.getDate(), mm = d.getMonth() + 1, yy = d.getFullYear();
    return { day: String(dd), month: MONTHS[mm - 1], year: String(yy), full: dd + '/' + mm + '/' + yy };
  }

  /* minimal bidi: logical -> visual for a single line (RTL paragraph) */
  var RTL = /[֐-׿]/;
  var NEUTRAL = /[\s.,:;\-–'"״׳()\/]/;
  function visual(s) {
    s = String(s || '').trim();
    if (!RTL.test(s)) return s;                       // pure LTR (email, digits)
    var types = s.split('').map(function (ch) { return RTL.test(ch) ? 'R' : (NEUTRAL.test(ch) ? 'N' : 'L'); });
    // a neutral is LTR only when it sits between two LTR characters (e.g. "054-123")
    types = types.map(function (t, i) {
      if (t !== 'N') return t;
      var a = i - 1; while (a >= 0 && types[a] === 'N') a--;
      var b = i + 1; while (b < types.length && types[b] === 'N') b++;
      return (a >= 0 && types[a] === 'L' && b < types.length && types[b] === 'L') ? 'L' : 'R';
    });
    var runs = [], cur = null;
    for (var i = 0; i < s.length; i++) {
      if (!cur || cur.t !== types[i]) { cur = { t: types[i], s: '' }; runs.push(cur); }
      cur.s += s[i];
    }
    // neutrals at the edge of an LTR run belong to the RTL paragraph
    runs.forEach(function (r) {
      if (r.t === 'L') { var m = r.s.match(/^(\s*)(.*?)(\s*)$/); r.pre = m[1]; r.core = m[2]; r.post = m[3]; }
    });
    var mirror = { '(': ')', ')': '(' };
    var vis = runs.reverse().map(function (r) {
      if (r.t === 'R') return r.s.split('').reverse().map(function (c) { return mirror[c] || c; }).join('');
      return r.post.split('').reverse().join('') + r.core + r.pre.split('').reverse().join('');
    }).join('');
    // fontkit lays out Hebrew text right-to-left by itself (it reverses the whole run),
    // so hand it the reverse of the visual order.
    return vis.split('').reverse().join('');
  }


  // [page, key, x0, x1, top, size]
  var SPEC = [
    [1, 'b1.name', 393, 491, 121.9], [1, 'b1.id', 236, 335, 121.9],
    [1, 'b2.name', 96, 194, 121.9], [1, 'b2.id', 461, 560, 138.1],
    [2, 'date', 412, 483, 535.5], [2, 'b1.name', 265, 345, 535.5], [2, 'b1.sig', 118, 207, 535.5],
    [2, 'b2date', 412, 483, 614.5], [2, 'b2.name', 265, 345, 614.5], [2, 'b2.sig', 118, 207, 614.5],
    [3, 'date', 470, 536, 214], [3, 'b1.name', 95, 189, 214], [3, 'b1.id', 466, 560, 225.7],
    [3, 'b2.name', 313, 407, 225.7], [3, 'b2.id', 166, 259, 225.7], [3, 'date', 121, 200, 275]
  ];

  async function fill(templateBytes, data, fontBytes) {
    var L = root.PDFLib, doc = await L.PDFDocument.load(templateBytes);
    doc.registerFontkit(root.fontkit);
    var font = await doc.embedFont(fontBytes, { subset: true });
    var ink = L.rgb(0.05, 0.12, 0.45), grey = L.rgb(0.35, 0.35, 0.35), pages = doc.getPages();
    function text(page, str, x0, x1, top, size, color, right) {
      var H = page.getHeight(), t = visual(str), w = font.widthOfTextAtSize(t, size);
      while (w > x1 - x0 - 1 && size > 5.5) { size -= 0.5; w = font.widthOfTextAtSize(t, size); }
      page.drawText(t, { x: right ? x1 - w : x0 + (x1 - x0 - w) / 2, y: H - top - 8.5, size: size, font: font, color: color });
    }
    for (var i = 0; i < SPEC.length; i++) {
      var o = SPEC[i], page = pages[o[0] - 1], v;
      if (o[1] === 'date') v = data.date.full;
      else if (o[1] === 'b2date') v = data.b2 ? data.date.full : '';
      else { var k = o[1].split('.'); v = data[k[0]] ? data[k[0]][k[1]] : ''; }
      if (!v) continue;
      if (/sig$/.test(o[1])) {
        var img = await doc.embedPng(v), sc = Math.min(30 / img.height, (o[3] - o[2]) / img.width);
        page.drawImage(img, { x: o[2] + (o[3] - o[2] - img.width * sc) / 2, y: page.getHeight() - o[4] - 9, width: img.width * sc, height: img.height * sc });
      } else text(page, v, o[2], o[3], o[4], 10, ink);
    }
    if (!data.b2) pages[2].drawLine({ start: { x: 165, y: pages[2].getHeight() - 232 }, end: { x: 460, y: pages[2].getHeight() - 232 }, thickness: 0.9, color: ink });
    var n = data.now || new Date(), p2 = function (x) { return (x < 10 ? '0' : '') + x; };
    text(pages[1], 'נחתם דיגיטלית מרחוק בתאריך ' + data.date.full + ' בשעה ' + p2(n.getHours()) + ':' + p2(n.getMinutes()), 60, 560, 662, 8, grey, true);
    doc.setTitle('ייפוי כוח ליועץ משכנתאות - פמה משכנתאות - ' + data.b1.name);
    doc.setCreator('pensya.info');
    return await doc.save();
  }

  var api = { fill: fill, dateValues: dateValues, visual: visual };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Hasmacha = api;
})(typeof window !== 'undefined' ? window : globalThis);
