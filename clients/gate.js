// gate.js — v20 | tag-based personalized content + insurance / donations / child-savings tabs + pension & savings calculators (#11)
// v18 (6.10.26): כניסה עמידה מול Apps Script — בקשות מקבילות (hedging), ניסיונות חוזרים והודעת "השרת איטי" (ראו fetchAuth)
// v19 (7.12.26): פריט תפריט "טיפ ששווה המון כסף" (קופת גמל פנסיונית במעמד עצמאי) לבעלי תגית תכנון פיננסי (#11) בלבד (ראו GEMEL_TIP_SECTION); באותו יום נוסף כרטיס "איך פותחים את הקופה?" עם קישור לפתיחת קופה במגדל, והודגש "במעמד עצמאי" עם הערה שאין צורך בתיק עצמאי ברשויות המס; הכותרת שונתה ל"שלח לחמך על פני המים" עם כותרת משנה, ומאוחר יותר באותו יום גם שם הפריט בתפריט
// v20 (7.12.26): פריט "זהירות הונאת ביטוח" (FRAUD_SECTION), ו"שלח לחמך על פני המים" נפתח לכל הלקוחות (לא רק #11)

const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzDTXhB6W_xNLW644t7hdzjGmMtU_7rsLoVNTxD9B_9No5OJ-QW3hXdzkutSxuYSI46/exec';
const AUTH_TOKEN      = 'pensya-ira-2024';
const CONTENT_BASE    = '/clients/content/tag-';

// המייל שדרכו הלקוח נכנס לאזור הלקוחות — מועבר למחשבון יעדי החיסכון
// כ-hint לחלון ההתחברות של גוגל, כדי שהחשבון המוצע יהיה החשבון הזה.
var clientEmail = null;

// ⚠️ אין ברירת מחדל לתגיות. לקוח שחוזר מה-CRM בלי אף תגית הוא לקוח בלי תגיות,
// והוא אמור לראות את התוכן הפרסומי — לא את התוכן שמיועד לבעלי תגית.
// (עד 18.8.26 הייתה כאן רשימת KNOWN_TAGS = [8, 10] ששימשה fallback, וגרמה
//  ללקוח חסר תגיות לראות את תוכן ה-IRA ותיק ההשקעות האמיתי. אין להחזיר אותה.)

// תאריך העדכון האחרון שמוצג מתחת לכל טאב — נפרד לכל לשונית.
// כשמעדכנים תוכן בלשונית מסוימת, משנים כאן רק את התאריך שלה. השאר נשארים כמו שהם.
var TAB_DATES = {
  'פנסיה והשתלמות': '7.12.2026',
  'IRA':             '12.7.2026',
  'ביטוחים':         '12.7.2026',
  'תיק השקעות':      '12.7.2026',
  'זיכוי על תרומות': '12.7.2026',
  'חיסכון לכל ילד':  '21.7.2026',
  'שלח לחמך על פני המים': '7.12.2026',
  'זהירות הונאת ביטוח': '7.12.2026'
};
// ברירת מחדל ללשונית שלא מופיעה במפה למעלה
var DEFAULT_TAB_UPDATED = '12.7.2026';

// לשוניות המחשבונים מציגות את מועד השמירה האחרון לגיליון (נשמר ב-localStorage
// על ידי המחשבון עצמו, באותו origin). כשאין שמירה — אין תאריך.
var CALC_SAVE_KEYS = { 'הפנסיה שלי': 'pensya-pension-saved', 'החסכונות שלי': 'pensya-savings-saved' };
function tabDateFor(s) {
  if (CALC_SAVE_KEYS[s.tagName]) {
    var d = null;
    try { d = localStorage.getItem(CALC_SAVE_KEYS[s.tagName]); } catch (e) {}
    return d || '';
  }
  return s.updated || TAB_DATES[s.tagName] || DEFAULT_TAB_UPDATED;
}
function refreshCalcTabDates(navEl, sections) {
  navEl.querySelectorAll('.tab-btn').forEach(function(btn) {
    var s = sections[+btn.dataset.idx];
    if (!s || !CALC_SAVE_KEYS[s.tagName]) return;
    var upd = tabDateFor(s);
    var span = btn.querySelector('.tab-btn-date');
    if (upd) {
      if (span) { span.textContent = 'עודכן ' + upd; }
      else { span = document.createElement('span'); span.className = 'tab-btn-date'; span.textContent = 'עודכן ' + upd; btn.appendChild(span); }
    } else if (span) { span.remove(); }
  });
}

function normalizePhone(raw) {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('972')) digits = '0' + digits.slice(3);
  return digits;
}

const gateSection    = document.getElementById('gate-section');
const contentSection = document.getElementById('content-section');
const contentFooter  = document.getElementById('content-footer');
const submitBtn      = document.getElementById('submit-btn');
const btnText        = document.getElementById('btn-text');
const errorDiv       = document.getElementById('error-msg');

function showError(msg) {
  errorDiv.textContent = msg;
  errorDiv.style.background = ''; errorDiv.style.borderColor = ''; errorDiv.style.color = '';   // חזרה לעיצוב השגיאה (אדום) מה-CSS
  errorDiv.style.display = 'block';
}
// הודעת מצב ניטרלית (לא שגיאה) — באותה תיבה, בצבעים רגועים
function showNotice(msg) {
  errorDiv.textContent = msg;
  errorDiv.style.background = '#eef4fb'; errorDiv.style.borderColor = '#c9d9ec'; errorDiv.style.color = '#1f4e79';
  errorDiv.style.display = 'block';
}
function clearError()   { errorDiv.style.display = 'none'; }
function setLoading(on) {
  submitBtn.disabled = on;
  btnText.innerHTML  = on ? '<span class="spinner"></span>' : 'כניסה';
}

// ====== כניסה: בקשה עמידה מול Apps Script ======
// נצפה (6.10.26, אירוע של כשעתיים): ההרצה עצמה בשרת נמשכת 0.5–3 שניות, אבל השכבה של גוגל
// שלפניה החזירה את ההפניה (302) רק אחרי 10–50 שניות, וכמחצית מההפניות ל-script.googleusercontent.com
// נענו ב-404 למרות שההרצה הושלמה. אין לזה שליטה מצד הקוד בשרת. הבקשה היא GET אידמפוטנטי
// (קריאה בלבד), ולכן בטוח לשלוח אותה יותר מפעם אחת:
//   1. 404 מכתובת ה-echo (googleusercontent) — אותה כתובת חתומה נענית בניסיון חוזר ישיר,
//      בלי להריץ את הסקריפט שוב (אומת: ניסיון חוזר על אותה כתובת החזיר 200 עם ה-JSON);
//   2. אחרי AUTH_HEDGE_MS בלי תשובה נשלחת בקשה מקבילה נוספת — הראשונה שמצליחה מנצחת;
//   3. כישלון (5xx / שגיאת רשת / פסק זמן / echo שנכשל שוב ושוב) מפעיל ניסיון נוסף, עד AUTH_MAX_ATTEMPTS;
//   4. אחרי AUTH_SLOW_NOTICE_MS מוצגת ללקוח הודעה שהשרת איטי, כדי שלא יחשוב שהדף תקוע.
// עלות: כל ניסיון = הרצת doGet קצרה אחת. במצב תקין (תשובה תוך 2–4 שניות) נשלחת בקשה אחת בלבד.
var AUTH_HEDGE_MS            = [6000, 18000]; // מתי לשגר בקשות מקבילות נוספות (ממועד הלחיצה)
var AUTH_ATTEMPT_TIMEOUT_MS  = 60000;         // פסק זמן לניסיון בודד (כולל ניסיונות ה-echo שלו)
var AUTH_MAX_ATTEMPTS        = 5;             // סך כל הבקשות לשרת בניסיון כניסה אחד
var AUTH_TOTAL_DEADLINE_MS   = 110000;        // אחרי זה מוותרים ומציגים שגיאה
var AUTH_SLOW_NOTICE_MS      = 8000;          // מתי להציג "השרת איטי"
var AUTH_ECHO_RETRIES        = 3;             // כמה פעמים לנסות שוב את כתובת ה-echo אחרי 404
var AUTH_ECHO_RETRY_DELAY_MS = 1500;

var ECHO_HOST_RE = /^https:\/\/script\.googleusercontent\.com\//;

function retryEcho(echoUrl, signal, left) {
  return new Promise(function(r) { setTimeout(r, AUTH_ECHO_RETRY_DELAY_MS); })
    .then(function() { return fetch(echoUrl, { cache: 'no-store', signal: signal }); })
    .then(function(res) {
      if (res.ok) return res.json();
      if (left > 1) return retryEcho(echoUrl, signal, left - 1);
      throw new Error('echo_http_' + res.status);
    });
}

