// gate.js — v21 | אזור לקוחות: זיהוי מול ה-CRM ותצוגת הלשוניות. אין כאן שום תוכן.
// v18 (6.10.26): כניסה עמידה מול Apps Script — בקשות מקבילות (hedging), ניסיונות חוזרים והודעת "השרת איטי" (ראו fetchAuth)
// v21 (7.12.26): כל התוכן (HTML של כל הלשוניות + תמונות) עבר לפרויקט ה-Apps Script של הפורטל.
//   השרת מחזיר רק את הלשוניות שהתגיות של הלקוח מתירות, ורק אחרי זיהוי (api=2).
//   תמונות (img[data-asset]) נטענות מהשרת כשהלשונית נפתחת, באותו זיהוי.
//   מקור התוכן: "אתר\clients-private\content". אין להחזיר לכאן HTML של תוכן, ואין להפנות ל-/clients/content או /clients/files.

const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzDTXhB6W_xNLW644t7hdzjGmMtU_7rsLoVNTxD9B_9No5OJ-QW3hXdzkutSxuYSI46/exec';
const AUTH_TOKEN      = 'pensya-ira-2024';

// המייל שדרכו הלקוח נכנס לאזור הלקוחות — מועבר למחשבון יעדי החיסכון
// כ-hint לחלון ההתחברות של גוגל, כדי שהחשבון המוצע יהיה החשבון הזה.
var clientEmail = null;
var clientPhone = null;   // נשמר רק בלשונית הזו (sessionStorage), לטעינת תמונות מהשרת

// ⚠️ אין ברירת מחדל לתגיות. לקוח שחוזר מה-CRM בלי אף תגית הוא לקוח בלי תגיות,
// והוא אמור לראות את התוכן הפרסומי — לא את התוכן שמיועד לבעלי תגית.
// (עד 18.8.26 הייתה כאן רשימת KNOWN_TAGS = [8, 10] ששימשה fallback, וגרמה
//  ללקוח חסר תגיות לראות את תוכן ה-IRA ותיק ההשקעות האמיתי. אין להחזיר אותה.)


// לשוניות המחשבונים מציגות את מועד השמירה האחרון לגיליון (נשמר ב-localStorage
// על ידי המחשבון עצמו, באותו origin). כשאין שמירה — אין תאריך.
var CALC_SAVE_KEYS = { 'הפנסיה שלי': 'pensya-pension-saved', 'החסכונות שלי': 'pensya-savings-saved' };
function tabDateFor(s) {
  if (CALC_SAVE_KEYS[s.tagName]) {
    var d = null;
    try { d = localStorage.getItem(CALC_SAVE_KEYS[s.tagName]); } catch (e) {}
    return d || '';
  }
  return s.updated || '';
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
    loadPanelAssets(only);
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
      loadPanelAssets(panelsDiv.querySelector('.tab-panel-active'));
      pingActiveFrame(panelsDiv);
      scrollToPanelTop(panelsDiv);
    });
  });

  loadPanelAssets(panelsDiv.querySelector('.tab-panel-active'));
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
      if (k && (k.indexOf('pensya-calc-cache::') === 0 || k.indexOf('pensya-asset::') === 0)) kill.push(k);
    }
    for (i = 0; i < kill.length; i++) sessionStorage.removeItem(kill[i]);
  } catch (e) {}
}


// ====== תמונות מהשרת ======
// בתוכן מופיע <img data-asset="שם"> בלי src. כשהלשונית נפתחת, מבקשים מהשרת את כל התמונות
// החסרות שלה בבקשה אחת, עם אותו זיהוי של הכניסה. נשמרות ב-sessionStorage עד היציאה.
var assetMem = {};
function assetGet(k) {
  if (assetMem[k]) return assetMem[k];
  try { return sessionStorage.getItem('pensya-asset::' + k); } catch (e) { return null; }
}
function assetPut(k, v) {
  assetMem[k] = v;
  try { sessionStorage.setItem('pensya-asset::' + k, v); } catch (e) {}
}
var assetPending = {};
function loadPanelAssets(panel) {
  if (!panel) return;
  var need = [];
  panel.querySelectorAll('img[data-asset]').forEach(function(img) {
    if (img.getAttribute('src')) return;
    var k = img.getAttribute('data-asset'), v = assetGet(k);
    if (v) img.src = v; else if (need.indexOf(k) === -1 && !assetPending[k]) need.push(k);
  });
  if (!need.length || !clientEmail || !clientPhone) return;
  need.forEach(function(k) { assetPending[k] = true; });
  var url = APPS_SCRIPT_URL + '?asset=' + encodeURIComponent(need.join(',')) +
    '&email=' + encodeURIComponent(clientEmail) + '&phone=' + encodeURIComponent(clientPhone) +
    '&token=' + encodeURIComponent(AUTH_TOKEN);
  fetchAuth(url)
    .then(function(d) {
      var got = (d && d.success && d.assets) || {};
      Object.keys(got).forEach(function(k) { assetPut(k, got[k]); });
      document.querySelectorAll('img[data-asset]').forEach(function(img) {
        var v = got[img.getAttribute('data-asset')];
        if (v && !img.getAttribute('src')) img.src = v;
      });
    })
    .catch(function(err) { try { console.error('clients: assets failed', err); } catch (e) {} })
    .finally(function() { need.forEach(function(k) { delete assetPending[k]; }); });
}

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

(function checkSession() {
  var saved = sessionStorage.getItem('pensya_client_auth');
  if (!saved) return;
  try {
    var parsed = JSON.parse(saved);
    if (parsed.v === 21 && parsed.sections && parsed.sections.length > 0) {
      clientEmail = parsed.email || null;
      clientPhone = parsed.phone || null;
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
    '&token=' + encodeURIComponent(AUTH_TOKEN) +
    '&api=2';   // השרת מחזיר את התוכן עצמו (sections) — ראו ההערה בראש הקובץ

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
      if (!Array.isArray(data.sections)) throw new Error('server returned no sections');
      clientEmail = email;
      clientPhone = phone;
      clearCalcCaches();   // כניסה חדשה מתחילה נקי — גם אם קודם היה לקוח אחר בלשונית הזו
      try {
        sessionStorage.setItem('pensya_client_auth', JSON.stringify({ v: 21, name: data.name, email: email, phone: phone, sections: data.sections }));
      } catch (e) {}
      buildUI(data.sections, data.name);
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
