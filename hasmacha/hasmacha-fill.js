/* hasmacha-fill.js - fills bank mortgage-advisor authorization forms (pensya.info)
   Works in the browser (global PDFLib + fontkit) and in node (for tests).
   Coordinates are in PDF points, measured from the TOP of the page (pdfplumber style).
   u: [x0, x1, top]        -> text sits on an underline whose word-box starts at `top`
   c: [x0, top, x1, bottom] -> text centred vertically in a table cell
*/
(function (root) {
  'use strict';

  var BANKS = {
    leumi:      { name: 'לאומי',               file: 'leumi.pdf' },
    poalim:     { name: 'הפועלים',             file: 'poalim.pdf' },
    mizrahi:    { name: 'מזרחי-טפחות',          file: 'mizrahi.pdf' },
    discount:   { name: 'דיסקונט',              file: 'discount.pdf' },
    mercantile: { name: 'מרכנתיל',              file: 'mercantile.pdf' },
    fibi:       { name: 'הבינלאומי (כולל מסד ופאג"י)', file: 'fibi.pdf' },
    jerusalem:  { name: 'ירושלים',              file: 'jerusalem.pdf' }
  };

  function row(prefix, cells) { // helper: same cells for a borrower row
    return cells.map(function (c) { var o = {}; for (var k in c) o[k] = c[k]; o.k = prefix + c.k; return o; });
  }

  var SPEC = {
    fibi: [
      { p: 1, k: 'b1.name', c: [347, 283, 548, 300], al: 'r' },
      { p: 1, k: 'b1.id',   c: [43, 283, 345, 300] },
      { p: 1, k: 'b2.name', c: [347, 301, 548, 318], al: 'r' },
      { p: 1, k: 'b2.id',   c: [43, 301, 345, 318] },
      { p: 2, k: 'place',      u: [322, 378, 558] },
      { p: 2, k: 'date.day',   u: [261, 300, 558] },
      { p: 2, k: 'date.month', u: [185, 230, 558] },
      { p: 2, k: 'date.year',  u: [118, 163, 558] },
      { p: 2, k: 'b1.sig', u: [338, 487, 588], h: 24 },
      { p: 2, k: 'b2.sig', u: [122, 271, 588], h: 24 },
      { p: 2, k: 'date.full', u: [68, 123, 668], size: 9 },
      { p: 2, k: 'b1.name', u: [428, 535, 685], size: 9 },
      { p: 2, k: 'b1.id',   u: [306, 405, 685], size: 9 },
      { p: 2, k: 'b2.name', u: [203, 299, 685], size: 9 },
      { p: 2, k: 'b2.id',   u: [100, 181, 685], size: 9 },
      { p: 2, k: 'date.full', u: [469, 530, 760], size: 9 }
    ],
    leumi: [
      { p: 1, k: 'b1.name', u: [427, 499, 63] },
      { p: 1, k: 'b1.id',   u: [348, 405, 63] },
      { p: 1, k: 'b2.name', u: [267, 339, 63] },
      { p: 1, k: 'b2.id',   u: [188, 245, 63] },
      { p: 2, k: 'place',      u: [391, 441, 170] },
      { p: 2, k: 'date.day',   u: [345, 367, 170] },
      { p: 2, k: 'date.month', u: [275, 314, 170] },
      { p: 2, k: 'date.year',  u: [221, 254, 170] },
      { p: 2, k: 'b1.name', u: [428, 506, 212] },
      { p: 2, k: 'b1.sig',  u: [330, 391, 212], h: 13 },
      { p: 2, k: 'b2.name', u: [428, 506, 226] },
      { p: 2, k: 'b2.sig',  u: [330, 391, 226], h: 13 },
      { p: 2, k: 'date.full', u: [450, 505, 345], size: 9 },
      { p: 2, k: 'b1.name',   u: [288, 371, 345], size: 9 },
      { p: 2, k: 'b1.id',     u: [197, 266, 345], size: 9 },
      { p: 2, k: 'b2?date.full', u: [450, 505, 357], size: 9 },
      { p: 2, k: 'b2.name',   u: [288, 371, 357], size: 9 },
      { p: 2, k: 'b2.id',     u: [197, 266, 357], size: 9 },
      { p: 2, k: 'date.full', u: [279, 373, 466] }
    ],
    discount: [
      { p: 1, k: 'b1.name',  c: [392, 158, 565, 175], al: 'r' },
      { p: 1, k: 'b1.id',    c: [289, 158, 392, 175] },
      { p: 1, k: 'b1.phone', c: [170, 158, 288, 175] },
      { p: 1, k: 'b1.acct_discount', chk: { yes: [130, 161, 140, 171], no: [101, 161, 110, 171] } },
      { p: 1, k: 'b2.name',  c: [392, 175, 565, 192], al: 'r' },
      { p: 1, k: 'b2.id',    c: [289, 175, 392, 192] },
      { p: 1, k: 'b2.phone', c: [170, 175, 288, 192] },
      { p: 1, k: 'b2.acct_discount', chk: { yes: [130, 179, 140, 189], no: [101, 179, 110, 189] } },
      { p: 1, k: 'b1.name', u: [408, 485, 741] },
      { p: 1, k: 'b1.sig',  u: [313, 368, 741], h: 20 },
      { p: 1, k: 'b2.name', u: [195, 273, 741] },
      { p: 1, k: 'b2.sig',  u: [93, 148, 741], h: 20 },
      { p: 2, k: 'b1.name',  u: [408, 485, 479] },
      { p: 2, k: 'b1.phone', u: [313, 368, 479] },
      { p: 2, k: 'b1.sig',   u: [195, 273, 479], h: 20 },
      { p: 2, k: 'date.full', u: [93, 148, 479] },
      { p: 2, k: 'b2.name',  u: [408, 485, 530] },
      { p: 2, k: 'b2.phone', u: [313, 368, 530] },
      { p: 2, k: 'b2.sig',   u: [195, 273, 530], h: 20 },
      { p: 2, k: 'b2?date.full', u: [93, 148, 530] }
    ],
    mercantile: [
      { p: 1, k: 'b1.name',  c: [406, 129, 554, 146], al: 'r' },
      { p: 1, k: 'b1.id',    c: [291, 129, 390, 146] },
      { p: 1, k: 'b1.phone', c: [170, 129, 282, 146] },
      { p: 1, k: 'b1.acct_mercantile', chk: { yes: [130, 134, 139, 143], no: [101, 134, 110, 143] } },
      { p: 1, k: 'b2.name',  c: [406, 147, 554, 164], al: 'r' },
      { p: 1, k: 'b2.id',    c: [291, 146, 390, 163] },
      { p: 1, k: 'b2.phone', c: [170, 146, 282, 163] },
      { p: 1, k: 'b2.acct_mercantile', chk: { yes: [130, 151, 139, 160], no: [101, 151, 110, 160] } },
      { p: 1, k: 'b1.name', u: [418, 503, 741] },
      { p: 1, k: 'b1.sig',  u: [334, 395, 741], h: 20 },
      { p: 1, k: 'b2.name', u: [225, 309, 741] },
      { p: 1, k: 'b2.sig',  u: [138, 199, 741], h: 20 },
      { p: 2, k: 'b1.name',  u: [408, 485, 296] },
      { p: 2, k: 'b1.phone', u: [313, 368, 296] },
      { p: 2, k: 'b1.sig',   u: [195, 273, 296], h: 20 },
      { p: 2, k: 'date.full', u: [93, 148, 296] },
      { p: 2, k: 'b2.name',  u: [408, 485, 348] },
      { p: 2, k: 'b2.phone', u: [313, 368, 348] },
      { p: 2, k: 'b2.sig',   u: [195, 273, 348], h: 20 },
      { p: 2, k: 'b2?date.full', u: [93, 148, 348] }
    ],
    mizrahi: [
      { p: 1, k: 'b1.name',  c: [365, 156, 538, 171], al: 'r' },
      { p: 1, k: 'b1.id',    c: [195, 156, 365, 171] },
      { p: 1, k: 'b1.phone', c: [31, 156, 194, 171] },
      { p: 1, k: 'b2.name',  c: [365, 171, 538, 186], al: 'r' },
      { p: 1, k: 'b2.id',    c: [195, 171, 365, 186] },
      { p: 1, k: 'b2.phone', c: [31, 171, 194, 186] },
      { p: 2, k: 'b1.name', c: [426, 524, 523, 537], al: 'r', size: 9 },
      { p: 2, k: 'b1.id',   c: [313, 524, 426, 537], size: 9 },
      { p: 2, k: 'b1.sig',  c: [135, 523, 312, 538] },
      { p: 2, k: 'date.full', c: [31, 524, 135, 537], size: 9 },
      { p: 2, k: 'b2.name', c: [426, 538, 523, 551], al: 'r', size: 9 },
      { p: 2, k: 'b2.id',   c: [313, 538, 426, 551], size: 9 },
      { p: 2, k: 'b2.sig',  c: [135, 537, 312, 552] },
      { p: 2, k: 'b2?date.full', c: [31, 538, 135, 551], size: 9 },
      { p: 2, k: 'date.full', u: [366, 421, 642], size: 8.5 },
      { p: 2, white: [138, 656, 293, 667] },
      { p: 2, k: 'miz.ids', u: [138, 292, 657], al: 'r', size: 8.5, min: 7 },
      { p: 2, k: 'date.full', u: [400, 553, 729] }
    ],
    poalim: [
      { p: 1, k: 'b1.name',  c: [298, 152, 505, 169], al: 'r' },
      { p: 1, k: 'b1.id',    c: [193, 152, 297, 169] },
      { p: 1, k: 'b1.phone', c: [88, 152, 192, 169] },
      { p: 1, k: 'b2.name',  c: [298, 169, 505, 185], al: 'r' },
      { p: 1, k: 'b2.id',    c: [193, 169, 297, 185] },
      { p: 1, k: 'b2.phone', c: [88, 169, 192, 185] },
      { p: 3, k: 'place',      u: [324, 379, 170] },
      { p: 3, k: 'date.day',   u: [257, 294, 170] },
      { p: 3, k: 'date.month', u: [178, 220, 170] },
      { p: 3, k: 'date.year',  u: [104, 147, 170] },
      { p: 3, k: 'b1.sig', u: [316, 463, 208], h: 26 },
      { p: 3, k: 'b2.sig', u: [136, 282, 208], h: 26 },
      { p: 3, k: 'b1.name', u: [416, 489, 345] },
      { p: 3, k: 'b1.id',   u: [306, 391, 345] },
      { p: 3, k: 'b2.name', u: [208, 281, 345] },
      { p: 3, k: 'b2.id',   u: [104, 177, 345] },
      { p: 3, white: [426, 408, 478, 420] },
      { p: 3, k: 'date.full', u: [426, 510, 410] }
    ],
    jerusalem: [
      { p: 1, k: 'b1.name',  c: [415, 144, 514, 158], al: 'r' },
      { p: 1, k: 'b1.id',    c: [351, 144, 414, 158] },
      { p: 1, k: 'b1.addr',  c: [238, 144, 349, 158], al: 'r' },
      { p: 1, k: 'b1.phone', c: [167, 144, 237, 158] },
      { p: 1, k: 'b1.email', c: [91, 144, 165, 158] },
      { p: 1, k: 'b2.name',  c: [415, 159, 514, 172], al: 'r' },
      { p: 1, k: 'b2.id',    c: [351, 159, 414, 172] },
      { p: 1, k: 'b2.addr',  c: [238, 159, 349, 172], al: 'r' },
      { p: 1, k: 'b2.phone', c: [167, 159, 237, 172] },
      { p: 1, k: 'b2.email', c: [91, 159, 165, 172] },
      { p: 2, k: 'jlm_mail', mark: [496, 741, 507, 751] },
      { p: 3, k: 'place',      u: [361, 401, 231] },
      { p: 3, k: 'date.day',   u: [289, 338, 231] },
      { p: 3, k: 'date.month', u: [217, 258, 231] },
      { p: 3, k: 'date.year',  u: [145, 195, 231] },
      { p: 4, k: 'b1.sig', u: [258, 335, 157], h: 22 },
      { p: 4, k: 'b2.sig', u: [175, 252, 157], h: 22 }
    ]
  };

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

  function valueFor(key, data) {
    if (key.indexOf('?') > 0) { var parts = key.split('?'); if (!data[parts[0]]) return ''; key = parts[1]; }
    var path = key.split('.');
    if (path[0] === 'date') return data.date[path[1]];
    if (path[0] === 'place') return data.place;
    if (key === 'miz.ids') return data.b1 ? 'ת"ז מס\' ' + data.b1.id + (data.b2 ? ' ות"ז מס\' ' + data.b2.id : '') + ',' : '';
    if (path[0] === 'jlm_mail') return data.jlmMail;
    var b = data[path[0]];
    if (!b) return '';
    return b[path[1]];
  }

  async function fill(bank, templateBytes, data, fontBytes) {
    var L = root.PDFLib;
    var doc = await L.PDFDocument.load(templateBytes);
    doc.registerFontkit(root.fontkit);
    var font = await doc.embedFont(fontBytes, { subset: true });
    var sigCache = {};
    async function sigImage(dataUrl) {
      if (!sigCache[dataUrl]) sigCache[dataUrl] = await doc.embedPng(dataUrl);
      return sigCache[dataUrl];
    }
    var ink = L.rgb(0.05, 0.12, 0.45);
    var pages = doc.getPages();
    var ops = SPEC[bank];
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i], page = pages[op.p - 1], H = page.getHeight();
      if (op.white) {
        var w = op.white;
        page.drawRectangle({ x: w[0], y: H - w[3], width: w[2] - w[0], height: w[3] - w[1], color: L.rgb(1, 1, 1) });
        continue;
      }
      var v = valueFor(op.k, data);
      if (op.chk) {
        if (v === undefined || v === null || v === '') continue;
        var box = v ? op.chk.yes : op.chk.no;
        drawX(page, box, H, ink, L); continue;
      }
      if (op.mark) { if (v) drawX(page, op.mark, H, ink, L); continue; }
      if (!v) continue;
      var x0, x1, yTop, yBot;
      if (op.u) { x0 = op.u[0]; x1 = op.u[1]; yTop = op.u[2]; yBot = op.u[2] + 9; }
      else { x0 = op.c[0]; x1 = op.c[2]; yTop = op.c[1]; yBot = op.c[3]; }
      if (/\.sig$/.test(op.k)) {
        var img = await sigImage(v);
        var maxH = op.h || (yBot - yTop - 1), maxW = x1 - x0;
        var sc = Math.min(maxH / img.height, maxW / img.width);
        var iw = img.width * sc, ih = img.height * sc;
        var baseY = op.u ? H - yBot + 1 : H - yBot + ((yBot - yTop) - ih) / 2;
        page.drawImage(img, { x: x0 + (maxW - iw) / 2, y: baseY, width: iw, height: ih });
        continue;
      }
      var text = visual(v);
      var size = op.size || 10;
      var tw = font.widthOfTextAtSize(text, size);
      while (tw > (x1 - x0) - 2 && size > (op.min || 5.5)) { size -= 0.5; tw = font.widthOfTextAtSize(text, size); }
      var x = op.al === 'r' ? x1 - tw - 2 : (op.al === 'l' ? x0 + 2 : x0 + ((x1 - x0) - tw) / 2);
      var y = op.u ? H - yTop - 8.5 : H - (yTop + yBot) / 2 - size * 0.36;
      page.drawText(text, { x: x, y: y, size: size, font: font, color: ink });
    }
    doc.setTitle('כתב הסמכה - ' + BANKS[bank].name);
    doc.setCreator('pensya.info');
    return await doc.save();
  }

  function drawX(page, b, H, ink, L) {
    var x0 = b[0] + 1.5, x1 = b[2] - 1.5, yT = H - b[1] - 1.5, yB = H - b[3] + 1.5;
    page.drawLine({ start: { x: x0, y: yT }, end: { x: x1, y: yB }, thickness: 1.3, color: ink });
    page.drawLine({ start: { x: x0, y: yB }, end: { x: x1, y: yT }, thickness: 1.3, color: ink });
  }

  var api = { BANKS: BANKS, SPEC: SPEC, fill: fill, dateValues: dateValues, visual: visual };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Hasmacha = api;
})(typeof window !== 'undefined' ? window : globalThis);