function fetchAuthOnce(reqUrl, signal) {
  return fetch(reqUrl, { redirect: 'follow', cache: 'no-store', signal: signal })
    .then(function(res) {
      if (res.ok) return res.json();
      // ההרצה בשרת כבר הסתיימה; שרת ה-echo של גוגל רק "איבד" את התשובה לרגע
      if (res.redirected && ECHO_HOST_RE.test(res.url)) return retryEcho(res.url, signal, AUTH_ECHO_RETRIES);
      throw new Error('http_' + res.status);
    });
}

function fetchAuth(url, onSlow) {
  return new Promise(function(resolve, reject) {
    var attempts = 0, inFlight = 0, done = false, lastErr = null;
    var controllers = [], timers = [];
    var started = Date.now();

    function finish(fn, v) {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      controllers.forEach(function(c) { try { c.abort(); } catch (e) {} });   // מבטל בקשות שעדיין באוויר
      fn(v);
    }

    function launch() {
      if (done || attempts >= AUTH_MAX_ATTEMPTS) return;
      attempts++; inFlight++;
      var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
      if (ctrl) controllers.push(ctrl);
      var t = setTimeout(function() { if (ctrl) ctrl.abort(); }, AUTH_ATTEMPT_TIMEOUT_MS);
      timers.push(t);
      // פרמטר ייחודי לכל בקשה — שאף שכבת מטמון בדרך לא תאחד/תשמור תשובות
      fetchAuthOnce(url + '&_r=' + attempts + '.' + Date.now(), ctrl ? ctrl.signal : undefined)
        .then(function(data) { finish(resolve, data); })
        .catch(function(err) { lastErr = err; })
        .finally(function() {
          clearTimeout(t);
          inFlight--;
          if (done) return;
          if (attempts < AUTH_MAX_ATTEMPTS && (Date.now() - started) < AUTH_TOTAL_DEADLINE_MS) launch();   // כישלון → ניסיון נוסף מיד
          else if (inFlight === 0) finish(reject, lastErr || new Error('exhausted'));
        });
    }

    launch();
    AUTH_HEDGE_MS.forEach(function(ms) { timers.push(setTimeout(launch, ms)); });
    timers.push(setTimeout(function() { if (!done && onSlow) onSlow(); }, AUTH_SLOW_NOTICE_MS));
    timers.push(setTimeout(function() { finish(reject, lastErr || new Error('deadline')); }, AUTH_TOTAL_DEADLINE_MS));
  });
}

function buildUI(sections, name) {
  gateSection.style.display    = 'none';
  contentSection.style.display = 'block';
  contentFooter.style.display  = 'block';

  const headerBar = document.getElementById('content-header-bar');
  const panelsDiv = document.getElementById('tab-panels');
  const sideNav   = document.getElementById('side-nav');
  const layout    = document.getElementById('client-layout');

  headerBar.innerHTML = buildWelcomeBar(name);

  if (!sections || sections.length === 0) {
    layout.classList.add('no-nav');
    sideNav.innerHTML = '';
    panelsDiv.innerHTML = '<div style="padding:60px 20px;text-align:center;color:#666;">אין תוכן זמין כרגע. לשאלות — פנה לאיתן ישירות.</div>';
    wireLogout();
    return;
  }

  if (sections.length === 1) {
    layout.classList.add('no-nav');
    sideNav.innerHTML = '';
    panelsDiv.innerHTML = '';
    var only = document.createElement('div');
    only.className = 'tab-panel tab-panel-active';
    only.setAttribute('data-idx', 0);
    only.innerHTML = sections[0].html;
    panelsDiv.appendChild(only);
    wireLogout();
    return;
  }

  layout.classList.remove('no-nav');

  var navBtns = sections.map(function(s, i) {
    var upd = tabDateFor(s);
    return '<button type="button" class="tab-btn' + (i === 0 ? ' tab-active' : '') + '" data-idx="' + i + '"' +
      (i === 0 ? ' aria-current="page"' : '') + '>' +
      '<span class="tab-btn-name">' + s.tagName + '</span>' +
      (upd ? '<span class="tab-btn-date">עודכן ' + upd + '</span>' : '') +
      '</button>';
  }).join('');

  sideNav.innerHTML = '<div class="side-nav-title">התיק שלי</div><div class="side-nav-list">' + navBtns + '</div>';

  panelsDiv.innerHTML = '';
  sections.forEach(function(s, i) {
    var panel = document.createElement('div');
    panel.className = 'tab-panel' + (i === 0 ? ' tab-panel-active' : '');
    panel.setAttribute('data-idx', i);
    panel.innerHTML = s.html;   // innerHTML מבודד לכל פאנל — תגית לא סגורה בפאנל אחד לא "בולעת" את הבא
    panelsDiv.appendChild(panel);
  });

  sideNav.querySelectorAll('.tab-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var idx = btn.dataset.idx;
      sideNav.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('tab-active'); b.removeAttribute('aria-current'); });
      panelsDiv.querySelectorAll('.tab-panel').forEach(function(p) { p.classList.remove('tab-panel-active'); });
      btn.classList.add('tab-active');
      btn.setAttribute('aria-current', 'page');
      panelsDiv.querySelector('.tab-panel[data-idx="' + idx + '"]').classList.add('tab-panel-active');
      refreshCalcTabDates(sideNav, sections);
      pingActiveFrame(panelsDiv);
      scrollToPanelTop(panelsDiv);
    });
  });

  wireLogout();
}

// אחרי בחירת נושא: אם הגולש גלל מתחת לראש התוכן — מחזירים אותו לראש הנושא החדש.
// במסך צר הסרגל יושב מעל התוכן, ולכן גוללים תמיד אל התוכן עצמו.
function scrollToPanelTop(panelsDiv) {
  var header = document.querySelector('.header');
  var offset = (header ? header.offsetHeight : 0) + 14;
  var target = panelsDiv.getBoundingClientRect().top + window.pageYOffset - offset;
  var narrow = window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
  if (narrow || window.pageYOffset > target) {
    window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }
}

function buildWelcomeBar(name) {
  return '<div class="content-hero"><div class="container" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px">' +
    '<div>' +
    '<p class="welcome-note">שלום, <strong class="welcome-name">' + name + '</strong></p>' +
    '<span class="logout-link" id="logout-btn">יציאה מהחשבון</span>' +
    '</div>' +
    '<div style="text-align:center;max-width:520px">' +
    '<a href="https://wa.me/972527700599?text=' + encodeURIComponent('איתן שלום, אני מעונין לקבוע שיחה בה נעבור על התיק שלי ונראה שהכל בסדר') + '" target="_blank" rel="noopener" ' +
    'style="display:inline-flex;align-items:center;gap:10px;background:#25D366;color:#fff;font-weight:800;font-size:17px;padding:14px 26px;border-radius:12px;text-decoration:none;box-shadow:0 3px 10px rgba(0,0,0,.18)">' +
    '<svg viewBox="0 0 32 32" width="20" height="20" fill="#fff" aria-hidden="true" style="flex-shrink:0"><path d="M16 .4C7.4.4.4 7.3.4 16c0 2.8.7 5.4 2 7.7L.3 31.6l8.1-2.1A15.5 15.5 0 0 0 16 31.6c8.6 0 15.6-7 15.6-15.6S24.6.4 16 .4zm0 28.2a13 13 0 0 1-6.6-1.8l-.5-.3-4.8 1.3 1.3-4.7-.3-.5A13 13 0 0 1 3 16C3 8.8 8.8 3 16 3s13 5.8 13 13-5.8 12.6-13 12.6zm7.1-9.5c-.4-.2-2.3-1.1-2.6-1.3-.4-.1-.6-.2-.9.2s-1 1.3-1.2 1.5c-.2.2-.4.3-.8.1-.4-.2-1.6-.6-3.1-1.9-1.1-1-1.9-2.3-2.1-2.7-.2-.4 0-.6.2-.8.2-.2.4-.4.6-.7.2-.2.2-.4.4-.6.1-.3 0-.5 0-.7l-1-2.5c-.3-.6-.5-.5-.7-.6h-.6c-.2 0-.6.1-.9.4-.3.4-1.1 1.1-1.1 2.7s1.2 3.2 1.3 3.4c.2.2 2.3 3.5 5.5 4.9 2 .8 2.7.9 3.7.7.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.3.2-1.5-.1-.1-.4-.2-.8-.4z"/></svg>' +
    'קביעת שיחת רענון (בתשלום) עם איתן</a>' +
    '<div style="font-size:16px;font-weight:600;opacity:.95;margin-top:10px">מומלץ לעבור על התיק אחת ל-3 שנים בכדי לוודא שהכל אופטימלי</div>' +
    '</div>' +
    '</div></div>';
}

