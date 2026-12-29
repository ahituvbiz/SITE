/* ashrai-fill.js - fills Pama Mortgages pages 4-6 (pensya.info/hasmacha/pama-ashrai/):
   credit-data consent + declaration (one page per borrower) and the face-to-face ID confirmation (one per borrower).
   Template: /hasmacha/forms/pama-ashrai.pdf, blank original pages. Needs pama-fill.js (visual, dateValues).
   Coordinates: PDF points from the TOP of the page; y is the printed line. */
(function (root) {
  'use strict';
  async function fill(templateBytes, data, fontBytes) {
    var L = root.PDFLib, H = root.Hasmacha;
    var src = await L.PDFDocument.load(templateBytes), doc = await L.PDFDocument.create();
    doc.registerFontkit(root.fontkit);
    var font = await doc.embedFont(fontBytes, { subset: true });
    var ink = L.rgb(0.05, 0.12, 0.45), grey = L.rgb(0.35, 0.35, 0.35);
    var n = data.now, p2 = function (x) { return (x < 10 ? '0' : '') + x; };
    var stampT = 'נחתם דיגיטלית בתאריך ' + data.date.full + ' בשעה ' + p2(n.getHours()) + ':' + p2(n.getMinutes());

    function text(page, str, x0, x1, y, size, color, right) {
      var t = H.visual(str), w = font.widthOfTextAtSize(t, size);
      while (w > x1 - x0 - 1 && size > 5.5) { size -= 0.5; w = font.widthOfTextAtSize(t, size); }
      page.drawText(t, { x: right ? x1 - w : x0 + (x1 - x0 - w) / 2, y: page.getHeight() - y + 2.2, size: size, font: font, color: color || ink });
    }
    function sign(page, img, x0, x1, y, maxH) {
      var sc = Math.min(maxH / img.height, (x1 - x0) / img.width), w = img.width * sc, h = img.height * sc;
      page.drawImage(img, { x: x0 + (x1 - x0 - w) / 2, y: page.getHeight() - y - 1, width: w, height: h });
    }

    for (var i = 0; i < data.borrowers.length; i++) {
      var b = data.borrowers[i], sig = await doc.embedPng(b.sig);
      var p = doc.addPage((await doc.copyPages(src, [0]))[0]);
      text(p, b.first, 404, 486, 135.5, 10);
      text(p, b.last, 265, 347, 135.5, 10);
      text(p, b.id, 137, 210, 135.5, 10);
      text(p, data.date.full, 289, 362, 443.5, 10);
      sign(p, sig, 34, 110, 443.5, 24);
      if (b.noAds) {
        var y0 = p.getHeight() - 799, o = { thickness: 1.6, color: ink };
        p.drawLine(Object.assign({ start: { x: 519.5, y: y0 + 6 }, end: { x: 523, y: y0 + 2 } }, o));
        p.drawLine(Object.assign({ start: { x: 523, y: y0 + 2 }, end: { x: 530, y: y0 + 12 } }, o));
      }
      sign(p, sig, 34, 112, 814.5, 24);
      text(p, stampT, 235, 531, 816, 7.5, grey, true);
    }
    var adv = await doc.embedPng(data.advisor.sig);
    for (i = 0; i < data.borrowers.length; i++) {
      b = data.borrowers[i];
      p = doc.addPage((await doc.copyPages(src, [2]))[0]);
      text(p, data.advisor.name, 343, 428, 379.5, 10);
      text(p, data.advisor.id, 344, 429, 409, 10);
      text(p, data.date.full, 347, 474, 438.8, 10);
      sign(p, adv, 351, 472, 468, 25);
      text(p, 'פרטי הלקוח: ' + b.first + ' ' + b.last + ', ת"ז ' + b.id, 200, 505, 500, 10, ink, true);
      text(p, stampT, 200, 505, 518, 7.5, grey, true);
    }
    doc.setTitle('הסכמה לנתוני אשראי ואישור זיהוי - פמה משכנתאות - ' + data.borrowers[0].first + ' ' + data.borrowers[0].last);
    doc.setCreator('pensya.info');
    return await doc.save();
  }
  root.Ashrai = { fill: fill };
})(window);