function wireLogout() {
  document.getElementById('logout-btn').addEventListener('click', function() {
    sessionStorage.removeItem('pensya_client_auth');
    clearCalcCaches();
    location.reload();
  });
}

// המחשבונים ("הפנסיה שלי" / "החסכונות שלי") שומרים את מצב העבודה ב-sessionStorage
// של אותו origin, כדי שמעבר בין לשוניות לא ימחק את הנתונים. ביציאה מהחשבון —
// וגם בכניסה חדשה, שעשויה להיות של לקוח אחר — מוחקים אותו.
function clearCalcCaches() {
  try {
    var kill = [], i, k;
    for (i = 0; i < sessionStorage.length; i++) {
      k = sessionStorage.key(i);
      if (k && k.indexOf('pensya-calc-cache::') === 0) kill.push(k);
    }
    for (i = 0; i < kill.length; i++) sessionStorage.removeItem(kill[i]);
  } catch (e) {}
}

// מזהי תגיות שיש להם דף תוכן בפועל
const CONTENT_TAG_IDS = [8, 10, 11];

function fetchTagHtml(tagId) {
  if (CONTENT_TAG_IDS.indexOf(tagId) === -1) return Promise.resolve(null);
  return fetch(CONTENT_BASE + tagId)
    .then(function(res) { return res.ok ? res.text() : null; })
    .catch(function() { return null; });
}

var PROMO_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · הזדמנות</div>' +
  '<h1>רצית לפתוח תיק השקעות?</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream);padding:48px 0 64px;">' +
  '<div class="container">' +
  '<div class="intro-note" style="max-width:620px;margin:0 auto;text-align:center;">' +
  '<p style="font-size:17px;line-height:1.8;margin-bottom:24px;">' +
  'תיק השקעות המושקע במפוזר במניות הוא דרך מצוינת להצמיח את הכסף.<br>' +
  'אם אתה חושש לפתוח תיק השקעות לבד ומעוניין ביד מנחה שתוביל אותך לבנות תיק מנייתי מפוזר — ' +
  '<strong>אתה מוזמן לפנות אלינו.</strong>' +
  '</p>' +
  '<p style="font-size:14px;color:var(--text-meta);margin-bottom:32px;">השירות כרוך בתשלום</p>' +
  '<a href="https://wa.me/972527700599" style="display:inline-block;background:var(--primary);color:#fff;' +
  'padding:14px 32px;border-radius:8px;font-weight:700;font-size:15px;text-decoration:none;">' +
  '💬 דברו איתנו בוואטסאפ' +
  '</a>' +
  '</div></div></div>';

var PROMO_SECTION = { tagName: 'פתיחת תיק השקעות', html: PROMO_HTML };

// טאב זיכוי על תרומות — מוצג לכל הלקוחות
var DONATIONS_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · זכויות מס</div>' +
  '<h1>זיכוי במס על תרומות</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream);padding:40px 0 60px;">' +
  '<div class="container">' +
  '<div class="intro-note" style="max-width:720px;margin:0 auto;font-size:19px;line-height:1.9;">' +
  'אם אתה שכיר ותרמת לעמותות שיש להן אישור לפי <strong>סעיף 46</strong>, ' +
  'מגיע לך זיכוי במס על התרומה. במקום להגיש בקשה להחזר מס בסוף השנה, אפשר להגדיר באזור האישי ' +
  'באתר רשות המיסים מיהו המעסיק שלך — וכך הזיכוי על התרומה ייכנס <strong>אוטומטית לתלוש השכר</strong> שלך.<br><br>' +
  'למידע נוסף באתר רשות המיסים: ' +
  '<a href="https://www.gov.il/he/pages/tax-credit-for-donations-to-individuals" target="_blank" rel="noopener" ' +
  'style="color:var(--primary);font-weight:600;">זיכוי ממס בגין תרומות</a>.' +
  '</div>' +
  '<div class="intro-note" style="max-width:720px;margin:20px auto 0;font-size:19px;line-height:1.9;">' +
  'הקובץ המצורף מסביר שלב אחר שלב איך לעשות את זה.' +
  '</div>' +
  '<div style="max-width:900px;margin:32px auto 0;">' +
  '<object data="/clients/files/zikui-trumot.pdf#navpanes=0&view=FitH" type="application/pdf" ' +
  'style="width:100%;height:720px;border:1px solid #e0dccf;border-radius:8px;">' +
  '<p style="text-align:center;padding:20px;color:var(--text-meta);">' +
  'לא ניתן להציג את הקובץ כאן — ' +
  '<a href="/clients/files/zikui-trumot.pdf" target="_blank" rel="noopener" style="color:var(--primary);font-weight:600;">לחץ לפתיחת המדריך</a>.' +
  '</p></object>' +
  '</div>' +
  '<div style="text-align:center;margin:24px auto 0;">' +
  '<a href="/clients/files/zikui-trumot.pdf" download ' +
  'style="display:inline-block;background:var(--primary);color:#fff;padding:14px 32px;' +
  'border-radius:8px;font-weight:700;font-size:15px;text-decoration:none;">' +
  '⬇️ להורדה' +
  '</a>' +
  '</div>' +
  '</div></div>';

var DONATIONS_SECTION = { tagName: 'זיכוי על תרומות', html: DONATIONS_HTML };

// טאב ביטוחים — מוצג לכל הלקוחות. תוכן מפורט למי שיש תגית "תכנון פיננסי" (#11), אחרת הודעה כללית.
var INSURANCE_HTML_PLANNING =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · המלצות אישיות</div>' +
  '<h1>ביטוחים</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream);padding:40px 0 60px;">' +
  '<div class="container">' +
  '<div style="display:flex;flex-direction:column;gap:24px;max-width:680px;margin:0 auto;">' +
    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:12px;">ביטוח תרופות</div>' +
    '<p style="margin:0;font-size:15px;line-height:1.8;color:var(--text-secondary);">' +
    'ההמלצה שלי היא לעשות <strong>אך ורק ביטוח תרופות שלא בסל</strong>, ולעשות את הביטוח הזה ב-<strong>AIG</strong> — ' +
    'מכיוון שהיא הכי זולה (אין הבדל בפוליסה; כל החברות מוכרות בדיוק את אותם הכיסויים), ולפי דירוג משרד האוצר היא בעלת השירות הטוב ביותר.' +
    '</p></div>' +
    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:12px;">ביטוח סיעודי</div>' +
    '<p style="margin:0;font-size:15px;line-height:1.8;color:var(--text-secondary);">' +
    'אני עדיין מעריך שהביטוח הסיעודי של קופות החולים יתבטל במוקדם או במאוחר, ויחליף אותו מודל אחר. ' +
    'לדעתי, עבור אנשים בריאים וצעירים זה עשוי להתברר כבזבוז.' +
    '</p></div>' +
    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:12px;">ביטוח חיים</div>' +
    '<p style="margin:0;font-size:15px;line-height:1.8;color:var(--text-secondary);">' +
    'אם עשיתם ביטוח חיים לפני יותר משנתיים-שלוש — מומלץ להחליף את הפוליסה בפוליסה חדשה או לחדש הנחות. ' +
    'זה צפוי לחסוך <strong>עשרות אחוזים</strong> מהתשלום!<br><br>' +
    'אם לא אמרתי לכם אחרת — אין לכם צורך בביטוח חיים מעבר למה שנדרש עבור המשכנתא.' +
    '</p></div>' +
  '</div></div></div>';

var INSURANCE_HTML_DEFAULT =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · ביטוחים</div>' +
  '<h1>ביטוחים</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream);padding:44px 0 64px;">' +
  '<div class="container">' +
  '<style>' +
  '.ins-collage{max-width:780px;margin:0 auto 8px;}' +
  '.ins-collage-cap{text-align:center;font-size:14px;color:var(--text-meta);margin-bottom:16px;}' +
  '.ins-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;}' +
  '.ins-card{border-radius:14px;box-shadow:0 6px 20px rgba(0,0,0,.12);padding:22px 20px;text-align:center;overflow:hidden;}' +
  '.ins-scribble{font-weight:800;text-decoration:underline wavy #e23b2f;text-decoration-thickness:2px;text-underline-offset:3px;}' +
  '@media(max-width:560px){.ins-grid{grid-template-columns:1fr;}}' +
  '</style>' +
  '<div class="ins-collage">' +
  '<div class="ins-collage-cap">בטח כבר ראית פרסומות כאלה...</div>' +
  '<div class="ins-grid">' +
  '<div class="ins-card" style="background:#ffffff;border:1px solid #e4e1dc;">' +
  '<div style="font-size:17px;font-weight:800;color:#1A1A2E;margin-bottom:10px;">מבולבלים מכל הביטוחים שיש לכם?</div>' +
  '<div style="font-size:15px;color:#1A1A2E;margin-bottom:12px;">קבלו בדיקה של תיק הביטוח <span class="ins-scribble">בחינם!</span></div>' +
  '<div style="font-size:21px;font-weight:800;color:#1A1A2E;">גם מכוסים וגם חוסכים!</div>' +
  '</div>' +
  '<div class="ins-card" style="background:#eef4fb;border:1px solid #dce6f2;">' +
  '<div style="font-size:14px;font-weight:800;color:#2f6bb0;line-height:1.65;margin-bottom:14px;">לשירות ללא עלות של חיסכון משמעותי בביטוח ואיתור כפל ביטוחים – מלאו את הטופס</div>' +
  '<div style="border-top:1px solid #cdd8e6;padding-top:12px;font-size:14px;color:#7089a3;">בדיקה מקיפה בחינם ללקוחות <span style="border-bottom:3px solid #46c02a;padding-bottom:1px;">כל חברות הביטוח</span></div>' +
  '</div>' +
  '<div class="ins-card" style="background:#eef3fb;border:1px solid #dce6f2;">' +
  '<div style="font-size:16px;font-weight:800;color:#2f5fae;margin-bottom:8px;">הר הביטוח – הפקת דוח ובדיקה מקיפה</div>' +
  '<div style="font-size:14px;font-weight:700;color:#1A1A2E;margin-bottom:10px;">באמצעות <span style="display:inline-block;background:#1A1A2E;border-radius:4px;width:58px;height:11px;vertical-align:middle;"></span> סוכנות ביטוח מורשית</div>' +
  '<div style="font-size:12.5px;color:#5a6b82;line-height:1.65;">בתוך כמה רגעים תקבלו דוח מפורט על הביטוחים שלכם ותוכלו לבצע הוזלת מחירים, למנוע כפילויות ולעשות סדר ביטוחי. אז שנתחיל? <span class="ins-scribble">הבדיקה בחינם!</span></div>' +
  '</div>' +
  '<div class="ins-card" style="background:#241f47;">' +
  '<div style="font-size:18px;font-weight:800;color:#fff;margin-bottom:8px;">משלמים כפול על הביטוח?</div>' +
  '<div style="font-size:15px;font-weight:800;color:#fff;border-bottom:2px solid rgba(255,255,255,.45);display:inline-block;padding-bottom:2px;margin-bottom:12px;">הגיע הזמן לעשות סדר בתיק ולגלות כפל ביטוחים!</div>' +
  '<div style="font-size:12.5px;color:#c7c3dd;line-height:1.65;margin-bottom:14px;">זה לא סוד, רוב הישראלים משלמים אלפי שקלים בשנה על ביטוחים מיותרים או כפולים, בלי לדעת מה קורה בתיק הביטוחי ובלי לדעת מה מקבלים.</div>' +
  '<span style="display:inline-block;background:#f4d35e;color:#241f47;font-weight:800;font-size:13px;padding:9px 22px;border-radius:24px;">לבדיקה בחינם השאירו פרטים »</span>' +
  '</div>' +
  '</div>' +
  '</div>' +
  '<div class="intro-note" style="max-width:640px;margin:36px auto 0;font-size:17px;line-height:1.9;">' +
  '<p style="font-size:23px;font-weight:800;color:var(--primary);margin-bottom:18px;text-align:center;">"בדיקת ביטוחים בחינם"</p>' +
  '<p style="margin-bottom:16px;">בטח נתקלת בפרסום של שירות כזה עשרות פעמים לפחות.</p>' +
  '<p style="margin-bottom:16px;">תחשוב שאתה דג, ואתה רואה על שפת הנחל שני אנשים.<br>' +
  'האחד מחזיק ברישיון \'אופה\', והוא מוכר לדגים את הלחם. השני מחלק לדגים לחם <strong>בחינם</strong>. ' +
  'המודל העסקי שלו הוא לקבל כסף ממסעדות דגים... בכיס יש לו רישיון סוכן — אבל אתה מבין למי הוא מוכר.</p>' +
  '<p style="margin-bottom:16px;">וכבר הבנת שעל ביטוח אסור להתייעץ עם מי שירוויח יותר אם תקנה יותר ביטוחים. ' +
  'גם החוק מבין את זה — ואוסר עליו לייעץ. הוא איש מכירות.</p>' +
  '<p style="margin-bottom:0;">ואם אתה לא רוצה שימכרו אותך למסעדת דגים — בוא לייעוץ. ' +
  'שלם על הלחם, ותהיה רגוע שלא מכרו אותך.</p>' +
  '</div>' +
  '<div style="text-align:center;margin:32px auto 0;">' +
  '<a href="https://wa.me/972527700599" style="display:inline-block;background:#25D366;color:#fff;' +
  'padding:14px 34px;border-radius:8px;font-weight:700;font-size:16px;text-decoration:none;">' +
  '💬 פנה אלינו בוואטסאפ' +
  '</a>' +
  '</div>' +
  '</div></div>';

function buildInsuranceSection(hasTag11) {
  return { tagName: 'ביטוחים', html: hasTag11 ? INSURANCE_HTML_PLANNING : INSURANCE_HTML_DEFAULT };
}

// ====== עדכון המלצה: מניות ישראליות ======
// באנר שמוצמד לראש לשונית ההשקעה/פנסיה הרלוונטית למי שקיבל בעבר המלצה על מניות ישראליות (#8 / #10 / #11)
var ISRAELI_NOTICE_BANNER =
  '<div style="background:#FBEEEA;border-bottom:3px solid var(--accent,#D74E3C);padding:22px 0;">' +
  '<div class="container"><div style="max-width:900px;margin:0 auto;">' +
  '<div style="font-size:17px;font-weight:800;color:#B23A28;margin-bottom:10px;">⚠ עדכון המלצה — מניות ישראליות</div>' +
  '<p style="margin:0 0 10px;font-size:15px;line-height:1.8;color:#333;">בעבר המלצתי על השקעה במניות ישראליות. <strong>היום ההמלצה השתנתה</strong> — אני ממליץ <strong>שלא להשקיע</strong> בקרנות ובמסלולים שמשקיעים במניות ישראליות:</p>' +
  '<ol style="margin:0;padding-inline-start:20px;font-size:15px;line-height:1.8;color:#333;">' +
  '<li>מכפיל הרווח שלהן גבוה מדי — פגיעה בפוטנציאל התשואה העתידי וכן גורם סיכון.</li>' +
  '<li>מצב הנדל"ן בארץ בעייתי מאוד, ומשבר בענף הזה יקרין גם על ענפים אחרים.</li>' +
  '<li>התחזקות הדולר תפגע בחברות יצואניות.</li>' +
  '</ol></div></div></div>';

// לשונית "תיק השקעות" עצמאית למי שהתייעץ על ני"ע בלבד (#2) — ההודעה בלבד, ללא תיק מומלץ
var ISRAELI_NOTICE_TAB =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · תיק השקעות</div>' +
  '<h1>תיק השקעות</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream,#F8F6F3);padding:40px 0 60px;"><div class="container">' +
  '<div class="portfolio-card" style="padding:28px 32px;border-right:4px solid var(--accent,#D74E3C);max-width:720px;margin:0 auto;">' +
  '<div style="font-size:18px;font-weight:800;color:#B23A28;margin-bottom:14px;">עדכון המלצה — מניות ישראליות</div>' +
  '<p style="margin:0 0 12px;font-size:15px;line-height:1.8;">בעבר, כשהתייעצת איתי, המלצתי על השקעה במניות ישראליות. <strong>היום ההמלצה השתנתה</strong> — אני ממליץ שלא להשקיע בקרנות ובמסלולים שמשקיעים במניות ישראליות:</p>' +
  '<ol style="margin:0;padding-inline-start:20px;font-size:15px;line-height:1.8;">' +
  '<li>מכפיל הרווח שלהן גבוה מדי — פגיעה בפוטנציאל התשואה העתידי וכן גורם סיכון.</li>' +
  '<li>מצב הנדל"ן בארץ בעייתי מאוד, ומשבר בענף הזה יקרין גם על ענפים אחרים.</li>' +
  '<li>התחזקות הדולר תפגע בחברות יצואניות.</li>' +
  '</ol></div></div></div>';

// ====== לשונית "פנסיה והשתלמות" — הזמנה לתכנון פנסיוני (למי שאין #11) ======
var PENSION_INVITE_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · פנסיה והשתלמות</div>' +
  '<h1>פנסיה והשתלמות</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream,#F8F6F3);padding:48px 0 64px;"><div class="container">' +
  '<div class="portfolio-card" style="padding:30px 34px;max-width:680px;margin:0 auto;text-align:center;">' +
  '<div style="font-size:20px;font-weight:800;color:var(--primary,#1F4E79);margin-bottom:14px;">רוצה לוודא שהחיסכון הפנסיוני שלך בנוי נכון?</div>' +
  '<p style="margin:0 0 24px;font-size:16px;line-height:1.9;color:var(--text-secondary,#4A4A6A);">בתכנון פנסיוני אישי נעבור יחד על קרן הפנסיה, קרן ההשתלמות וקופות הגמל שלך — נבדוק מסלולים, דמי ניהול ופיזור סיכונים, ונבנה תוכנית שמתאימה בדיוק לך ולמטרות שלך.</p>' +
  '<a href="https://wa.me/972527700599" style="display:inline-block;background:#25D366;color:#fff;padding:14px 34px;border-radius:8px;font-weight:700;font-size:15px;text-decoration:none;">💬 לתיאום תכנון פנסיוני</a>' +
  '</div></div></div>';

// ====== לשונית IRA — טבלת השוואה + המלצת מעבר לניהול עצמאי (למי שאין #8) ======
var IRA_COMPARISON_STYLE =
  '<style>' +
  '.comparison-table{width:100%;border-collapse:collapse;margin:8px 0 18px;font-size:15px;}' +
  '.comparison-table th{background:var(--primary,#1F4E79);color:#fff;padding:12px 16px;text-align:right;font-weight:600;}' +
  '.comparison-table td{padding:12px 16px;border-bottom:1px solid var(--border,#E4E1DC);vertical-align:top;}' +
  '.comparison-table tr:nth-child(even) td{background:var(--bg-cream,#F8F6F3);}' +
  '.comparison-table .highlight{font-weight:700;color:var(--primary,#1F4E79);}' +
  '.comparison-table .check{color:var(--positive,#1a7f44);font-weight:700;}' +
  '.comparison-table .cross{color:var(--accent,#D74E3C);font-weight:700;}' +
  '</style>';

var IRA_COMPARISON_TABLE =
  '<div style="overflow-x:auto;"><table class="comparison-table"><thead><tr>' +
  '<th></th>' +
  '<th>מסלול מחקה S&amp;P 500</th>' +
  '<th>מסלול מחקה מדד ACWI<br><span style="font-weight:400;font-size:12px;">(כולל שווקים מתעוררים)</span></th>' +
  '<th>תיק IRA אופציונלי<br><span style="font-weight:400;font-size:12px;">(בניהול אישי)</span></th>' +
  '</tr></thead><tbody>' +
  '<tr><td class="highlight">חברות</td><td>כ-500</td><td>כ-2,500</td><td>כ-2,300</td></tr>' +
  '<tr><td class="highlight">מדינות</td><td><span class="cross">1</span></td><td><span class="check">47</span></td><td><span class="check">כ-47</span></td></tr>' +
  '<tr><td class="highlight">מטבעות</td><td><span class="cross">דולר בלבד</span></td><td><span class="check">סל מטבעות גלובלי</span></td><td><span class="check">כ-50% דולר, היתר מגודר לשקל</span></td></tr>' +
  '<tr><td class="highlight">משקל 9 החברות הגדולות</td><td><span class="cross">כ-39%</span></td><td>כ-25%</td><td><span class="check">כ-8%</span></td></tr>' +
  '<tr><td class="highlight">מכפיל רווח (P/E)</td><td><span class="cross">כ-23</span></td><td>כ-20</td><td><span class="check">כ-18</span></td></tr>' +
  '<tr><td class="highlight">אם ארה"ב מדשדשת עשור</td><td><span class="cross">כל החיסכון מדשדש איתה</span></td><td><span class="check">המשקל מתעדכן אוטומטית לטובת מי שמוביל</span></td><td><span class="check">מתעדכן אוטומטית, ופחות תלות בקומץ ענקיות</span></td></tr>' +
  '</tbody></table></div>' +
  '<p style="font-size:12px;color:#999;margin:0 0 6px;">נתונים נכונים לדצמבר 2026. מקורות: Slickcharts, stockanalysis.com. מכפיל רווח (P/E): S&amp;P 500 לפי VOO (~23), ACWI (~20).</p>';

function buildIraPromo(hasTag11) {
  var discount = hasTag11
    ? '<div style="margin-top:18px;padding:14px 18px;background:#eafaf0;border-right:4px solid var(--positive,#1a7f44);border-radius:8px;font-size:15px;font-weight:700;color:#0f5c30;">🎁 50% הנחה ללקוחות תכנון פיננסי על צירוף ל-IRA.</div>'
    : '';
  return '<div class="content-hero"><div class="container">' +
    '<div class="eyebrow">אזור לקוחות · IRA</div>' +
    '<h1>ניהול עצמאי (IRA)</h1>' +
    '</div></div>' +
    '<div style="background:var(--bg-cream,#F8F6F3);padding:40px 0 60px;"><div class="container">' +
    IRA_COMPARISON_STYLE + IRA_COMPARISON_TABLE +
    '<div class="portfolio-card" style="padding:26px 30px;max-width:760px;margin:22px auto 0;line-height:1.9;font-size:15px;">' +
    '<p style="margin:0 0 12px;">אם יש לך צבירה של <strong>75,000 ש"ח ומעלה</strong> בקרן השתלמות (לא של עובדי הוראה) או בקופת גמל פנסיונית (לא גמל להשקעה) — אני ממליץ שתשקול להעביר אותה לקופה בניהול עצמאי.</p>' +
    '<p style="margin:0 0 12px;">בדרך זו תוכל לפזר את הסיכונים בצורה <strong>הרבה יותר טובה</strong> ממה שניתן לפזר באמצעות המסלולים הסטנדרטיים, ולהערכתי להשיג גם תשואה גבוהה יותר בטווח הארוך.</p>' +
    '<p style="margin:0 0 12px;">מעבר לכך, דמי הניהול שלך יהיו נמוכים יותר.</p>' +
    '<p style="margin:0;">קרא עוד על IRA בדף <a href="/investment/ira/" style="color:var(--primary,#1F4E79);font-weight:600;">pensya.info/investment/ira</a>.</p>' +
    discount +
    '</div></div></div>';
}

// טאב חיסכון לכל ילד — מוצג לכל הלקוחות
var CHILD_SAVINGS_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · המלצות אישיות</div>' +
  '<h1>חיסכון לכל ילד</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream,#F8F6F3);padding:40px 0 60px;">' +
  '<div class="container">' +
  '<div style="max-width:720px;margin:0 auto 28px;background:#E8F5EC;border:1px solid #BFE3CC;' +
  'border-right:6px solid #1a7f44;border-radius:10px;padding:22px 26px;font-size:19px;line-height:1.9;color:#14532d;">' +
  'ההמלצה העדכנית שלי היא <strong>מסלול הלכה של אינפיניטי</strong>.' +
  '</div>' +
  '<div style="display:flex;flex-direction:column;gap:24px;max-width:720px;margin:0 auto;">' +

    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:12px;">בחירת קופה עבור תינוק חדש</div>' +
    '<p style="margin:0 0 12px;font-size:15px;line-height:1.8;color:var(--text-secondary);">' +
    'ניתן לבצע עד גיל <strong>6 חודשים</strong>. כדי להצטרף לקופה יש להיכנס לאתר הביטוח הלאומי, ' +
    'לבחור באפשרות <strong>\'קופת גמל\'</strong>, לאחר מכן <strong>\'אינפיניטי\'</strong>, ובמסלול לבחור <strong>\'הלכה\'</strong>.' +
    '</p>' +
    '<a href="https://b2b.btl.gov.il/BTL.ILG.Payments/tochnitchisachonyeledinfo.aspx" target="_blank" rel="noopener" ' +
    'style="display:inline-block;background:var(--primary,#1F4E79);color:#fff;padding:12px 26px;border-radius:8px;' +
    'font-weight:700;font-size:15px;text-decoration:none;">לבחירת קופה באתר הביטוח הלאומי</a>' +
    '</div>' +

    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:12px;">שינוי קופת גמל עבור ילד שנמצא בתכנית אחרת</div>' +
    '<p style="margin:0 0 12px;font-size:15px;line-height:1.8;color:var(--text-secondary);">' +
    'מי שהצטרף לקופת גמל אחרת — באופן אקטיבי, או שפשוט לא בחר בשום קופה ושויך לאחת מברירות המחדל — ' +
    'ומעוניין להעביר את הילד שלו ל<strong>אינפיניטי הלכה</strong>, יכול לעשות זאת דרך הקישור הבא.' +
    '</p>' +
    '<a href="https://app.tepez.co.il/c/6097ade9e3ee910d97204c3b/run/" target="_blank" rel="noopener" ' +
    'style="display:inline-block;background:var(--primary,#1F4E79);color:#fff;padding:12px 26px;border-radius:8px;' +
    'font-weight:700;font-size:15px;text-decoration:none;">למעבר לאינפיניטי הלכה</a>' +
    '</div>' +

    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:12px;">לא יודעים היכן הכסף של הילד?</div>' +
    '<p style="margin:0 0 12px;font-size:15px;line-height:1.8;color:var(--text-secondary);">' +
    'אם אינכם יודעים באיזו תכנית הכסף של הילד שלכם נמצא היום, תוכלו לבדוק זאת באתר הביטוח הלאומי.' +
    '</p>' +
    '<a href="https://b2b.btl.gov.il/BTL.ILG.Payments/TochnitChisachonYeledListForm.aspx?fromInfo=637974648200395114" ' +
    'target="_blank" rel="noopener" ' +
    'style="display:inline-block;background:var(--primary,#1F4E79);color:#fff;padding:12px 26px;border-radius:8px;' +
    'font-weight:700;font-size:15px;text-decoration:none;">לבדיקת התכנית של הילד</a>' +
    '</div>' +

  '</div>' +
  '<div class="intro-note" style="max-width:720px;margin:28px auto 0;font-size:15px;line-height:1.8;">' +
  '<strong>הערה:</strong> אם החיסכון של הילד נמצא בבנק — אפשר להעביר לאינפיניטי (או קופת גמל אחרת) רק את ההפקדות מכאן ואילך.' +
  '</div>' +
  '</div></div>';

var CHILD_SAVINGS_SECTION = { tagName: 'חיסכון לכל ילד', html: CHILD_SAVINGS_HTML };

// ====== טיפ ששווה המון כסף: קופת גמל פנסיונית במעמד עצמאי ======
// פריט תפריט לבעלי תגית תכנון פיננסי (#11) בלבד. התוכן מתוך המסמך "טיפ שיכול להיות שווה לכם המון כסף" (7.12.26).
// התרשים המשפחתי בנוי ב-HTML (אותו תרשים שהיה בדף הנכות שהוסר), לא כתמונה.
var GEMEL_TIP_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · טיפ</div>' +
  '<h1>שלח לחמך על פני המים</h1>' +
  '<p style="font-size:17px;font-weight:500;opacity:.9;margin:6px 0 2px;line-height:1.6;">פעולה קטנה היום, שעשויה להיות שווה לכם הרבה מאוד כסף בעתיד</p>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream,#F8F6F3);padding:40px 0 60px;">' +
  '<div class="container">' +
  '<style>' +
  '.gt-wrap{max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:24px;}' +
  '.gt-action{background:#E5F2F7;border:1px solid #c9e2ee;border-right:6px solid var(--primary,#007DA8);border-radius:10px;padding:22px 26px;font-size:19px;line-height:1.8;color:var(--text,#1A1A2E);}' +
  '.gt-action strong{color:var(--primary,#007DA8);}' +
  '.gt-emph{font-weight:800;font-size:1.3em;color:var(--primary,#007DA8);text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:4px;}' +
  '.gt-lead{font-size:17px;font-weight:700;margin-top:12px;}' +
  '.gt-benefit{display:flex;gap:18px;align-items:flex-start;padding:24px 28px;}' +
  '.gt-num{flex:0 0 44px;width:44px;height:44px;border-radius:50%;background:var(--primary,#007DA8);color:#fff;font-weight:800;font-size:20px;display:flex;align-items:center;justify-content:center;}' +
  '.gt-benefit p{margin:0;font-size:16px;line-height:1.8;color:var(--text,#1A1A2E);}' +
  '.gt-card{padding:28px 32px;}' +
  '.gt-card p{margin:0 0 14px;font-size:15px;line-height:1.85;color:var(--text-secondary,#4A4A6A);}' +
  '.gt-card p:last-of-type{margin-bottom:0;}' +
  '.gt-fd{background:var(--bg-cream,#F8F6F3);border:1px solid var(--border,#E4E1DC);border-radius:12px;padding:24px 16px;margin:22px 0 0;text-align:center;}' +
  '.gt-fd-title{font-weight:700;font-size:16px;color:var(--primary,#007DA8);margin-bottom:22px;}' +
  '.gt-fd-tree{display:flex;flex-direction:column;align-items:center;}' +
  '.gt-fd-gen{display:flex;align-items:center;justify-content:center;gap:10px;}' +
  '.gt-fd-main{background:#fff;border:1.5px solid var(--primary,#007DA8);color:var(--primary,#007DA8);border-radius:8px;padding:10px 20px;font-weight:700;font-size:16px;min-width:132px;text-align:center;box-shadow:var(--shadow-sm,0 1px 3px rgba(0,0,0,.08));}' +
  '.gt-fd-main.you{background:var(--accent,#D74E3C);border-color:var(--accent,#D74E3C);color:#fff;}' +
  '.gt-fd-plus{color:var(--text-meta,#6B6B8A);font-weight:700;font-size:15px;}' +
  '.gt-fd-spouse{background:#E5F2F7;border:1px solid var(--border,#E4E1DC);color:var(--text-secondary,#4A4A6A);border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600;white-space:nowrap;}' +
  '.gt-fd-link{width:2px;height:20px;background:var(--primary,#007DA8);opacity:.35;}' +
  '@media(max-width:520px){.gt-fd-main{min-width:104px;font-size:14px;padding:8px 12px;}.gt-fd-spouse{font-size:12px;padding:6px 10px;}.gt-fd-gen{gap:6px;}.gt-benefit{padding:20px 18px;gap:12px;}.gt-card{padding:22px 20px;}}' +
  '</style>' +
  '<div class="gt-wrap">' +

    '<div class="gt-action">' +
    'פתחו <strong>עוד היום</strong> קופת גמל פנסיונית <span class="gt-emph">במעמד עצמאי</span> ' +
    '(אין צורך שיהיה לכם תיק עצמאי ברשויות המס!), והפקידו אליה סכום סמלי. <strong>אפילו 100 ₪.</strong>' +
    '<div class="gt-lead">בעתיד זה יוכל לאפשר לכם:</div>' +
    '</div>' +

    '<div class="portfolio-card gt-benefit">' +
    '<div class="gt-num">1</div>' +
    '<p>להפקיד סכום גדול, שניתן יהיה לנייד אותו לתוך קרן פנסיה מקיפה, בכדי לקבל: ' +
    '<strong>(א)</strong> פנסיה גבוהה יותר, <strong>(ב)</strong> פטורה ממס הכנסה.</p>' +
    '</div>' +

    '<div class="portfolio-card gt-benefit">' +
    '<div class="gt-num">2</div>' +
    '<p>ייתכן שזה יאפשר לכם לפתוח תיק השקעות עם <strong>פטור מלא ממס רווחי הון, ללא מגבלת סכום!</strong></p>' +
    '</div>' +

    '<div class="portfolio-card gt-card">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:12px;">איך פותחים את הקופה?</div>' +
    '<p>מספיקה הפקדה של <strong>100 ₪</strong>, ולכן מסלול ההשקעה ודמי הניהול ממש לא חשובים. ' +
    'מה שחשוב זה <strong>לזכור את הייעוד של הקופה</strong>, ולא לאחד אותה בעתיד אל תוך המוצר הפנסיוני העיקרי.</p>' +
    '<a href="https://lpsplatformp.migdal.co.il/LPS_SiteWeb/#/index/176c?formid=176c" target="_blank" rel="noopener" ' +
    'style="display:inline-block;margin-top:16px;background:var(--primary,#007DA8);color:#fff;padding:12px 26px;border-radius:8px;font-weight:700;font-size:15px;text-decoration:none;">לפתיחת קופת גמל במגדל</a>' +
    '</div>' +

    '<div class="portfolio-card gt-card">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:14px;">הרחבה על 1: פנסיה גבוהה יותר, ופטורה ממס הכנסה</div>' +
    '<p>קרן פנסיה מקיפה היא המוצר הפנסיוני שממנו נרצה לקבל את הפנסיה, מכיוון שלפנסיונרים של קרן הפנסיה המקיפה מובטחת תשואה של ' +
    '<strong>5.15% + מדד על 60% מהכסף</strong>. הבטחת התשואה הזו מאפשרת לקרן לתת קצבה גבוהה יותר על כל סכום שהאדם צבר, ' +
    'והקצבה ממנה גם תהיה יציבה יותר (הפנסיה מושפעת מהתשואות שמושגות על הכסף).</p>' +
    '<p>בגלל שהבטחת התשואה היא סוג של סבסוד, המדינה מגבילה את הסכום שניתן להכניס בכל חודש או בכל שנה אל קרן הפנסיה המקיפה. ' +
    'המגבלה לניוד ממוצר פנסיוני אחר היא המגבלה החודשית כפול 12 כפול מספר השנים מאז נפתחה הקופה שאותה רוצים לנייד. ' +
    'כך למשל, מי שפתח קופת גמל עצמאית בגיל 30 והפקיד בה 100 ₪, יוכל להפקיד אליה בגיל 60 <strong>כ-2,000,000 ₪</strong> ' +
    'ולנייד את הכסף לתוך קרן פנסיה מקיפה.</p>' +
    '<p>לאחר מכן הוא יוכל לקבל מקרן הפנסיה קצבה (כאמור, גבוהה ויציבה יותר מזו שמשולמת ממוצרים פנסיוניים אחרים). ' +
    'אבל מכיוון שבמועד הפקדת הכספים אל קופת הגמל הוא כמעט ולא יקבל על ההפקדה הטבות מס, הקצבה שתשולם מקרן הפנסיה תהיה ' +
    '<strong>פטורה ממס הכנסה</strong> (כן, גם על קצבת פנסיה משלמים מס הכנסה). כן, כבר בגיל 60.</p>' +
    '</div>' +

    '<div class="portfolio-card gt-card">' +
    '<div class="portfolio-name" style="font-size:18px;margin-bottom:14px;">הרחבה על 2: תיק השקעות פטור ממס רווחי הון</div>' +
    '<p>לאדם שפתח קופת גמל, ולאחר מכן נקבעה נכות של 75% לו או לאחד מקרוביו שבתרשים, יש את הזכות למשוך כספי תגמולים ללא מס, בלי תקרה. ' +
    'אם תפתחו היום קופה כזו, ואם בעתיד (לאחר פתיחת הקופה) תוכר נכות לאחד מאלו המופיעים בתרשים, ' +
    'תוכלו להפקיד כל סכום לקופה ולמשוך אותו <strong>ללא מס רווחי הון, בכל עת!</strong></p>' +
    '<div class="gt-fd">' +
    '<div class="gt-fd-title">נכות צמיתה בשיעור של 75% ומעלה אצל אחד מאלה עשויה לזכות אותך בפטור ממס במשיכת כספי תגמולים</div>' +
    '<div class="gt-fd-tree">' +
    '<div class="gt-fd-gen"><span class="gt-fd-main">סב / סבתא</span><span class="gt-fd-plus">+</span><span class="gt-fd-spouse">בן/ת זוג</span></div>' +
    '<div class="gt-fd-link"></div>' +
    '<div class="gt-fd-gen"><span class="gt-fd-main">הורה</span><span class="gt-fd-plus">+</span><span class="gt-fd-spouse">בן/ת זוג</span></div>' +
    '<div class="gt-fd-link"></div>' +
    '<div class="gt-fd-gen"><span class="gt-fd-main you">אתה (החוסך/ת)</span><span class="gt-fd-plus">+</span><span class="gt-fd-spouse">בן/ת זוג</span></div>' +
    '<div class="gt-fd-link"></div>' +
    '<div class="gt-fd-gen"><span class="gt-fd-main">בן / בת</span><span class="gt-fd-plus">+</span><span class="gt-fd-spouse">בן/ת זוג</span></div>' +
    '<div class="gt-fd-link"></div>' +
    '<div class="gt-fd-gen"><span class="gt-fd-main">נכד / נכדה</span><span class="gt-fd-plus">+</span><span class="gt-fd-spouse">בן/ת זוג</span></div>' +
    '</div>' +
    '</div>' +
    '</div>' +

    '<div class="intro-note" style="margin:0;font-size:15px;">לשאלות על הטיפ: ' +
    '<a href="https://wa.me/972527700599?text=' + encodeURIComponent('איתן שלום, יש לי שאלה על הטיפ של קופת הגמל במעמד עצמאי') + '" target="_blank" rel="noopener" style="color:var(--primary);font-weight:600;">וואטסאפ</a> ' +
    'או <a href="tel:+972527700599" style="color:var(--primary);font-weight:600;">052-770-0599</a>.</div>' +

  '</div>' +
  '</div></div>';

var GEMEL_TIP_SECTION = { tagName: 'שלח לחמך על פני המים', html: GEMEL_TIP_HTML };

// ====== זהירות הונאת ביטוח ======
// פריט תפריט לכל הלקוחות (7.12.26). התוכן מתוך המסמך "זהירות הונאה בביטוח". התמונות ב-/clients/files/platinum-*.jpg
var FRAUD_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · אזהרה</div>' +
  '<h1>זהירות: הונאת ביטוח</h1>' +
  '</div></div>' +
  '<div style="background:var(--bg-cream,#F8F6F3);padding:40px 0 60px;">' +
  '<div class="container">' +
  '<div style="max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:24px;">' +

    '<div style="background:#FBEEEA;border:1px solid #f1cfc7;border-right:6px solid var(--accent,#D74E3C);border-radius:10px;padding:22px 26px;font-size:17px;line-height:1.85;color:#333;">' +
    'בחודשים האחרונים נתקלתי מקרוב בהונאה בתחום הביטוח.<br>' +
    'אני לא מפרסם את זה בפומבי, מכיוון שאינני מעוניין להיתבע.' +
    '</div>' +

    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<p style="margin:0 0 14px;font-size:15px;line-height:1.85;color:var(--text-secondary);">' +
    'ישנן חברות שמתחזות לקופ"ח כללית ו/או לחברות ביטוח, ומוכרות לאנשים מבוגרים <strong>\'כתבי שירות\'</strong>, ' +
    'תוך יצירת מצג שווא כאילו מדובר בביטוח, וכאילו הביטוח הוא מטעם קופת החולים.</p>' +
    '<p style="margin:0;font-size:15px;line-height:1.85;color:var(--text-secondary);">' +
    'החברה בה נתקלתי הציגה את עצמה מולי כמי שמחליפה את הביטוח הסיעודי שהראל ניהלה עבור חברי קופת חולים כללית. ' +
    'בכדי להצליח להטעות, החברה בה נתקלתי קוראת לעצמה <strong>פלטינום</strong>, ולשירות <strong>פלטינום משלים</strong>.</p>' +
    '<img src="/clients/files/platinum-charges.jpg" alt="פירוט חיובים בכרטיס אשראי: פלטינום רפואה משלימה בע&quot;מ, 496 ש&quot;ח בחודש" loading="lazy" ' +
    'style="display:block;width:100%;height:auto;margin-top:20px;border:1px solid var(--border,#E4E1DC);border-radius:8px;">' +
    '<div style="font-size:13px;color:var(--text-meta);margin-top:8px;text-align:center;">כך זה נראה בפירוט כרטיס האשראי</div>' +
    '</div>' +

    '<div style="background:#fff;border:2px solid var(--accent,#D74E3C);border-radius:12px;padding:24px 28px;">' +
    '<p style="margin:0 0 12px;font-size:16px;line-height:1.85;color:var(--text);">' +
    'החברה הזו ודומותיה מתמקדות באוכלוסייה המבוגרת, מכיוון שקל יותר להטעות את האוכלוסייה הזו.</p>' +
    '<p style="margin:0;font-size:18px;line-height:1.8;font-weight:800;color:#B23A28;">' +
    'אני ממליץ שתעברו עם הוריכם על פירוט כרטיסי האשראי, ותוודאו שלא מכרו להם את ההונאה הזו.</p>' +
    '</div>' +

    '<div class="portfolio-card" style="padding:28px 32px;">' +
    '<p style="margin:0;font-size:15px;line-height:1.85;color:var(--text-secondary);">' +
    'לאחר השיחה שלי עם החברה הזו גיליתי שהתפרסמה עליה כתבה, אבל זה כמובן לא מנע ממנה לנסות להמשיך לעשוק אנשים תמימים.</p>' +
    '<img src="/clients/files/platinum-article.jpg" alt="כותרת כתבה ב-mako: מלכודת הפלטינום" loading="lazy" ' +
    'style="display:block;width:100%;height:auto;margin-top:20px;border:1px solid var(--border,#E4E1DC);border-radius:8px;">' +
    '<div style="font-size:13px;color:var(--text-meta);margin-top:8px;text-align:center;">mako, 19.5.2026</div>' +
    '</div>' +

  '</div>' +
  '</div></div>';

var FRAUD_SECTION = { tagName: 'זהירות הונאת ביטוח', html: FRAUD_HTML };

// כשעוברים ללשונית — מבקשים מהדף המוטמע לדווח גובה מחדש (ה-iframe מודד נכון רק כשהוא גלוי)
function pingActiveFrame(panelsDiv) {
  var frame = panelsDiv.querySelector('.tab-panel-active iframe');
  if (!frame || !frame.contentWindow) return;
  [0, 250, 800].forEach(function(t) {
    setTimeout(function() {
      try { frame.contentWindow.postMessage({ pensyaPing: 1 }, '*'); } catch (e) {}
      if (clientEmail) {
        try { frame.contentWindow.postMessage({ pensyaHint: clientEmail }, location.origin); } catch (e) {}
      }
    }, t);
  });
}

// ====== מחשבון פנסיה משפחתי — לבעלי תגית תכנון פיננסי (#11) ======
var PENSION_CALC_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · כלי אישי</div>' +
  '<h1>מחשבון פנסיה משפחתי</h1>' +
  '</div></div>' +
  '<iframe src="/clients/tools/pension/" class="pensya-calc-frame" title="מחשבון פנסיה משפחתי" ' +
  'style="display:block;width:100%;border:0;height:1600px;background:#F8F6F2"></iframe>';

var PENSION_CALC_SECTION = { tagName: 'הפנסיה שלי', html: PENSION_CALC_HTML };

// ====== מחשבון יעדי חיסכון — לבעלי תגית תכנון פיננסי (#11) ======
var SAVINGS_CALC_HTML =
  '<div class="content-hero"><div class="container">' +
  '<div class="eyebrow">אזור לקוחות · כלי אישי</div>' +
  '<h1>מחשבון יעדי חיסכון</h1>' +
  '</div></div>' +
  '<iframe src="/clients/tools/savings/" class="pensya-calc-frame" title="מחשבון יעדי חיסכון" ' +
  'style="display:block;width:100%;border:0;height:2200px;background:#F8F6F2"></iframe>';

var SAVINGS_CALC_SECTION = { tagName: 'החסכונות שלי', html: SAVINGS_CALC_HTML };

// הדף המוטמע מדווח על גובהו — מותחים את ה-iframe בהתאם (רק מאותו מקור)
window.addEventListener('message', function (ev) {
  if (!ev || ev.origin !== location.origin) return;
  if (!ev.data || typeof ev.data.pensyaCalcHeight !== 'number') return;
  var frames = document.querySelectorAll('iframe.pensya-calc-frame');
  for (var i = 0; i < frames.length; i++) {
    if (frames[i].contentWindow === ev.source) {
      frames[i].style.height = Math.max(600, Math.min(20000, ev.data.pensyaCalcHeight)) + 'px';
      break;
    }
  }
});

function buildSections(data) {
  // רשימה ריקה נשארת ריקה — ראה ההערה למעלה. אין fallback.
  var origTags = (data.tags && data.tags.length > 0) ? data.tags : [];
  var has = function(id) { return origTags.some(function(t) { return t.id === id; }); };
  var hasTag2  = has(2);
  var hasTag8  = has(8);
  var hasTag10 = has(10);
  var hasTag11 = has(11);

  if (data.sections && data.sections.length > 0) {
    var lead = (hasTag11 ? [PENSION_CALC_SECTION, SAVINGS_CALC_SECTION] : []).concat([GEMEL_TIP_SECTION, FRAUD_SECTION]);
    var extra = [buildInsuranceSection(hasTag11), DONATIONS_SECTION, CHILD_SAVINGS_SECTION];
    return Promise.resolve(lead.concat(data.sections).concat(extra));
  }

  // שולפים תוכן רק לתגיות שיש ללקוח דף תוכן אישי עבורן
  return Promise.all([
    hasTag11 ? fetchTagHtml(11) : Promise.resolve(null),
    hasTag8  ? fetchTagHtml(8)  : Promise.resolve(null),
    hasTag10 ? fetchTagHtml(10) : Promise.resolve(null)
  ]).then(function(r) {
    var html11 = r[0], html8 = r[1], html10 = r[2];
    var sections = [];

    // 1. הפנסיה שלי + החסכונות שלי — לבעלי תכנון פיננסי, הלשוניות הימניות ביותר
    if (hasTag11) { sections.push(PENSION_CALC_SECTION); sections.push(SAVINGS_CALC_SECTION); }

    // 1א. שלח לחמך על פני המים + זהירות הונאת ביטוח: לכל הלקוחות (מ-7.12.26), מיד אחרי המחשבונים
    sections.push(GEMEL_TIP_SECTION);
    sections.push(FRAUD_SECTION);

    // 2. פנסיה והשתלמות — לכולם
    sections.push({
      tagName: 'פנסיה והשתלמות',
      html: (hasTag11 && html11) ? (ISRAELI_NOTICE_BANNER + html11) : PENSION_INVITE_HTML
    });

    // 2. IRA — לכולם
    sections.push({
      tagName: 'IRA',
      html: (hasTag8 && html8) ? (ISRAELI_NOTICE_BANNER + html8) : buildIraPromo(hasTag11)
    });

    // 3. ביטוחים — לכולם
    sections.push(buildInsuranceSection(hasTag11));

    // 4. תיק השקעות — לכולם
    var portfolioHtml;
    if (hasTag10 && html10) {
      portfolioHtml = ISRAELI_NOTICE_BANNER + html10;         // בעל תיק ני"ע — התיק שלו + הודעת מניות ישראליות
    } else if (hasTag2) {
      portfolioHtml = ISRAELI_NOTICE_TAB;                     // התייעץ בלבד (#2) — הודעה בלבד
    } else {
      portfolioHtml = PROMO_HTML;                             // ברירת מחדל — הזמנה לפתוח תיק
    }
    sections.push({ tagName: 'תיק השקעות', html: portfolioHtml });

    // 5. זיכוי על תרומות — לכולם
    sections.push(DONATIONS_SECTION);

    // 6. חיסכון לכל ילד — לכולם
    sections.push(CHILD_SAVINGS_SECTION);

    return sections;
  });
}

(function checkSession() {
  var saved = sessionStorage.getItem('pensya_client_auth');
  if (!saved) return;
  try {
    var parsed = JSON.parse(saved);
    if (parsed.sections && parsed.sections.length > 0) {
      clientEmail = parsed.email || null;
      buildUI(parsed.sections, parsed.name);
    } else {
      sessionStorage.removeItem('pensya_client_auth');
    }
  } catch(e) {
    sessionStorage.removeItem('pensya_client_auth');
  }
})();

document.getElementById('auth-form').addEventListener('submit', function(e) {
  e.preventDefault();
  clearError();

  var email = document.getElementById('email-input').value.trim().toLowerCase();
  var phone = normalizePhone(document.getElementById('phone-input').value);

  if (!email || !phone) { showError('נא למלא מייל וטלפון.'); return; }

  setLoading(true);

  var url = APPS_SCRIPT_URL +
    '?email=' + encodeURIComponent(email) +
    '&phone=' + encodeURIComponent(phone) +
    '&token=' + encodeURIComponent(AUTH_TOKEN);

  // fetchAuth מטפל בעצמו באיטיות של גוגל ובכישלונות חולפים (ראו ההערה מעליו)
  var authAnswered = false;
  fetchAuth(url, function onSlow() {
    showNotice('השרת של גוגל מגיב לאט כרגע — ממשיכים לנסות ברקע. זה עשוי לקחת עד כשתי דקות.');
  })
    .then(function(data) {
      authAnswered = true;
      clearError();   // מסיר את הודעת "השרת איטי" אם הוצגה
      if (!data.success) {
        showError('הפרטים לא זוהו. ודא שהמייל והטלפון זהים לאלו שמסרת בפתיחת החשבון.');
        return;
      }
      clientEmail = email;
      clearCalcCaches();   // כניסה חדשה מתחילה נקי — גם אם קודם היה לקוח אחר בלשונית הזו
      return buildSections(data).then(function(sections) {
        sessionStorage.setItem('pensya_client_auth', JSON.stringify({ name: data.name, email: email, sections: sections }));
        buildUI(sections, data.name);
      });
    })
    .catch(function(err) {
      if (authAnswered) {   // הזיהוי הצליח, הכישלון הוא בבניית התוכן — לא בעיית תקשורת
        try { console.error('clients: content build failed', err); } catch (e) {}
        showError('הזיהוי הצליח אך טעינת התוכן נכשלה — רענן את הדף ונסה שוב.');
        return;
      }
      showError('השרת לא הגיב גם אחרי כמה ניסיונות. זו תקלה זמנית בצד של גוגל — נסה שוב בעוד כמה דקות, או פנה לאיתן בוואטסאפ.');
    })
    .finally(function() {
      setLoading(false);
    });
});
