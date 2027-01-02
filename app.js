/* DOMINOS UNIVERSE — نموذج تجريبي (البيانات على السيرفر وتشترك بين كل الأجهزة) */
(() => {
  'use strict';

  const TOKEN_KEY = 'du_student_token';
  const SUP_KEY = 'du_sup_token';
  // الصفحات الثابتة على GitHub (github.io) تكلّم نفس السيرفر على freebuff.site
  const API_BASE = location.hostname === 'mouhamadaminhajiali13-code.github.io' ? 'https://dominos-universe-dbi9o1.freebuff.site' : '';
  const POLL_MS = 4000;
  const BEST_LIMIT = 3;
  const ROTATE_MS = 9000;
  const YEARS = ['السنة الأولى', 'السنة الثانية', 'السنة الثالثة', 'السنة الرابعة', 'السنة الخامسة'];
  // صفحة المشرف والشاشة الخاصة (/admin) منفصلة عن صفحة الطالب (/)
  const IS_ADMIN = document.body.dataset.admin === '1' || /^\/admin(\.html)?\/?$/.test(location.pathname);

  const LEVELS = [
    { min: 0,   name: 'الحجر الأول' },
    { min: 50,  name: 'أول دفعة' },
    { min: 150, name: 'سلسلة' },
    { min: 300, name: 'سقوط متسلسل' },
    { min: 600, name: 'الدومينو الكبير' },
  ];

  const TYPES = {
    think:     { ar: 'تفكير', sub: 'حل مشكلة أو لغز' },
    decide:    { ar: 'قرار',  sub: 'ماذا لو؟' },
    create:    { ar: 'إبداع', sub: 'فكرة أو تصميم' },
    community: { ar: 'مجتمع', sub: 'تعاون ومبادرة' },
  };

  // خيارات زر اقتراح المهمة: المادة والمستوى
  const AI_SUBJECTS = ['فيزياء', 'كيمياء', 'رياضيات', 'أحياء', 'حاسوب وهندسة', 'طب وعلوم صحية', 'اقتصاد وإدارة', 'لغة عربية', 'لغة إنجليزية', 'مهارات جامعية وحياة يومية'];

  const PIPS = {
    1: [[.5, .5]],
    2: [[.28, .28], [.72, .72]],
    3: [[.28, .28], [.5, .5], [.72, .72]],
    4: [[.28, .28], [.72, .28], [.28, .72], [.72, .72]],
    5: [[.28, .28], [.72, .28], [.5, .5], [.28, .72], [.72, .72]],
    6: [[.3, .26], [.7, .26], [.3, .5], [.7, .5], [.3, .74], [.7, .74]],
  };

  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // تنظيف مدخلات النماذج: حذف محارف التحكم والمحارف الخفية (اتجاه النص) وتحديد الطول
  const clean = (s, max = 0) => {
    let v = String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
      .trim();
    if (max > 0) v = v.slice(0, max);
    return v;
  };
  const uid = () => 'x' + Math.random().toString(36).slice(2, 8);
  const pad = (n) => String(n).padStart(2, '0');

  function dominoSVG(a, b = 0, cls = '') {
    const dots = (n, y0) => (PIPS[n] || []).map(([x, y]) =>
      `<circle cx="${(4 + x * 32).toFixed(1)}" cy="${(y0 + y * 26).toFixed(1)}" r="3.1"/>`).join('');
    return `<svg class="dom ${esc(cls)}" viewBox="0 0 40 64" aria-hidden="true">` +
      `<rect x="2" y="2" width="36" height="60" rx="7"/>` +
      `<line x1="7" y1="32" x2="33" y2="32"/>` +
      `<g>${dots(a, 4)}${dots(b, 34)}</g></svg>`;
  }

  // ---------- data (server: قاعدة بيانات مشتركة بين كل الأجهزة) ----------
  let ME = '';
  let state = null;      // حالة عامة + بيانات الطالب الحالي (لو مسجّل دخول)
  let sup = null;        // حالة المشرف (كل الإجابات) — بس بعد كلمة السر
  let studentToken = '';
  let supToken = '';
  let authMode = 'login';
  let view = IS_ADMIN ? 'supervisor' : 'student';
  let screenIndex = 0;
  let screenPaused = false;
  let screenTimer = null;
  let rejectId = null;
  let reportId = null;
  let draft = { missionId: null, text: '', choice: null, studentId: '' };
  let pendingState = null;
  let pendingSup = null;
  let supTab = 'review';          // تبويب لوحة المشرف: review | reports | missions | content | students | weekly | settings
  let supNavOpen = false;         // قائمة أقسام لوحة المشرف الجانبية (سلايد من اليمين)
  let screenChrome = false;       // أزرار التحكم بالشاشة (مخفية عن الطلاب افتراضياً)
  let screenChromeTaps = [];      // نقرات متتابعة على الشعار لكشف الأزرار
  let screenChromeTimer = null;
  let annEditId = null;           // إعلان قيد التعديل
  let rejOpen = false;            // قائمة المرفوضة مفتوحة
  let rejFilter = '';              // بحث الإجابات المرفوضة
  let bulkSel = new Set();        // إجابات محددة بانتظار المراجعة (إجراءات جماعية)
  let bulkRejectIds = [];         // إجابات للرفض الجماعي
  let apprFilter = { mission: '', q: '' };
  let missionEditId = null; // مهمة قيد التعديل (مفتوحة أو مجدولة)
  let supDraft = { annTitle: '', annBody: '', idea: {} }; // مسودة حقول المشرف غير المنشورة (تنجى من التحديث التلقائي)
  const MISSION_DRAFT_KEY = 'du_mission_draft_v1';
  const AI_HISTORY_KEY = 'du_ai_history_v1';
  const NOTIF_KEY = 'du_notif_seen_';
  const ANSWER_DRAFT_KEY = 'du_answer_draft_v1';
  let polling = false;
  let studentSig = '';            // بصمة آخر رسم لصفحة الطالب (لتفادي إعادة الرسم بلا داعي)
  let notifInitFor = '';          // آخر طالب حسبنا إشعاراته
  let notifUnreadIds = new Set(); // إشعارات غير مقروءة آخر مرة (لكشف الجديد وإظهار تنبيه)
  let prevXpFor = '';             // لمين كان آخر رسم (لحركة زيادة النقاط)
  let prevXpVal = 0;
  let prevSubStates = {};         // حالة إجابات الطالب آخر رسم (لكشف الاعتماد الجديد)
  let newlyApprovedIds = new Set(); // إجابات انعتمدت هلق (لحركة الظهور)

  async function api(method, path, body, useSup = false) {
    const headers = { 'content-type': 'application/json' };
    const token = useSup ? supToken : studentToken;
    if (token) headers['x-session'] = token;
    const res = await fetch(API_BASE + path, {
      method, headers, cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) {
      const err = new Error(data.error || 'صار خطأ. جرّب مرة ثانية.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function clearStudentSession() {
    studentToken = '';
    authMode = 'login';
    try { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
  }

  function clearSupSession() {
    supToken = '';
    sup = null;
    pendingSup = null;
    missionEditId = null;
    annEditId = null;
    supDraft = { annTitle: '', annBody: '', idea: {} };
    try { sessionStorage.removeItem(SUP_KEY); } catch (e) { /* ignore */ }
  }

  // خروج المشرف أو انتهاء جلسته → الرجوع لصفحة الطالب وإخفاء التبويبات
  function leaveSup() {
    clearSupSession();
    renderAll();
    showView('student');
  }

  function applyState(next) {
    state = next;
    if (studentToken && !state.student) clearStudentSession();
    ME = state.student ? state.student.id : '';
    renderAll();
  }

  async function loadPublic() {
    const d = await api('GET', '/api/state');
    pendingState = null;
    applyState(d);
    return d;
  }

  async function refreshPublic() {
    try { await loadPublic(); } catch (e) { /* ignore */ }
  }

  async function act(method, path, body) {
    try {
      const r = await api(method, path, body);
      pendingState = null;
      applyState(r.state);
      if (r.message) toast(r.message);
      return true;
    } catch (e) {
      if (e.status === 401 && studentToken) {
        clearStudentSession();
        await refreshPublic();
        toast('انتهت جلستك. سجّل الدخول من جديد.');
        return false;
      }
      toast(e.message || 'صار خطأ. جرّب مرة ثانية.');
      return false;
    }
  }

  async function actSup(method, path, body) {
    try {
      const r = await api(method, path, body, true);
      pendingSup = null;
      if (r.sup) sup = r.sup;
      renderAll();
      if (r.message) toast(r.message);
      await refreshPublic();
      return true;
    } catch (e) {
      if (e.status === 401) {
        leaveSup();
        toast('انتهت جلسة المشرف. ادخل كلمة السر من جديد.');
        return false;
      }
      toast(e.message || 'صار خطأ. جرّب مرة ثانية.');
      return false;
    }
  }

  // مسودة الإجابة تتحفظ على الجهاز حتى لو سكّر الطالب الصفحة أو رجع بعدين
  function readAnswerDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(ANSWER_DRAFT_KEY) || 'null');
      if (d && typeof d === 'object' && typeof d.missionId === 'string') {
        return { missionId: d.missionId, text: String(d.text || ''), choice: d.choice || null, studentId: d.studentId || '' };
      }
    } catch (e) { /* ignore */ }
    return { missionId: null, text: '', choice: null, studentId: '' };
  }
  function saveAnswerDraft() {
    try {
      if (draft.text || draft.choice) localStorage.setItem(ANSWER_DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(ANSWER_DRAFT_KEY);
    } catch (e) { /* ignore */ }
  }
  function clearAnswerDraft() {
    draft = { missionId: null, text: '', choice: null, studentId: '' };
    try { localStorage.removeItem(ANSWER_DRAFT_KEY); } catch (e) { /* ignore */ }
  }

  // رسائل خطأ تحت الحقول
  function setFieldErr(form, name, msg) {
    if (!form) return;
    const el = $('[data-err="' + name + '"]', form);
    if (el) { el.textContent = msg || ''; el.hidden = !msg; }
    const input = form.querySelector('[name="' + name + '"]');
    if (input) input.classList.toggle('invalid', !!msg);
  }
  function clearFieldErrs(form) {
    if (!form) return;
    $$('[data-err]', form).forEach((el) => { el.textContent = ''; el.hidden = true; });
    $$('.invalid', form).forEach((el) => el.classList.remove('invalid'));
  }
  function fieldErrFocus(form, name) {
    const el = form.querySelector('[name="' + name + '"]');
    if (el && el.focus) { try { el.focus(); } catch (e) { /* ignore */ } }
  }

  function isTypingElsewhere() {
    const a = document.activeElement;
    return !!(a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && !a.closest('.answer-box'));
  }

  // يجيب آخر البيانات من السيرفر كل بضع ثوانٍ حتى تشترك الأجهزة
  // ما نطلب شي والتنبويب مخفي (توفير بطارية وإنترنت على الهاتف)
  async function poll() {
    if (polling || !state || document.hidden) return;
    if (pendingState) {
      if (isTypingElsewhere()) return;
      const n = pendingState;
      pendingState = null;
      // بيانات معلّقة وصلت قبل إجراء أحدث: ما نرجّع الواجهة للخلف
      if (!state || (Number(n.rev) || 0) >= (Number(state.rev) || 0)) applyState(n);
      return;
    }
    if (pendingSup) {
      if (isTypingElsewhere()) return;
      const n = pendingSup;
      pendingSup = null;
      if (!sup || (Number(n.rev) || 0) >= (Number(sup.rev) || 0)) { sup = n; renderAll(); }
      return;
    }
    polling = true;
    try {
      const res = await fetch(API_BASE + '/api/state', { headers: studentToken ? { 'x-session': studentToken } : {}, cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.rev !== state.rev) {
          if (isTypingElsewhere()) pendingState = d;
          else applyState(d);
        }
      }
      if (IS_ADMIN && supToken && view === 'supervisor') {
        const r2 = await fetch(API_BASE + '/api/supervisor/state', { headers: { 'x-session': supToken }, cache: 'no-store' });
        if (r2.status === 401) {
          leaveSup();
        } else if (r2.ok) {
          const d2 = await r2.json();
          if (!sup || d2.rev !== sup.rev) {
            if (isTypingElsewhere()) pendingSup = d2;
            else { sup = d2; renderAll(); }
          }
        }
      }
    } catch (e) { /* ignore */ }
    polling = false;
  }

  const mission = (id) => state.missions.find((m) => m.id === id);
  const currentMission = () => state.missions.find((m) => m.state === 'open') || null;
  const closedMissions = () => state.missions.filter((m) => m.state === 'closed').sort((a, b) => b.closesAt - a.closesAt);
  const xpBase = (m) => m.difficulty * 10;
  const choiceLabel = (m, id) => (m && m.options ? (m.options.find((o) => o.id === id) || {}).label || '' : '');

  function levelOf(xp) {
    let i = 0;
    for (let k = 0; k < LEVELS.length; k++) if (xp >= LEVELS[k].min) i = k;
    return i;
  }

  function fmtWhen(ms) {
    try {
      return new Date(ms).toLocaleString('ar', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return new Date(ms).toLocaleString(); }
  }

  function fmtLeft(ms) {
    if (ms <= 0) return 'انتهى الوقت';
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const mi = Math.floor((s % 3600) / 60);
    const se = s % 60;
    if (d > 0) return `${d} يوم و${h} ساعة`;
    return `${pad(h)}:${pad(mi)}:${pad(se)}`;
  }

  const expiredHandled = new Set(); // مهام خلص وقتها وعملنا تحديث للواجهة بعدها
  function tickCountdowns() {
    let refreshStudent = false, refreshSup = false, refreshScreen = false;
    $$('[data-countdown]').forEach((el) => {
      const m = mission(el.dataset.countdown);
      if (!m) return;
      const left = m.state === 'open' ? m.closesAt - Date.now() : -1;
      el.textContent = left > 0 ? fmtLeft(left) : 'انتهى الوقت';
      if (left > 0) expiredHandled.delete(m.id);
      if (m.state === 'open' && left <= 0 && !expiredHandled.has(m.id)) {
        expiredHandled.add(m.id);
        if (view === 'student') refreshStudent = true;
        else if (view === 'supervisor') refreshSup = true;
        else if (view === 'screen') refreshScreen = true;
      }
    });
    if (refreshStudent) renderStudent();
    if (refreshSup && !isTypingElsewhere()) renderSupervisor();
    if (refreshScreen) renderScreen();
  }

  let toastTimer = null;
  function toast(msg, ms = 3600) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  // ---------- STUDENT: إشعارات ----------
  function notifSeenKey() { return NOTIF_KEY + ME; }
  function readNotifSeen() {
    try { return Number(localStorage.getItem(notifSeenKey()) || 0) || 0; } catch (e) { return 0; }
  }
  function studentNotifications(mine) {
    const out = [];
    for (const x of mine) {
      const m = mission(x.missionId);
      const title = m ? m.title : 'مهمة';
      if (x.state === 'approved') out.push({ id: x.id + ':ok', at: x.reviewedAt || x.at, kind: 'ok', text: `اعتُمدت إجابتك على «${title}»`, sub: `+${x.xp || 0} نقطة` });
      if (x.state === 'rejected') out.push({ id: x.id + ':rej', at: x.reviewedAt || x.at, kind: 'bad', text: `رُفضت إجابتك على «${title}»`, sub: x.reason || '' });
      if (x.best && x.bestAt) out.push({ id: x.id + ':best', at: x.bestAt, kind: 'gold', text: `إجابتك على «${title}» صارت اختيار المشرفين`, sub: `+${x.bestXp || 15} نقطة` });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, 8);
  }

  // ---------- STUDENT ----------
  function statusPill(sub) {
    if (sub.state === 'pending') return '<span class="pill warn">بانتظار المراجعة</span>';
    if (sub.state === 'approved') {
      return '<span class="pill ok">معتمدة</span>' + (sub.best ? ' <span class="pill gold">اختيار المشرفين</span>' : '');
    }
    return '<span class="pill bad">مرفوضة</span>';
  }

  function submissionCard(sub, showTitle) {
    const m = mission(sub.missionId);
    return `<div class="sub-card${newlyApprovedIds.has(sub.id) ? ' pop-ok' : ''}">
      <div class="sub-head">
        ${showTitle && m ? `<b>${esc(m.title)}</b>` : ''}
        <span class="sub-state">${statusPill(sub)}</span>
      </div>
      <p class="sub-body">${esc(sub.content)}</p>
      ${sub.state === 'rejected' && sub.reason ? `<p class="sub-reason"><b>سبب الرفض:</b> ${esc(sub.reason)}</p>` : ''}
      ${sub.state === 'pending' ? `<ol class="steps" aria-label="مراحل الإجابة">
        <li class="done">أرسلت إجابتك</li>
        <li class="now">المشرف يراجعها</li>
        <li>تظهر على الشاشة بعد الاعتماد</li>
      </ol>` : ''}
      ${sub.state === 'approved' && !showTitle ? `<ol class="steps" aria-label="مراحل الإجابة">
        <li class="done">أرسلت إجابتك</li>
        <li class="done">اعتمدها المشرف</li>
        <li class="done">على الشاشة</li>
      </ol>` : ''}
    </div>`;
  }

  function answerForm(m, prev) {
    const redo = !!(prev && prev.state === 'rejected');
    const old = redo ? esc(prev.content || '') : '';
    const head = redo
      ? '<h3>إجابتك المعدّلة</h3><p class="sub-note" style="margin:-4px 0 0">المشرف رفض إجابتك الأولى. عدّلها وأرسلها من جديد.</p>'
      : '<h3>إجابتك</h3>';
    const btnTxt = redo ? 'أرسل الإجابة المعدّلة' : 'أرسل إجابتي';
    const len = Number(m.maxLen) > 0 ? Math.floor(Number(m.maxLen)) : 200;
    if (m.format === 'choice') {
      const opts = m.options.map((o) =>
        `<label class="opt"><input type="radio" name="choice" value="${esc(o.id)}" required${redo && prev.choice === o.id ? ' checked' : ''}><span>${esc(o.label)}</span></label>`).join('');
      return `<form class="card answer-box" id="answer-form" novalidate>
        ${head}
        <fieldset class="opts"><legend class="sr-only">اختر قراراً</legend>${opts}</fieldset>
        <label class="lbl" for="answer-text">برّر اختيارك بجملة</label>
        <textarea id="answer-text" name="text" rows="2" maxlength="200" required placeholder="ليش هذا القرار؟">${old}</textarea>
        <p class="field-err" data-err="text" hidden></p>
        <div class="answer-foot"><span class="answer-info"><em class="draft-note" data-draft-note hidden>المسودة محفوظة ✓</em><span class="counter" data-counter>0 / 200</span></span><button class="btn primary" type="submit">${btnTxt}</button></div>
      </form>`;
    }
    return `<form class="card answer-box" id="answer-form" novalidate>
      ${head}
      <label class="lbl" for="answer-text">اكتب إجابتك</label>
      <textarea id="answer-text" name="text" rows="4" maxlength="${len}" required placeholder="جملتان أو ثلاث تكفي…">${old}</textarea>
      <p class="field-err" data-err="text" hidden></p>
      <div class="answer-foot"><span class="answer-info"><em class="draft-note" data-draft-note hidden>المسودة محفوظة ✓</em><span class="counter" data-counter>0 / ${len}</span></span><button class="btn primary" type="submit">${btnTxt}</button></div>
    </form>`;
  }

  function bindAnswerForm(cur) {
    const form = $('#answer-form');
    if (!form) return;
    const ta = $('#answer-text', form);
    const counter = $('[data-counter]', form);
    const note = $('[data-draft-note]', form);
    const max = Number(cur.maxLen) > 0 ? Math.floor(Number(cur.maxLen)) : 200;
    const keepDraft = () => {
      const c = form.querySelector('input[name="choice"]:checked');
      draft = { missionId: cur.id, text: ta.value, choice: c ? c.value : null, studentId: ME };
      saveAnswerDraft();
    };
    const upd = () => {
      if (counter) counter.textContent = `${ta.value.length} / ${max}`;
      if (note) note.hidden = !ta.value.trim();
    };
    if (draft.missionId === cur.id && (!draft.studentId || draft.studentId === ME)) {
      ta.value = draft.text || '';
      if (draft.choice) {
        $$('input[name="choice"]', form).forEach((r) => { if (r.value === draft.choice) r.checked = true; });
      }
    }
    ta.addEventListener('input', () => { keepDraft(); upd(); setFieldErr(form, 'text', ''); });
    $$('input[name="choice"]', form).forEach((r) => r.addEventListener('change', () => { keepDraft(); setFieldErr(form, 'text', ''); }));
    upd();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFieldErrs(form);
      if (!ta.value.trim()) {
        setFieldErr(form, 'text', cur.format === 'choice' ? 'اكتب تبريرك بجملة قبل الإرسال.' : 'اكتب إجابتك أولاً.');
        fieldErrFocus(form, 'text');
        return;
      }
      const choiceEl = form.querySelector('input[name="choice"]:checked');
      if (cur.format === 'choice' && !choiceEl) {
        setFieldErr(form, 'text', 'اختر قراراً أولاً.');
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      const ok = await act('POST', '/api/submissions', {
        missionId: cur.id, content: clean(ta.value), choice: choiceEl ? choiceEl.value : null,
      });
      if (ok) clearAnswerDraft();
      else if (btn) btn.disabled = false;
    });
  }

  // ---------- STUDENT: تغيير الرمز السري ----------
  function openPinDialog() {
    const d = $('#pin-dialog');
    if (!d) return;
    const f = $('#pin-form');
    if (f) { f.reset(); clearFieldErrs(f); }
    if (d.showModal) d.showModal();
  }

  async function submitPinChange(e) {
    e.preventDefault();
    const f = $('#pin-form');
    if (!f) return;
    clearFieldErrs(f);
    const cur = $('#pin-cur').value.trim();
    const n1 = $('#pin-new').value.trim();
    const n2 = $('#pin-new2').value.trim();
    if (!/^\d{4,6}$/.test(cur)) { setFieldErr(f, 'cur', 'اكتب رمزك الحالي (4 إلى 6 أرقام).'); fieldErrFocus(f, 'cur'); return; }
    if (!/^\d{4,6}$/.test(n1)) { setFieldErr(f, 'new', 'الرمز الجديد لازم يكون من 4 إلى 6 أرقام.'); fieldErrFocus(f, 'new'); return; }
    if (n1 === cur) { setFieldErr(f, 'new', 'الرمز الجديد لازم يختلف عن القديم.'); fieldErrFocus(f, 'new'); return; }
    if (n1 !== n2) { setFieldErr(f, 'new2', 'الرمزين الجديدين مش متطابقين.'); fieldErrFocus(f, 'new2'); return; }
    const btn = f.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const r = await api('POST', '/api/auth/change-pin', { currentPin: cur, newPin: n1 });
      const d = $('#pin-dialog');
      if (d && d.open) d.close();
      f.reset();
      toast(r.message || 'تغيّر رمزك السري.');
    } catch (err) {
      if (err.status === 401 && studentToken) {
        const d = $('#pin-dialog');
        if (d && d.open) d.close();
        clearStudentSession();
        await refreshPublic();
        toast('انتهت جلستك. سجّل الدخول من جديد.');
        return;
      }
      if (err.status === 400) {
        const msg = err.message || 'تحقق من الرمز.';
        const field = msg.includes('الحالي') ? 'cur' : 'new';
        setFieldErr(f, field, msg);
        fieldErrFocus(f, field);
      } else {
        toast(err.message || 'صار خطأ. جرّب مرة ثانية.');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function resetStudentPin(alias) {
    if (!window.confirm(`نصفّر رمز «${alias}»؟ الرمز القديم ما عاد يشتغل.`)) return;
    try {
      const r = await api('POST', '/api/supervisor/students/reset-pin', { alias }, true);
      window.alert(`الرمز الجديد لـ «${alias}»: ${r.pin}\n\nخبّره فيه، ويقدر يغيّره من صفحته.`);
      toast(r.message || 'تصفّر الرمز السري.');
    } catch (e) {
      if (e.status === 401) {
        leaveSup();
        toast('انتهت جلسة المشرف. ادخل كلمة السر من جديد.');
        return;
      }
      toast(e.message || 'صار خطأ. جرّب مرة ثانية.');
    }
  }

  // ---------- STUDENT: تسجيل الدخول ----------
  async function logoutStudent() {
    try { await api('POST', '/api/auth/logout'); } catch (e) { /* ignore */ }
    clearStudentSession();
    clearAnswerDraft();
    await refreshPublic();
    toast('خرجت من حسابك.');
  }

  function bindAuthForm(login) {
    const form = $('#auth-form');
    if (!form) return;
    $$('input', form).forEach((inp) => inp.addEventListener('input', () => setFieldErr(form, inp.name, '')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFieldErrs(form);
      const alias = clean(form.alias.value, 20);
      const pin = form.pin.value.trim();
      if (alias.length < 2 || alias.length > 20) { setFieldErr(form, 'alias', 'الاسم المستعار لازم يكون بين حرفين و20 حرفاً.'); fieldErrFocus(form, 'alias'); return; }
      let major = '';
      if (!login) {
        major = clean(form.major.value, 30);
        if (major.length < 2 || major.length > 30) { setFieldErr(form, 'major', 'اكتب تخصصك (حرفين على الأقل).'); fieldErrFocus(form, 'major'); return; }
      }
      if (!/^\d{4,6}$/.test(pin)) { setFieldErr(form, 'pin', 'الرمز لازم يكون من 4 إلى 6 أرقام.'); fieldErrFocus(form, 'pin'); return; }
      const body = { alias, pin };
      if (!login) {
        const pin2 = form.pin2.value.trim();
        if (pin2 !== pin) { setFieldErr(form, 'pin2', 'الرمزين مش متطابقين.'); fieldErrFocus(form, 'pin2'); return; }
        body.major = major;
        body.year = form.year.value;
      }
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        const r = await api('POST', login ? '/api/auth/login' : '/api/auth/register', body);
        studentToken = r.token;
        try { sessionStorage.setItem(TOKEN_KEY, studentToken); localStorage.setItem('du_last_alias', clean(r.student.alias, 20)); } catch (e) { /* ignore */ }
        pendingState = null;
        if (r.state) applyState(r.state); else await loadPublic();
        toast(login ? `أهلاً ${r.student.alias}` : `أهلاً ${r.student.alias}. حسابك جاهز، احفظ اسمك ورمزك للدخول من هاتف ثاني.`);
      } catch (err) {
        toast(err.message || 'صار خطأ. جرّب مرة ثانية.');
        if (btn) btn.disabled = false;
      }
    });
  }

  function renderStudentAuth() {
    const login = authMode === 'login';
    studentSig = '';
    notifInitFor = '';
    notifUnreadIds = new Set();
    let lastAlias = '';
    try { lastAlias = localStorage.getItem('du_last_alias') || ''; } catch (e) { /* ignore */ }
    const yearsOpts = YEARS.map((y) => `<option value="${y}">${y}</option>`).join('');
    $('#view-student').innerHTML = `
      <div class="auth-wrap">
        <section class="card auth-card">
          <h1 class="page-title">${login ? 'سجّل دخولك' : 'اعمل حساباً جديداً'}</h1>
          <p class="page-lead" style="margin:0">${login
            ? 'ادخل باسمك المستعار ورمزك السري. نفس الاسم والرمز يفتحوا حسابك من أي هاتف.'
            : 'اختار اسماً مستعاراً ورمزاً سرياً من 4 إلى 6 أرقام. الاسم المستعار هو اللي يظهر على الشاشة، والرمز بتحتاجه للدخول من هاتف ثاني.'}</p>
          <form id="auth-form" class="auth-form" novalidate>
            <label class="lbl" for="auth-alias">الاسم المستعار</label>
            <input type="text" id="auth-alias" name="alias" maxlength="20" minlength="2" required autocomplete="username" placeholder="مثال: قمر">
            <p class="field-err" data-err="alias" hidden></p>
            ${login ? '' : `
            <label class="lbl" for="auth-major">تخصصك</label>
            <input type="text" id="auth-major" name="major" maxlength="30" minlength="2" required placeholder="مثال: فيزياء">
            <p class="field-err" data-err="major" hidden></p>
            <label class="lbl" for="auth-year">سنتك الدراسية</label>
            <select id="auth-year" name="year">${yearsOpts}</select>`}
            <label class="lbl" for="auth-pin">الرمز السري</label>
            <input type="password" id="auth-pin" name="pin" inputmode="numeric" maxlength="6" required autocomplete="${login ? 'current-password' : 'new-password'}" placeholder="من 4 إلى 6 أرقام">
            <p class="field-err" data-err="pin" hidden></p>
            ${login ? '' : `
            <label class="lbl" for="auth-pin2">أعد كتابة الرمز</label>
            <input type="password" id="auth-pin2" name="pin2" inputmode="numeric" maxlength="6" required placeholder="نفس الرمز مرة ثانية">
            <p class="field-err" data-err="pin2" hidden></p>`}
            <button class="btn primary" type="submit">${login ? 'دخول' : 'سجّلني وابدأ'}</button>
          </form>
          <p class="auth-switch">${login ? 'ما عندك حساب بعد؟' : 'عندك حساب من قبل؟'}
            <button type="button" class="link-btn" data-act="auth-switch">${login ? 'اعمل حساباً جديداً' : 'سجّل دخولك'}</button></p>
          ${login && lastAlias ? `<p class="auth-hint">آخر مرة دخلت باسم «${esc(lastAlias)}». <button type="button" class="link-btn" data-act="fill-alias">املأ الاسم</button></p>` : ''}
          ${login ? '<p class="auth-hint">نسيت رمزك؟ اطلب من المشرف يصفّره لك، وبعدها غيّره من صفحتك.</p>' : ''}
        </section>
      </div>`;
    bindAuthForm(login);
  }

  function renderStudent(force) {
    if (!state) return;
    if (!studentToken || !state.student) { renderStudentAuth(); return; }
    const s = state.student;
    if (draft.studentId && draft.studentId !== ME) clearAnswerDraft();
    const li = levelOf(s.xp);
    const lv = LEVELS[li];
    const nx = LEVELS[li + 1];
    const pct = nx ? Math.min(100, Math.round(((s.xp - lv.min) / (nx.min - lv.min)) * 100)) : 100;
    const nextText = nx ? `بعدك ${nx.min - s.xp} نقطة على «${nx.name}»` : 'وصلت لأعلى مستوى';
    const cur = currentMission();
    const expired = cur ? Date.now() > cur.closesAt : false;
    const mine = state.submissions.filter((x) => x.authorId === ME).sort((a, b) => b.at - a.at);
    const myCur = cur ? mine.find((x) => x.missionId === cur.id) : null;
    const wkStart = state.weekStart || 0;

    // إذا ما تغيّر شي ظاهر للطالب، ما نعيد كتابة الصفحة (ما ترجّ/تومض أثناء القراءة)
    const sig = JSON.stringify([
      ME, s.alias, s.major, s.year, s.xp, state.weekXp || 0, state.weeklyCap || 100, wkStart,
      state.missions,
      mine.map((x) => [x.id, x.missionId, x.state, x.content, x.reason || '', x.best, x.xp, x.at, x.reviewedAt || 0]),
      state.submissions.filter((x) => x.state === 'approved').map((x) => [x.id, x.author, x.content, x.best, x.reviewedAt || x.at]),
      state.badges.map((b) => [b.id, b.name, b.desc, b.gold]),
      state.userBadges, state.xpEvents, state.announcements, state.leaderboard || [], expired ? 1 : 0,
      readNotifSeen(),
    ]);
    if (!force && sig === studentSig && $('#view-student .student-grid')) return;
    studentSig = sig;

    // إشعارات الطالب: اعتماد/رفض إجابته أو اختيار المشرفين
    const seen = readNotifSeen();
    const notis = studentNotifications(mine);
    const unreadIds = new Set(notis.filter((n) => n.at > seen).map((n) => n.id));
    const freshIds = new Set();
    if (notifInitFor === ME) {
      const fresh = notis.filter((n) => unreadIds.has(n.id) && !notifUnreadIds.has(n.id));
      if (fresh.length) toast(fresh[0].text + (fresh[0].sub ? ' · ' + fresh[0].sub : ''), 5000);
      fresh.forEach((n) => freshIds.add(n.id));
    }
    notifInitFor = ME;
    notifUnreadIds = unreadIds;
    // حركات خفيفة: زيادة النقاط أو اعتماد إجابة جديدة
    const xpUp = prevXpFor === ME && s.xp > prevXpVal;
    prevXpFor = ME; prevXpVal = s.xp;
    newlyApprovedIds = new Set();
    for (const x of mine) if (prevSubStates[x.id] === 'pending' && x.state === 'approved') newlyApprovedIds.add(x.id);
    prevSubStates = Object.fromEntries(mine.map((x) => [x.id, x.state]));

    let missionHTML = '';
    if (!cur) {
      missionHTML = '<div class="card m-msg"><p class="muted" style="margin:0">ما في مهمة مفتوحة حالياً. انتظر المهمة الجاية.</p></div>';
    } else {
      const t = TYPES[cur.type];
      missionHTML = `<article class="mission-tile">
        <div class="mt-side">
          <span class="mt-type">${t.ar}</span>
          <span class="pips" aria-label="الصعوبة ${cur.difficulty} من 3">${[1, 2, 3].map((i) => `<i class="${i <= cur.difficulty ? '' : 'off'}"></i>`).join('')}</span>
        </div>
        <div class="mt-body">
          <h2>${esc(cur.title)}</h2>
          <p>${esc(cur.desc)}</p>
          <div class="mt-meta">
            <span>تغلق خلال <b data-countdown="${esc(cur.id)}"></b></span>
            <span>${xpBase(cur)} نقطة عند الاعتماد</span>
            <span>${cur.participants ? `${cur.participants} طالب شاركوا فيها` : 'كون أول واحد يشارك'}</span>
            ${myCur ? '<span class="mt-done">قدّمت إجابتك ✓</span>' : ''}
          </div>
        </div>
      </article>`;
      if (expired) {
        missionHTML += '<div class="card m-msg"><p class="muted" style="margin:0">انتهى وقت المشاركة في هذه المهمة.</p></div>';
        if (myCur) missionHTML += submissionCard(myCur, false);
      } else if (myCur && myCur.state === 'rejected') {
        missionHTML += submissionCard(myCur, false);
        missionHTML += answerForm(cur, myCur);
      } else if (myCur) {
        missionHTML += submissionCard(myCur, false);
      } else {
        missionHTML += answerForm(cur);
      }
    }

    const shown = state.submissions
      .filter((x) => x.state === 'approved' && (x.reviewedAt || x.at) >= wkStart)
      .sort((a, b) => (b.reviewedAt || b.at) - (a.reviewedAt || a.at))
      .slice(0, 4);
    const screenCard = `<section class="card screen-card">
        <h3>على الشاشة هالأسبوع</h3>
        ${shown.length ? `<div class="stack">${shown.map((x) => `<div class="sub-card">
            <div class="sub-head"><b>${esc(x.author)}</b>${x.best ? '<span class="pill gold">اختيار المشرفين</span>' : ''}</div>
            <p class="sub-body">${esc(x.content)}</p>
            ${x.authorId === ME ? '' : `<button type="button" class="link-btn report-link" data-act="report-open" data-id="${esc(x.id)}">إبلاغ عن هذه الإجابة</button>`}
          </div>`).join('')}</div>` : '<p class="muted" style="margin:0;font-size:14px">ما في إجابات معتمدة هالأسبوع بعد.</p>'}
        <p class="muted" style="margin:10px 0 0;font-size:12.5px">إذا شفت محتوى غير مناسب، بلّغ عنه والمشرف بيراجعه.</p>
      </section>`;

    const wkUsed = Math.max(0, state.weekXp || 0);
    const wkCap = state.weeklyCap || 100;
    const wkLeft = Math.max(0, wkCap - wkUsed);
    const wkPct = Math.min(100, Math.round((wkUsed / wkCap) * 100));
    const wkTxt = wkLeft > 0 ? `باقي لك ${wkLeft} نقطة على السقف الأسبوعي` : 'وصلت للسقف الأسبوعي — نقاط جديدة بتبلّش الأسبوع الجاي';

    const lb = state.leaderboard || [];
    const lbCard = `<section class="card lb-card">
        <h3>أفضل الطلاب</h3>
        ${lb.length ? `<ol class="lb-list">${lb.map((r, i) => `<li class="${r.me ? 'me' : ''}">
            <span class="lb-rank ${i < 3 ? 'top' : ''}">${i + 1}</span>
            <b>${esc(r.alias)}${r.me ? ' <em>(أنت)</em>' : ''}</b>
            <span class="lb-xp" dir="ltr">${r.xp}</span>
          </li>`).join('')}</ol>` : '<p class="muted" style="margin:0;font-size:14px">ما في نقاط بعد.</p>'}
        <p class="muted" style="margin:10px 0 0;font-size:12.5px">الترتيب حسب مجموع النقاط والأسماء مستعارة.</p>
      </section>`;

    const notifCard = notis.length ? `<section class="card notif-card">
        <div class="notif-head">
          <h3>الإشعارات</h3>
          ${unreadIds.size ? `<button type="button" class="link-btn" data-act="notif-read">علّم الكل كمقروء (${unreadIds.size})</button>` : ''}
        </div>
        <ul class="notif-list">${notis.map((n) => `<li class="${unreadIds.has(n.id) ? 'unread' : ''}${freshIds.has(n.id) ? ' pop' : ''}">
            <i class="notif-dot ${n.kind}"></i>
            <div><b>${esc(n.text)}</b>${n.sub ? `<span>${esc(n.sub)}</span>` : ''}<em>${esc(fmtWhen(n.at))}</em></div>
          </li>`).join('')}</ul>
      </section>` : '';

    const anns = state.announcements || [];
    const annCard = anns.length ? `<section class="card ann-card">
        <h3>إعلانات المركز</h3>
        <ul class="stu-ann-list">${anns.map((a) => `<li><b>${esc(a.title)}</b><p>${esc(a.body)}</p></li>`).join('')}</ul>
      </section>` : '';

    const history = mine.filter((x) => !cur || x.missionId !== cur.id).map((x) => submissionCard(x, true)).join('')
      || '<p class="muted" style="margin:0;font-size:14px">ما في إجابات سابقة.</p>';

    const badges = state.badges.map((b) => {
      const got = state.userBadges.find((u) => u.badgeId === b.id);
      return `<li class="badge ${got ? '' : 'locked'}">
        ${dominoSVG(b.a, b.b, got ? (b.gold ? 'gold' : 'on') : 'off')}
        <div><b>${esc(b.name)}</b><span>${esc(b.desc)}</span>${got ? '' : '<em>لم تُفتح بعد</em>'}</div>
      </li>`;
    }).join('');

    const log = state.xpEvents.slice().sort((a, b) => b.at - a.at).slice(0, 6).map((e) =>
      `<li><span>${esc(e.label)}</span><b class="${e.amount >= 0 ? 'plus' : 'minus'}">${e.amount > 0 ? '+' : ''}${esc(e.amount)}</b></li>`).join('')
      || '<li class="muted">ما في نقاط بعد.</li>';

    $('#view-student').innerHTML = `
      <div class="student-grid">
        <div class="col-main">
          <section class="hello card">
            <div class="hello-who">
              <p class="hello-hi">أهلاً <b>${esc(s.alias)}</b></p>
              <p class="hello-meta">${esc(s.major)} · ${esc(s.year)}</p>
              <div class="hello-acts">
                <button type="button" class="link-btn" data-act="pin-open">تغيير الرمز السري</button>
                <button type="button" class="link-btn hello-out" data-act="logout-student">تسجيل الخروج</button>
              </div>
            </div>
            <div class="hello-level${xpUp ? ' xp-up' : ''}">
              <div class="lv-row"><span>المستوى ${li + 1} · ${lv.name}</span><b dir="ltr">${s.xp}${nx ? ' / ' + nx.min : ''}</b></div>
              <div class="meter" role="progressbar" aria-label="تقدم المستوى" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${esc(pct)}%"></i></div>
              <p class="lv-next">${nextText}</p>
            </div>
          </section>
          ${notifCard}
          ${annCard}
          ${cur ? '<div class="zone-head"><span>المهمة الحالية</span></div>' : ''}
          ${missionHTML}
          ${screenCard}
        </div>
        <aside class="col-side">
          <section class="card hist-card">
            <h3>إجاباتي</h3>
            <div class="stack">${history}</div>
          </section>
          ${lbCard}
          <section class="card badges-card">
            <h3>إنجازاتي</h3>
            <ul class="badges">${badges}</ul>
          </section>
          <section class="card xp-card">
            <h3>سجل النقاط</h3>
            <div class="week-meter">
              <div class="wm-row"><span>هذا الأسبوع</span><b dir="ltr">${wkUsed} / ${wkCap}</b></div>
              <div class="meter wk" role="progressbar" aria-label="نقاط الأسبوع" aria-valuemin="0" aria-valuemax="${wkCap}" aria-valuenow="${wkUsed}"><i style="width:${esc(wkPct)}%"></i></div>
              <p class="wm-note">${wkTxt}</p>
            </div>
            <ul class="xplog">${log}</ul>
          </section>
        </aside>
      </div>`;

    bindAnswerForm(cur);
    tickCountdowns();
  }

  // ---------- SUPERVISOR ----------
  function renderSupervisorLogin() {
    $('#view-supervisor').innerHTML = `
      <div class="auth-wrap">
        <section class="card auth-card">
          <h1 class="page-title">لوحة المشرف</h1>
          <p class="page-lead" style="margin:0">هاد القسم محمي بكلمة سر. ادخلها لعرض الإجابات ومراجعتها وإدارة الشاشة.</p>
          <form id="sup-login-form" class="auth-form" novalidate>
            <label class="lbl" for="sup-password">كلمة سر المشرف</label>
            <input type="password" id="sup-password" name="password" maxlength="60" required autocomplete="current-password" placeholder="اكتب كلمة السر">
            <button class="btn primary" type="submit">دخول المشرف</button>
          </form>
        </section>
      </div>`;
    const form = $('#sup-login-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const password = form.password.value;
      if (!password) { toast('اكتب كلمة سر المشرف.'); return; }
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        const r = await api('POST', '/api/auth/supervisor', { password });
        supToken = r.token;
        try { sessionStorage.setItem(SUP_KEY, supToken); } catch (e) { /* ignore */ }
        const d = await api('GET', '/api/supervisor/state', undefined, true);
        sup = d;
        pendingSup = null;
        renderAll();
        toast('أهلاً بك في لوحة المشرف.');
      } catch (err) {
        if (err.status === 401) clearSupSession();
        toast(err.message || 'صار خطأ. جرّب مرة ثانية.');
        if (btn) btn.disabled = false;
      }
    });
  }

  async function logoutSup() {
    try { await api('POST', '/api/supervisor/logout', undefined, true); } catch (e) { /* ignore */ }
    leaveSup();
    toast('خرج المشرف.');
  }

  // ---------- مسودة نموذج المهمة + سجل اقتراحات الذكاء الاصطناعي ----------
  function readMissionDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(MISSION_DRAFT_KEY) || 'null');
      return d && typeof d === 'object' ? d : {};
    } catch (e) { return {}; }
  }
  function saveMissionDraftFromDom() {
    const f = $('#mission-form');
    if (!f) return;
    const v = (id) => { const el = $('#' + id); return el ? el.value : ''; };
    const d = {
      title: v('ms-title'), desc: v('ms-desc'), type: v('ms-type'), diff: v('ms-diff'),
      format: v('ms-format'), max: v('ms-max'), openAt: v('ms-open-at'),
      topic: v('ms-topic'), subject: v('ms-subject'), level: v('ms-level'),
      options: $$('.ms-opt', f).map((i) => i.value),
    };
    try { localStorage.setItem(MISSION_DRAFT_KEY, JSON.stringify(d)); } catch (e) { /* ignore */ }
  }
  function clearMissionDraft() {
    try { localStorage.removeItem(MISSION_DRAFT_KEY); } catch (e) { /* ignore */ }
  }
  function readAiHistory() {
    try {
      const a = JSON.parse(localStorage.getItem(AI_HISTORY_KEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function addAiHistory(m) {
    if (!m || !m.title) return;
    const list = readAiHistory().filter((x) => x.title !== m.title);
    list.unshift({ title: m.title, desc: m.desc, type: m.type, difficulty: m.difficulty, format: m.format, options: m.options || [], maxLen: m.maxLen || 280 });
    try { localStorage.setItem(AI_HISTORY_KEY, JSON.stringify(list.slice(0, 10))); } catch (e) { /* ignore */ }
  }

  function renderSupervisor() {
    if (!supToken || !sup) { renderSupervisorLogin(); return; }
    const pending = sup.submissions.filter((x) => x.state === 'pending').sort((a, b) => a.at - b.at);
    const approved = sup.submissions.filter((x) => x.state === 'approved').sort((a, b) => (b.reviewedAt || b.at) - (a.reviewedAt || a.at));
    const rejected = sup.submissions.filter((x) => x.state === 'rejected').sort((a, b) => (b.reviewedAt || b.at) - (a.reviewedAt || a.at));
    const wkStart = state.weekStart || 0;
    const bestCount = approved.filter((x) => x.best && (x.bestAt || 0) >= wkStart).length;
    const weekAuthors = new Set(sup.submissions.filter((x) => (x.reviewedAt || x.at) >= wkStart).map((x) => x.authorId)).size;
    const cur = currentMission();
    const editingMission = missionEditId ? (sup.missions || []).find((m) => m.id === missionEditId && (m.state === 'open' || m.state === 'scheduled' || m.state === 'closed')) : null;
    if (missionEditId && !editingMission) missionEditId = null;
    const bestLimit = sup.bestLimit || BEST_LIMIT;
    const bestLimitMax = bestLimit;
    bulkSel = new Set([...bulkSel].filter((id) => pending.some((x) => x.id === id)));
    const weekEnd = wkStart + 7 * 86400000;
    const fmtDay = (ts) => { try { return new Date(ts).toLocaleDateString('ar', { day: 'numeric', month: 'long' }); } catch (e) { return ''; } };
    const wkSubmitted = sup.submissions.filter((x) => x.at >= wkStart);
    const wkApproved = sup.submissions.filter((x) => x.state === 'approved' && (x.reviewedAt || x.at) >= wkStart);
    const wkParticipantIds = new Set(wkSubmitted.map((x) => x.authorId));
    const wkPending = sup.submissions.filter((x) => x.state === 'pending').length;

    const openReports = (sup.reports || []).filter((r) => r.status === 'open');
    const reportsHTML = openReports.map((r) => {
      const sub = sup.submissions.find((x) => x.id === r.refId);
      const snippet = sub ? (sub.content.length > 90 ? sub.content.slice(0, 90) + '…' : sub.content) : 'الإجابة انحذفت.';
      const when = new Date(r.at).toLocaleDateString('ar', { day: 'numeric', month: 'short' });
      return `<article class="review-card report-card">
        <header><b>إبلاغ عن إجابة ${esc(sub ? sub.author : '')}</b><span class="muted">بلّغ: ${esc(r.reporter || 'طالب')} · ${esc(when)}</span></header>
        <p>${esc(snippet)}</p>
        <p class="report-reason"><b>السبب:</b> ${esc(r.reason)}</p>
        <div class="row">
          <button class="btn primary" data-act="report-hide" data-id="${esc(r.id)}">احذف الإجابة من الشاشة</button>
          <button class="btn ghost" data-act="report-dismiss" data-id="${esc(r.id)}">تجاهل الإبلاغ</button>
        </div>
      </article>`;
    }).join('') || '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في إبلاغات مفتوحة.</p>';

    const archivedReports = (sup.reports || []).filter((r) => r.status !== 'open');
    const archivedHTML = archivedReports.map((r) => {
      const sub = sup.submissions.find((x) => x.id === r.refId);
      const snippet = sub ? (sub.content.length > 80 ? sub.content.slice(0, 80) + '…' : sub.content) : 'الإجابة انحذفت.';
      const when = new Date(r.at).toLocaleDateString('ar', { day: 'numeric', month: 'short' });
      const done = r.status === 'done';
      return `<article class="review-card done">
        <header><b>إبلاغ عن إجابة ${esc(sub ? sub.author : '—')}</b><span class="pill ${done ? 'bad' : ''}">${done ? 'حُذفت الإجابة' : 'تُجوهل الإبلاغ'}</span></header>
        <p>${esc(snippet)}</p>
        <p class="muted" style="margin:0;font-size:13px"><b>السبب:</b> ${esc(r.reason)} · بلّغ: ${esc(r.reporter || 'طالب')} · ${esc(when)}</p>
      </article>`;
    }).join('') || '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في إبلاغات معالجة بعد.</p>';

    const draft = readMissionDraft();
    const aiHist = readAiHistory();
    const dOpts = Array.isArray(draft.options) ? draft.options : [];
    const sel = (cond) => (cond ? 'selected' : '');
    const missionForm = `<form id="mission-form" class="mission-form" novalidate>
        ${missionEditId ? `<div class="ms-preview" id="ms-edit-banner">
          <b>عم تعدّل مهمة موجودة: ${esc((editingMission || {}).title || '')}</b>
          <p class="hint" style="margin:0">عدّل الحقول وبعدها اضغط حفظ. ${(editingMission || {}).state === 'open' ? 'التغييرات تظهر فوراً للطلاب.' : (editingMission || {}).state === 'scheduled' ? 'المهمة مجدولة.' : 'المهمة قديمة ومغلقة؛ التعديل يظهر بالنتائج.'}</p>
          <div class="row"><button type="button" class="btn ghost" data-act="cancel-mission-edit">إلغاء التعديل</button></div>
        </div>` : ''}
        <div class="ms-ai">
          <label class="lbl" for="ms-topic">اقتراح مهمة بالذكاء الاصطناعي (اختياري)</label>
          <div class="ms-ai-row">
            <select id="ms-subject" aria-label="المادة">
              <option value="">كل المواد</option>
              ${AI_SUBJECTS.map((s) => `<option value="${s}" ${sel(draft.subject === s)}>${s}</option>`).join('')}
            </select>
            <select id="ms-level" aria-label="المستوى الدراسي">
              <option value="">كل المستويات</option>
              ${YEARS.map((s) => `<option value="${s}" ${sel(draft.level === s)}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="ms-ai-row">
            <input type="text" id="ms-topic" maxlength="120" placeholder="اكتب موضوعاً أو تلميحاً، أو اتركه فاضياً" value="${esc(draft.topic || '')}">
            <button class="btn ghost" type="button" id="ms-ai">✨ اقترح مهمة</button>
          </div>
          ${aiHist.length ? `<div class="ms-ai-row">
            <select id="ms-ai-hist" aria-label="اقتراحات محفوظة">
              <option value="">اقتراحات محفوظة (${aiHist.length}) — اختار لتحميله</option>
              ${aiHist.map((m, i) => `<option value="${i}">${esc(m.title)}</option>`).join('')}
            </select>
          </div>` : ''}
          <p class="hint">اختار المادة والمستوى (أو اتركهن على «كل»)، واكتب موضوعاً إذا بدك. الزر يملا العنوان والوصف والنوع والصعوبة؛ راجعها وعدّلها قبل النشر. آخر 10 اقتراحات تنحفظ هنا لترجع تستعملها.</p>
        </div>
        <label class="lbl" for="ms-title">عنوان المهمة</label>
        <input type="text" id="ms-title" maxlength="60" required placeholder="مثال: لماذا تبرد القهوة أسرع في الكوب العريض؟" value="${esc(draft.title || '')}">
        <label class="lbl" for="ms-desc">وصف المهمة</label>
        <textarea id="ms-desc" rows="3" maxlength="400" required placeholder="اشرح المهمة بجملتين أو ثلاث.">${esc(draft.desc || '')}</textarea>
        <div class="ms-row">
          <label>النوع
            <select id="ms-type">
              <option value="think" ${sel((draft.type || 'think') === 'think')}>تفكير</option>
              <option value="decide" ${sel(draft.type === 'decide')}>قرار</option>
              <option value="create" ${sel(draft.type === 'create')}>إبداع</option>
              <option value="community" ${sel(draft.type === 'community')}>مجتمع</option>
            </select>
          </label>
          <label>الصعوبة
            <select id="ms-diff">
              <option value="1" ${sel(String(draft.diff || '2') === '1')}>1 · سهلة (10 نقاط)</option>
              <option value="2" ${sel(String(draft.diff || '2') === '2')}>2 · متوسطة (20 نقطة)</option>
              <option value="3" ${sel(String(draft.diff || '2') === '3')}>3 · صعبة (30 نقطة)</option>
            </select>
          </label>
          <label>شكل الإجابة
            <select id="ms-format">
              <option value="text" ${sel((draft.format || 'text') === 'text')}>نص قصير</option>
              <option value="choice" ${sel(draft.format === 'choice')}>اختيار من متعدد</option>
            </select>
          </label>
        </div>
        <div id="ms-text-fields">
          <label class="lbl" for="ms-max">أقصى عدد أحرف للإجابة</label>
          <input type="number" id="ms-max" min="80" max="400" step="10" value="${esc(draft.max || 280)}">
        </div>
        <div id="ms-choice-fields" hidden>
          <label class="lbl">الخيارات (خياران على الأقل، حتى 4)</label>
          <input type="text" class="ms-opt" maxlength="40" placeholder="الخيار الأول" value="${esc(dOpts[0] || '')}">
          <input type="text" class="ms-opt" maxlength="40" placeholder="الخيار الثاني" value="${esc(dOpts[1] || '')}">
          <input type="text" class="ms-opt" maxlength="40" placeholder="الخيار الثالث (اختياري)" value="${esc(dOpts[2] || '')}">
          <input type="text" class="ms-opt" maxlength="40" placeholder="الخيار الرابع (اختياري)" value="${esc(dOpts[3] || '')}">
        </div>
        <label class="lbl" for="ms-open-at">وقت الفتح (اتركه فاضي للنشر فوراً)</label>
        <input type="datetime-local" id="ms-open-at" value="${esc(draft.openAt || '')}">
        <div class="ms-preview" id="ms-preview" aria-live="polite">
          <p class="hint" style="margin:0">معاينة سريعة قبل النشر</p>
          <b id="ms-preview-title"></b>
          <p id="ms-preview-desc"></p>
          <p class="hint" id="ms-preview-meta" style="margin:0"></p>
        </div>
        <button class="btn primary" type="submit" id="ms-submit">${missionEditId ? 'احفظ التعديل' : 'انشر المهمة الآن'}</button>
      </form>`;

    const queue = pending.map((sub) => {
      const m = mission(sub.missionId);
      const checked = bulkSel.has(sub.id);
      return `<article class="review-card">
        <header><label class="bulk-check"><input type="checkbox" data-bulk="${esc(sub.id)}" ${checked ? 'checked' : ''} aria-label="اختار إجابة ${esc(sub.author)}"><b>${esc(sub.author)}</b></label><span class="muted">${esc(m ? m.title : '')}${sub.choice ? ' · ' + esc(choiceLabel(m, sub.choice)) : ''}</span></header>
        <p>${esc(sub.content)}</p>
        <div class="row">
          <button class="btn primary" data-act="approve" data-id="${esc(sub.id)}">اعتمد الإجابة</button>
          <button class="btn ghost danger" data-act="reject" data-id="${esc(sub.id)}">ارفض</button>
        </div>
      </article>`;
    }).join('') || '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في إجابات بانتظار المراجعة.</p>';
    const allChecked = pending.length > 0 && pending.every((x) => bulkSel.has(x.id));
    const bulkBar = `<div class="filter-bar bulk-bar" id="bulk-bar">
        <label class="bulk-all"><input type="checkbox" id="bulk-all" ${allChecked ? 'checked' : ''}> تحديد الكل</label>
        <button class="btn primary" data-act="bulk-approve" ${bulkSel.size ? '' : 'disabled'}>اعتمد المحدد (<span id="bulk-n">${bulkSel.size}</span>)</button>
        <button class="btn ghost danger" data-act="bulk-reject" ${bulkSel.size ? '' : 'disabled'}>ارفض المحدد</button>
      </div>`;

    const approvedHTML = approved.map((sub) => {
      const m = mission(sub.missionId);
      const blocked = !sub.best && bestCount >= bestLimitMax;
      const hay = ((sub.author || '') + ' ' + (sub.content || '')).toLowerCase();
      return `<article class="review-card done ${sub.best ? 'is-best' : ''}" data-appr data-mission="${esc(sub.missionId)}" data-text="${esc(hay)}">
        <header><b>${esc(sub.author)}</b><span class="muted">${esc(m ? m.title : '')}</span></header>
        <p>${esc(sub.content)}</p>
        <div class="row">
          <button class="btn ${sub.best ? 'gold' : 'ghost'}" data-act="best" data-id="${esc(sub.id)}" aria-pressed="${sub.best}" ${blocked ? 'disabled' : ''}>${sub.best ? 'اختيار المشرفين ✓' : 'اجعله اختيار المشرفين (+15)'}</button>
        </div>
      </article>`;
    }).join('') || '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في إجابات معتمدة.</p>';

    const rejectedHTML = rejected.map((sub) => {
      const m = mission(sub.missionId);
      const rhay = ((sub.author || '') + ' ' + (sub.content || '') + ' ' + (sub.reason || '')).toLowerCase();
      return `<article class="review-card done" data-rej data-text="${esc(rhay)}">
        <header><b>${esc(sub.author)}</b><span class="muted">${esc(m ? m.title : '')} · ${esc(fmtWhen(sub.reviewedAt || sub.at))}</span></header>
        <p>${esc(sub.content)}</p>
        ${sub.reason ? `<p class="muted" style="font-size:13px">السبب: ${esc(sub.reason)}</p>` : ''}
        <div class="row">
          <button class="btn ghost" data-act="reopen" data-id="${esc(sub.id)}">رجّع للمراجعة</button>
        </div>
      </article>`;
    }).join('');

    let missionPanel;
    if (cur) {
      missionPanel = `<div class="row spread">
        <div><b>${esc(cur.title)}</b><p class="muted">مفتوحة · تغلق خلال <span data-countdown="${esc(cur.id)}"></span></p></div>
        <div class="row">
          <button class="btn ghost" data-act="edit-mission" data-id="${esc(cur.id)}">عدّل المهمة</button>
          <button class="btn ghost" data-act="close-mission">أغلق المهمة الآن</button>
        </div>
      </div>`;
    } else {
      const last = closedMissions()[0];
      missionPanel = `<div class="row spread">
        <div><b>${last ? esc(last.title) : 'ما في مهمة'}</b><p class="muted">مغلقة. ما في مهمة مفتوحة حالياً.</p></div>
        <button class="btn ghost" data-act="open-mission" ${last ? '' : 'disabled'}>أعد فتح المهمة</button>
      </div>`;
    }
    const scheduled = (sup.missions || []).filter((m) => m.state === 'scheduled').sort((a, b) => a.opensAt - b.opensAt);
    const scheduledHTML = scheduled.map((m) => `<div class="review-card done">
        <header><b>${esc(m.title)}</b><span class="muted">مجدولة · تنفتح ${esc(fmtWhen(m.opensAt))}</span></header>
        <p>${esc(m.desc)}</p>
        <div class="row">
          <button class="btn primary" data-act="publish-mission" data-id="${esc(m.id)}">انشر الآن</button>
          <button class="btn ghost" data-act="edit-mission" data-id="${esc(m.id)}">عدّل</button>
          <button class="btn ghost danger" data-act="cancel-mission" data-id="${esc(m.id)}">إلغاء الجدولة</button>
        </div>
      </div>`).join('') || '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في مهام مجدولة.</p>';
    const oldMissions = (sup.missions || []).filter((m) => m.state === 'closed').sort((a, b) => b.closesAt - a.closesAt);
    const oldHTML = oldMissions.map((m) => `<div class="review-card done">
        <header><b>${esc(m.title)}</b><span class="muted">مغلقة · ${esc(fmtWhen(m.closesAt))}</span></header>
        <p>${esc(m.desc)}</p>
        <div class="row">
          <button class="btn ghost" data-act="edit-mission" data-id="${esc(m.id)}">عدّل</button>
          <button class="btn ghost danger" data-act="del-mission" data-id="${esc(m.id)}">احذف</button>
        </div>
      </div>`).join('') || '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في مهام قديمة.</p>';
    missionPanel += `<p class="hint" style="margin-top:14px">المهام المجدولة</p>${scheduledHTML}<p class="hint" style="margin-top:14px">المهام القديمة</p>${oldHTML}`;

    const ideasHTML = sup.ideas.map((it) => `<article class="idea-card" data-idea="${esc(it.id)}">
      <header><b>${esc(it.week)}</b><span class="muted">اقترحها: ${esc(it.author)}</span></header>
      <p>${esc(it.text)}</p>
      <div class="idea-form">
        <label>قرار الإدارة
          <select data-idea-status>
            <option value="review" ${it.status === 'review' ? 'selected' : ''}>قيد الدراسة</option>
            <option value="done" ${it.status === 'done' ? 'selected' : ''}>نُفّذت</option>
            <option value="no" ${it.status === 'no' ? 'selected' : ''}>رُفضت</option>
          </select>
        </label>
        <label>رد المركز (يظهر على الشاشة)
          <input type="text" data-idea-reply maxlength="140" value="${esc(supDraft.idea[it.id] != null ? supDraft.idea[it.id] : it.reply)}" placeholder="ماذا سيفعل المركز بهذه الفكرة؟">
        </label>
        <button class="btn primary" data-act="save-idea" data-id="${esc(it.id)}">احفظ وأعلن</button>
      </div>
    </article>`).join('');

    const annHTML = sup.announcements.map((a) => `<li>
      <div><b>${esc(a.title)}</b><span>${esc(a.body)}</span></div>
      <button class="icon-btn" data-act="edit-ann" data-id="${esc(a.id)}" aria-label="عدّل الإعلان">✏️</button>
      <button class="icon-btn" data-act="del-ann" data-id="${esc(a.id)}" aria-label="احذف الإعلان">✕</button>
    </li>`).join('');

    let annEditing = annEditId ? sup.announcements.find((a) => a.id === annEditId) : null;
    if (annEditId && !annEditing) annEditId = null;
    const tab = (key, label, n) => `<button type="button" role="tab" id="sup-tab-${key}" aria-controls="sup-panel" class="sup-tab ${supTab === key ? 'on' : ''}" data-act="sup-tab" data-tab="${key}" aria-selected="${supTab === key ? 'true' : 'false'}">${label}${n ? `<span class="tab-badge">${n}</span>` : ''}</button>`;
    const topMajorTxt = sup.topMajor && sup.topMajor.major ? `${sup.topMajor.major} (${sup.topMajor.n})` : '—';

    $('#view-supervisor').innerHTML = `
      <div class="sup-head">
        <div class="sup-head-title">
          <h1 class="page-title">لوحة المشرف</h1>
          <button type="button" class="icon-btn sup-icon-btn" data-act="toggle-sup-nav" aria-label="أقسام لوحة المشرف" aria-controls="sup-drawer" aria-expanded="${supNavOpen ? 'true' : 'false'}" title="أقسام لوحة المشرف">☰</button>
        </div>
        <button type="button" class="icon-btn sup-icon-btn" data-act="sup-tab" data-tab="settings" aria-label="الإعدادات" title="الإعدادات">⚙️</button>
      </div>
      <p class="page-lead">هنا يُراجع كل شي قبل ما يوصل للشاشة. اعتمد إجابة، ثم افتح قسم الشاشة من القائمة ☰ وشوف كيف ظهرت.</p>

      <div class="stats-row">
        <div class="stat warn"><b>${pending.length}</b><span>بانتظار المراجعة</span></div>
        <div class="stat ok"><b>${approved.length}</b><span>إجابات معتمدة</span></div>
        <div class="stat"><b dir="ltr">${bestCount} / ${bestLimit}</b><span>اختيارات المشرفين هذا الأسبوع</span></div>
        <div class="stat"><b>${sup.studentsCount || 0}</b><span>حساب طالب</span></div>
        <div class="stat"><b>${weekAuthors}</b><span>شاركوا هذا الأسبوع</span></div>
        <div class="stat"><b style="font-size:15px">${esc(topMajorTxt)}</b><span>أكثر تخصص مشاركة</span></div>
      </div>

      <div class="sup-drawer-backdrop ${supNavOpen ? 'open' : ''}" data-act="toggle-sup-nav" aria-hidden="true"></div>
      <aside id="sup-drawer" class="sup-drawer ${supNavOpen ? 'open' : ''}" role="dialog" aria-modal="${supNavOpen ? 'true' : 'false'}" aria-label="أقسام لوحة المشرف">
        <div class="sup-drawer-head">
          <b>أقسام لوحة المشرف</b>
          <button type="button" class="icon-btn" data-act="toggle-sup-nav" aria-label="إغلاق القائمة" title="إغلاق">✕</button>
        </div>
        <nav class="sup-tabs sup-tabs-v" role="tablist" aria-label="أقسام لوحة المشرف">
          ${tab('review', 'المراجعة', pending.length)}
          ${tab('reports', 'الإبلاغات', openReports.length)}
          ${tab('missions', 'المهام', 0)}
          ${tab('content', 'المحتوى', 0)}
          ${tab('students', 'الطلاب', 0)}
          ${tab('weekly', 'التقرير', 0)}
          <button type="button" role="tab" class="sup-tab" data-act="goto-screen" aria-selected="false">الشاشة</button>
          ${tab('settings', 'الإعدادات', 0)}
        </nav>
      </aside>

      <div id="sup-panel" role="tabpanel" aria-labelledby="sup-tab-${supTab}">
      ${supTab === 'review' ? `
      <section class="card panel">
        <h2>إجابات بانتظار المراجعة</h2>
        <p class="hint">لا شي يظهر على الشاشة قبل الاعتماد. فيك تختار أكثر من إجابة وتعتمدها أو ترفضها بضغطة وحدة.</p>
        ${pending.length ? bulkBar : ''}
        ${queue}
      </section>

      <section class="card panel">
        <h2>الإجابات المعتمدة</h2>
        <p class="hint">«اختيار المشرفين» يمنح الطالب 15 نقطة إضافية، وبحد أقصى ${bestLimit} إجابات في الأسبوع. وما في طالب ياخد أكثر من ${state.weeklyCap || 100} نقطة في الأسبوع.</p>
        <div class="filter-bar">
          <select id="appr-mission" aria-label="فلترة حسب المهمة">
            <option value="">كل المهام</option>
            ${(sup.missions || []).map((m) => `<option value="${esc(m.id)}" ${apprFilter.mission === m.id ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}
          </select>
          <input type="search" id="appr-q" placeholder="ابحث باسم الطالب أو نص الإجابة" maxlength="60" value="${esc(apprFilter.q || '')}">
          <span class="hint" id="appr-count" style="margin:0"></span>
        </div>
        <div id="appr-list">${approvedHTML}</div>
        <p class="muted" id="appr-empty" hidden style="margin:10px 0 0;font-size:14px">ما في نتائج مطابقة للفلترة.</p>
        <details class="rej-box" ${rejOpen ? 'open' : ''}>
          <summary>الإجابات المرفوضة والمحذوفة (${rejected.length}) — تراجع أو ترجّعها</summary>
          ${rejected.length ? `<div class="filter-bar">
            <input type="search" id="rej-q" placeholder="ابحث باسم الطالب أو النص أو سبب الرفض" maxlength="60" value="${esc(rejFilter)}">
            <span class="hint" id="rej-count" style="margin:0"></span>
          </div>` : ''}
          <div id="rej-list">${rejectedHTML || '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في إجابات مرفوضة.</p>'}</div>
          <p class="muted" id="rej-empty" hidden style="margin:10px 0 0;font-size:14px">ما في نتائج مطابقة للبحث.</p>
        </details>
      </section>` : ''}

      ${supTab === 'reports' ? `
      <section class="card panel">
        <h2>إبلاغات الطلاب${openReports.length ? ' (' + openReports.length + ')' : ''}</h2>
        <p class="hint">الطالب يبلّغ عن إجابة ظاهرة على الشاشة. راجع الإبلاغ: احذف الإجابة أو تجاهله.</p>
        ${reportsHTML}
      </section>

      <section class="card panel">
        <h2>أرشيف الإبلاغات (${archivedReports.length})</h2>
        <p class="hint">الإبلاغات اللي عالجتها: إما انحذفت الإجابة أو تجاهلت الإبلاغ.</p>
        ${archivedHTML}
      </section>` : ''}

      ${supTab === 'missions' ? `
      <section class="card panel">
        <h2>المهمة الحالية</h2>
        ${missionPanel}
      </section>

      <section class="card panel">
        <h2>مهمة جديدة</h2>
        <p class="hint">اختار وقت الفتح، وبعدها انشرها. إذا تركت الوقت فاضي تنفتح فوراً. المهمة بتغلق الخميس 11:59 مساءً اللي بيجي بعد الفتح. إذا نشرتها فوراً، المهمة المفتوحة القديمة بتنغلق.</p>
        ${missionForm}
      </section>` : ''}

      ${supTab === 'content' ? `
      <section class="card panel">
        <h2>فكرة الأسبوع</h2>
        <p class="hint">قرار الإدارة وردّ المركز يظهران على الشاشة.</p>
        ${ideasHTML}
      </section>

      <section class="card panel" id="ann-panel">
        <h2>إعلانات الشاشة</h2>
        <ul class="ann-list">${annHTML}</ul>
        ${(sup.deletedAnnouncements || []).length ? `<details class="rej-box">
          <summary>الإعلانات المحذوفة (${sup.deletedAnnouncements.length}) — فيك ترجّعها</summary>
          <ul class="ann-list">${sup.deletedAnnouncements.map((a) => `<li>
            <div><b>${esc(a.title)}</b><span>${esc(a.body)}</span></div>
            <button class="btn ghost" data-act="restore-ann" data-id="${esc(a.id)}">رجّعه</button>
          </li>`).join('')}</ul>
        </details>` : ''}
        <form id="ann-form">
          <label class="sr-only" for="ann-title">عنوان الإعلان</label>
          <input type="text" id="ann-title" maxlength="40" placeholder="عنوان قصير" required value="${esc(supDraft.annTitle)}">
          <label class="sr-only" for="ann-body">نص الإعلان</label>
          <textarea id="ann-body" rows="2" maxlength="160" placeholder="نص الإعلان الذي يظهر على الشاشة" required>${esc(supDraft.annBody)}</textarea>
          <div class="row">
            <button class="btn primary" type="submit">${annEditing ? 'احفظ التعديل' : 'أضف إعلاناً'}</button>
            ${annEditing ? '<button class="btn ghost" type="button" data-act="cancel-ann-edit">إلغاء التعديل</button>' : ''}
          </div>
        </form>
      </section>` : ''}

      ${supTab === 'students' ? `
      <section class="card panel">
        <h2>الطلاب (${(sup.students || []).length})</h2>
        <p class="hint">كل الحسابات المسجّلة. إذا حذفت حساب طالب تنمسح إجاباته ونقاطه. حسابات العرض التجريبي ما بتنحذف.</p>
        ${(sup.students || []).length ? (sup.students || []).map((st) => {
          const demo = ['u1','u2','u3','u4'].includes(st.id);
          return `<article class="review-card" data-student="${esc(st.id)}">
            <header><b>${esc(st.alias)}</b><span class="muted">${esc(st.major)} · ${esc(st.year)}</span></header>
            <p style="margin:6px 0 10px">النقاط: <b dir="ltr">${st.xp}</b> · الإجابات: <b dir="ltr">${st.subs || 0}</b>${demo ? ' · حساب عرض تجريبي' : ''}</p>
            <div class="row">
              <button class="btn ghost" data-act="reset-pin" data-alias="${esc(st.alias)}">صفّر الرمز السري</button>
              ${demo ? '' : `<button class="btn ghost danger" data-act="del-student" data-alias="${esc(st.alias)}">احذف الحساب</button>`}
            </div>
          </article>`;
        }).join('') : '<p class="muted" style="margin:10px 0 0;font-size:14px">ما في طلاب بعد.</p>'}
      </section>` : ''}

      ${supTab === 'weekly' ? `
      <section class="card panel">
        <h2>التقرير الأسبوعي</h2>
        <p class="hint">الفترة: من ${esc(fmtDay(wkStart))} إلى ${esc(fmtDay(weekEnd))} (الأسبوع يبدأ الأحد 12:00 بالليل بتوقيت بيروت).</p>
        <div class="stats-row">
          <div class="stat"><b>${(sup.students || []).length}</b><span>حساب طالب</span></div>
          <div class="stat ok"><b>${wkParticipantIds.size}</b><span>شاركوا هذا الأسبوع</span></div>
          <div class="stat"><b>${wkSubmitted.length}</b><span>إجابات وصلت هذا الأسبوع</span></div>
          <div class="stat ok"><b>${wkApproved.length}</b><span>اعتُمدت هذا الأسبوع</span></div>
          <div class="stat warn"><b>${wkPending}</b><span>بانتظار المراجعة</span></div>
          <div class="stat"><b style="font-size:15px">${esc(topMajorTxt)}</b><span>أكثر تخصص مشاركة</span></div>
        </div>
        <div class="row" style="margin:6px 0 12px">
          <button class="btn primary" data-act="export-xls">⬇ صدّر Excel</button>
        </div>
        <div class="wk-wrap">
          <table class="wk-table">
            <thead><tr><th>الطالب</th><th>التخصص</th><th>السنة</th><th>نقاط الأسبوع</th><th>إجابات الأسبوع</th><th>إجمالي النقاط</th><th>إجمالي الإجابات</th><th>شارك؟</th></tr></thead>
            <tbody>
              ${(sup.students || []).map((st) => `<tr>
                <td><b>${esc(st.alias)}</b></td>
                <td>${esc(st.major)}</td>
                <td>${esc(st.year)}</td>
                <td dir="ltr">${st.weekXp || 0}</td>
                <td dir="ltr">${st.weekSubs || 0}</td>
                <td dir="ltr">${st.xp}</td>
                <td dir="ltr">${st.subs || 0}</td>
                <td>${(st.weekSubs || 0) > 0 ? '<span class="pill ok">نعم</span>' : '<span class="pill">لا</span>'}</td>
              </tr>`).join('') || '<tr><td colspan="8" class="muted">ما في طلاب.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>` : ''}

      ${supTab === 'settings' ? `
      <section class="card panel">
        <h2>حدود النموذج</h2>
        <p class="hint">سقف النقاط الأسبوعي للطالب، وعدد «اختيارات المشرفين» المسموحة في الأسبوع.</p>
        <form id="sup-caps-form" class="pw-form" novalidate>
          <label class="lbl" for="sup-cap">سقف النقاط الأسبوعي</label>
          <input type="number" id="sup-cap" min="10" max="1000" step="10" required value="${esc(state.weeklyCap || 100)}" placeholder="سقف النقاط الأسبوعي">
          <label class="lbl" for="sup-best">عدد اختيارات المشرفين</label>
          <input type="number" id="sup-best" min="1" max="20" step="1" required value="${esc(bestLimit)}" placeholder="عدد اختيارات المشرفين">
          <button class="btn primary" type="submit">احفظ الحدود</button>
        </form>
      </section>

      <section class="card panel">
        <h2>كلمة سر المشرف</h2>
        <p class="hint">تُستخدم للدخول إلى هاد اللوحة. خليها بعيدة عن الطلاب. لازم تكتب كلمة السر الحالية للتغيير، والتغيير يخرج الجلسات الثانية.</p>
        <form id="sup-pw-form" class="pw-form" novalidate>
          <label class="lbl" for="sup-cur-pw">كلمة السر الحالية</label>
          <input type="password" id="sup-cur-pw" name="current" maxlength="60" required autocomplete="current-password" placeholder="كلمة السر الحالية">
          <label class="lbl" for="sup-new-pw">كلمة السر الجديدة</label>
          <input type="password" id="sup-new-pw" name="password" maxlength="60" required autocomplete="new-password" placeholder="كلمة سر جديدة (6 أحرف على الأقل)">
          <button class="btn primary" type="submit">غيّر كلمة السر</button>
        </form>
      </section>

      <section class="card panel">
        <h2>الجلسات والنموذج</h2>
        <p class="hint">«اخرج من كل الأجهزة» يخرج أي جهاز داخل بحساب المشرف.</p>
        <div class="row">
          <button class="btn ghost" data-act="sup-logout">خروج المشرف</button>
          <button class="btn ghost" data-act="logout-all">اخرج من كل الأجهزة</button>
          <button class="btn ghost danger" data-act="reset">أعد ضبط النموذج</button>
        </div>
      </section>` : ''}
      </div>

      <div class="sup-foot">
        <span>نموذج تجريبي: البيانات محفوظة على السيرفر وتشترك بين كل الأجهزة. الطالب يدخل باسم مستعار ورمز سري، والمشرف بكلمة سر.</span>
      </div>`;

    // حفظ مسودات حقول المشرف أولاً بأول حتى ما يمسحها التحديث التلقائي
    const annTitleEl = $('#ann-title');
    const annBodyEl = $('#ann-body');
    if (annTitleEl) annTitleEl.addEventListener('input', () => { supDraft.annTitle = annTitleEl.value; });
    if (annBodyEl) annBodyEl.addEventListener('input', () => { supDraft.annBody = annBodyEl.value; });
    $$('[data-idea-reply]').forEach((inp) => {
      const card = inp.closest('[data-idea]');
      const iid = card ? card.dataset.idea : '';
      if (iid) inp.addEventListener('input', () => { supDraft.idea[iid] = inp.value; });
    });
    const annForm = $('#ann-form');
    if (annForm) {
      annForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const title = clean($('#ann-title').value, 40);
        const body = clean($('#ann-body').value, 160);
        if (!title || !body) return;
        const editId = annEditId;
        annEditId = null;
        supDraft.annTitle = ''; supDraft.annBody = '';
        if (editId) actSup('POST', `/api/announcements/${encodeURIComponent(editId)}`, { title, body });
        else actSup('POST', '/api/announcements', { title, body });
      });
    }
    const capsForm = $('#sup-caps-form');
    if (capsForm) {
      capsForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const weeklyCap = Number($('#sup-cap').value);
        const bl = Number($('#sup-best').value);
        if (!Number.isFinite(weeklyCap) || weeklyCap < 10 || weeklyCap > 1000) { toast('سقف النقاط لازم يكون بين 10 و1000.'); return; }
        if (!Number.isFinite(bl) || bl < 1 || bl > 20) { toast('عدد اختيارات المشرفين لازم يكون بين 1 و20.'); return; }
        await actSup('POST', '/api/supervisor/settings', { weeklyCap, bestLimit: bl });
      });
    }
    const pwForm = $('#sup-pw-form');
    if (pwForm) {
      pwForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const current = $('#sup-cur-pw').value;
        const password = $('#sup-new-pw').value;
        if (!current) { toast('اكتب كلمة السر الحالية.'); return; }
        if (password.length < 6) { toast('كلمة السر لازم تكون 6 أحرف على الأقل.'); return; }
        const ok = await actSup('POST', '/api/supervisor/password', { current, password });
        if (ok) pwForm.reset();
      });
    }
    const msForm = $('#mission-form');
    if (msForm) {
      const fmtEl = $('#ms-format');
      const textFields = $('#ms-text-fields');
      const choiceFields = $('#ms-choice-fields');
      const openAtEl = $('#ms-open-at');
      const submitBtn = $('#ms-submit');
      const syncFormat = () => {
        const isChoice = fmtEl.value === 'choice';
        textFields.hidden = isChoice;
        choiceFields.hidden = !isChoice;
      };
      const syncSubmit = () => {
        if (!submitBtn) return;
        if (missionEditId) submitBtn.textContent = 'احفظ التعديل';
        else submitBtn.textContent = openAtEl.value ? 'جدول المهمة' : 'انشر المهمة الآن';
      };
      fmtEl.addEventListener('change', syncFormat);
      openAtEl.addEventListener('input', syncSubmit);
      syncFormat();
      syncSubmit();
      const updatePreview = () => {
        const t = $('#ms-preview-title'), d = $('#ms-preview-desc'), mt = $('#ms-preview-meta');
        if (!t || !d || !mt) return;
        const titleV = $('#ms-title').value.trim();
        const descV = $('#ms-desc').value.trim();
        const typeV = $('#ms-type').value;
        const diffV = Number($('#ms-diff').value) || 1;
        t.textContent = titleV || 'العنوان يظهر هنا';
        d.textContent = descV || 'الوصف يظهر هنا.';
        const fmtTxt = fmtEl.value === 'choice' ? 'اختيار من متعدد' : `نص قصير (حتى ${Number($('#ms-max').value) || 280} حرف)`;
        const openMs = openAtEl.value ? new Date(openAtEl.value).getTime() : 0;
        const openTxt = Number.isFinite(openMs) && openMs ? `تنفتح ${fmtWhen(openMs)}` : 'تنشر الآن فوراً';
        mt.textContent = `${(TYPES[typeV] || {}).ar || ''} · ${diffV * 10} نقطة · ${fmtTxt} · ${openTxt}`;
      };
      const fillMissionFields = (m) => {
        $('#ms-title').value = m.title || '';
        $('#ms-desc').value = m.desc || '';
        $('#ms-type').value = TYPES[m.type] ? m.type : 'think';
        $('#ms-diff').value = String(m.difficulty || 2);
        fmtEl.value = m.format === 'choice' ? 'choice' : 'text';
        syncFormat();
        if (fmtEl.value === 'choice') {
          $$('.ms-opt', msForm).forEach((inp, i) => { inp.value = (m.options || [])[i] || ''; });
        } else {
          $('#ms-max').value = m.maxLen || 280;
        }
        saveMissionDraftFromDom();
        updatePreview();
      };
      msForm.addEventListener('input', () => { saveMissionDraftFromDom(); updatePreview(); });
      msForm.addEventListener('change', () => { saveMissionDraftFromDom(); updatePreview(); });
      updatePreview();
      const aiBtn = $('#ms-ai');
      if (aiBtn) {
        aiBtn.addEventListener('click', async () => {
          if (aiBtn.disabled) return;
          const topicEl = $('#ms-topic');
          const topic = topicEl ? clean(topicEl.value, 120) : '';
          const subject = ($('#ms-subject') || {}).value || '';
          const level = ($('#ms-level') || {}).value || '';
          const old = aiBtn.textContent;
          aiBtn.disabled = true;
          aiBtn.textContent = 'جاري الاقتراح…';
          try {
            const r = await api('POST', '/api/ai/suggest-mission', { topic, subject, level }, true);
            const m = r.mission || {};
            fillMissionFields(m);
            addAiHistory(m);
            toast('جاهز الاقتراح وانحفظ بالاقتراحات المحفوظة. راجعه وعدّله إذا بدك وبعدها انشره.', 5200);
          } catch (e) {
            if (e.status === 401) {
              leaveSup();
              toast('انتهت جلسة المشرف. ادخل كلمة السر من جديد.');
            } else {
              toast(e.message || 'ما قدرنا نجيب اقتراح. جرّب مرة ثانية.');
            }
          } finally {
            aiBtn.disabled = false;
            aiBtn.textContent = old;
          }
        });
      }
      const histEl = $('#ms-ai-hist');
      if (histEl) {
        histEl.addEventListener('change', () => {
          if (!histEl.value) return;
          const m = readAiHistory()[Number(histEl.value)];
          if (m) { fillMissionFields(m); toast('انحمل الاقتراح المحفوظ. راجعه قبل النشر.'); }
        });
      }
      msForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = clean($('#ms-title').value, 60);
        const desc = clean($('#ms-desc').value, 400);
        if (title.length < 3) { toast('اكتب عنواناً للمهمة.'); return; }
        if (desc.length < 5) { toast('اكتب وصفاً للمهمة.'); return; }
        const payload = { title, desc, type: $('#ms-type').value, difficulty: Number($('#ms-diff').value), format: fmtEl.value };
        if (fmtEl.value === 'choice') {
          const opts = $$('.ms-opt', msForm).map((i) => clean(i.value, 40)).filter(Boolean);
          if (opts.length < 2) { toast('اكتب خيارين على الأقل.'); return; }
          payload.options = opts;
        } else {
          payload.maxLen = Number($('#ms-max').value) || 280;
        }
        if (openAtEl.value) {
          const t = new Date(openAtEl.value).getTime();
          if (!Number.isFinite(t)) { toast('وقت الفتح غير صحيح.'); return; }
          if (t > Date.now() + 365 * 86400000) { toast('وقت الفتح بعيد كتير. اختار وقتاً أقرب.'); return; }
          if (t > Date.now() + 30000) payload.opensAt = t;
        }
        const btn = submitBtn || msForm.querySelector('button[type="submit"]');
        const whenTxt = payload.opensAt ? `تنفتح يوم ${fmtWhen(payload.opensAt)}` : 'تنشر الآن فوراً';
        const fmtTxt = payload.format === 'choice' ? `اختيار من متعدد (${payload.options.length} خيارات)` : `نص قصير (حتى ${payload.maxLen} حرف)`;
        const editId = missionEditId;
        const askTxt = editId
          ? `نحفظ تعديلات المهمة؟\n\nالعنوان: ${title}\nالنوع: ${(TYPES[payload.type] || {}).ar || payload.type} · ${payload.difficulty * 10} نقطة\nشكل الإجابة: ${fmtTxt}${payload.opensAt ? `\nالتوقيت: ${whenTxt}` : ''}`
          : `ننشر المهمة؟\n\nالعنوان: ${title}\nالنوع: ${(TYPES[payload.type] || {}).ar || payload.type} · ${payload.difficulty * 10} نقطة\nشكل الإجابة: ${fmtTxt}\nالتوقيت: ${whenTxt}`;
        if (!window.confirm(askTxt)) return;
        if (btn) btn.disabled = true;
        const ok = editId
          ? await actSup('POST', `/api/missions/${encodeURIComponent(editId)}`, payload)
          : await actSup('POST', '/api/missions', payload);
        if (ok) { clearMissionDraft(); missionEditId = null; renderAll(); }
        else if (btn) btn.disabled = false;
      });
    }
    const rejBoxEl = $('.rej-box');
    if (rejBoxEl) rejBoxEl.addEventListener('toggle', () => { rejOpen = rejBoxEl.open; });
    const apprList = $('#appr-list');
    if (apprList) {
      const mSel = $('#appr-mission');
      const qEl = $('#appr-q');
      const countEl = $('#appr-count');
      const emptyEl = $('#appr-empty');
      const applyApprFilter = () => {
        const m = mSel ? mSel.value : '';
        const q = (qEl ? qEl.value : '').trim().toLowerCase();
        let shown = 0, total = 0;
        $$('[data-appr]', apprList).forEach((card) => {
          total++;
          const hit = (!m || card.dataset.mission === m) && (!q || (card.dataset.text || '').includes(q));
          card.hidden = !hit;
          if (hit) shown++;
        });
        if (emptyEl) emptyEl.hidden = !(total > 0 && shown === 0);
        if (countEl) countEl.textContent = total ? `${shown} من ${total}` : '';
      };
      const onFilter = () => {
        apprFilter = { mission: mSel ? mSel.value : '', q: qEl ? qEl.value : '' };
        applyApprFilter();
      };
      if (mSel) mSel.addEventListener('change', onFilter);
      if (qEl) qEl.addEventListener('input', onFilter);
      applyApprFilter();
    }
    const rejQ = $('#rej-q');
    const rejList = $('#rej-list');
    const applyRejFilter = () => {
      if (!rejList) return;
      const q = (rejQ ? rejQ.value : '').trim().toLowerCase();
      let shown = 0, total = 0;
      $$('[data-rej]', rejList).forEach((card) => {
        total++;
        const hit = !q || (card.dataset.text || '').includes(q);
        card.hidden = !hit;
        if (hit) shown++;
      });
      const empty = $('#rej-empty');
      if (empty) empty.hidden = !(total > 0 && shown === 0);
      const cnt = $('#rej-count');
      if (cnt) cnt.textContent = total ? `${shown} من ${total}` : '';
    };
    if (rejQ) rejQ.addEventListener('input', () => { rejFilter = rejQ.value; applyRejFilter(); });
    applyRejFilter();
    const bulkAll = $('#bulk-all');
    const updateBulkBar = () => {
      const n = bulkSel.size;
      const bn = $('#bulk-n');
      if (bn) bn.textContent = String(n);
      $$('#bulk-bar [data-act]').forEach((b) => { b.disabled = n === 0; });
      if (bulkAll) bulkAll.checked = pending.length > 0 && pending.every((x) => bulkSel.has(x.id));
    };
    if (bulkAll) bulkAll.addEventListener('change', () => {
      bulkSel = bulkAll.checked ? new Set(pending.map((x) => x.id)) : new Set();
      $$('[data-bulk]').forEach((cb) => { cb.checked = bulkSel.has(cb.dataset.bulk); });
      updateBulkBar();
    });
    $$('[data-bulk]').forEach((cb) => cb.addEventListener('change', () => {
      if (cb.checked) bulkSel.add(cb.dataset.bulk); else bulkSel.delete(cb.dataset.bulk);
      updateBulkBar();
    }));
    updateBulkBar();
    tickCountdowns();
  }

  function approve(id) {
    actSup('POST', `/api/submissions/${encodeURIComponent(id)}/approve`);
  }

  function toggleBest(id) {
    actSup('POST', `/api/submissions/${encodeURIComponent(id)}/best`);
  }

  function openReject(id) {
    const sub = sup && sup.submissions.find((x) => x.id === id);
    if (!sub) return;
    bulkRejectIds = [];
    rejectId = id;
    $('#reject-name').textContent = sub.author;
    $('#reject-reason').value = '';
    $('#reject-dialog').showModal();
  }

  function openBulkReject() {
    const ids = [...bulkSel].filter((id) => sup.submissions.some((x) => x.id === id && x.state === 'pending'));
    if (!ids.length) return;
    rejectId = null;
    bulkRejectIds = ids;
    $('#reject-name').textContent = `${ids.length} إجابات`;
    $('#reject-reason').value = '';
    $('#reject-dialog').showModal();
  }

  function onRejectClose() {
    const dialog = $('#reject-dialog');
    const id = rejectId;
    const ids = bulkRejectIds;
    rejectId = null;
    bulkRejectIds = [];
    if (dialog.returnValue !== 'confirm') return;
    const reason = clean($('#reject-reason').value, 160);
    if (ids.length) {
      const label = $('#reject-name');
      (async () => {
        for (const rid of ids) {
          const ok = await actSup('POST', `/api/submissions/${encodeURIComponent(rid)}/reject`, { reason });
          if (ok) bulkSel.delete(rid);
        }
        renderAll();
      })();
      if (label) label.textContent = '';
      return;
    }
    if (!id) return;
    actSup('POST', `/api/submissions/${encodeURIComponent(id)}/reject`, { reason });
  }

  async function bulkApprove() {
    const ids = [...bulkSel].filter((id) => sup.submissions.some((x) => x.id === id && x.state === 'pending'));
    if (!ids.length) return;
    if (!window.confirm(`نعتمد ${ids.length} إجابة؟ رح تظهر على الشاشة وتنضاف نقاط لصحابها.`)) return;
    for (const id of ids) {
      const ok = await actSup('POST', `/api/submissions/${encodeURIComponent(id)}/approve`);
      if (ok) bulkSel.delete(id);
    }
    renderAll();
  }

  function openReport(id) {
    const sub = state && state.submissions.find((x) => x.id === id);
    if (!sub) return;
    reportId = id;
    $('#report-reason').value = '';
    $('#report-dialog').showModal();
  }

  function onReportClose() {
    const dialog = $('#report-dialog');
    const id = reportId;
    reportId = null;
    if (dialog.returnValue !== 'confirm' || !id) return;
    const reason = clean($('#report-reason').value, 160);
    if (reason.length < 3) { toast('اكتب سبب الإبلاغ أو اختار سبباً من القائمة.'); return; }
    act('POST', '/api/reports', { refId: id, reason });
  }

  function closeMission() {
    if (!window.confirm('نغلق المهمة المفتوحة؟ رح تنغلق على كل الطلاب وما بيقدروا يجاوبوا عليها بعد.')) return;
    actSup('POST', '/api/missions/close');
  }

  function openMission() {
    if (!window.confirm('نرجّع آخر مهمة مغلقة مفتوحة للطلاب؟')) return;
    actSup('POST', '/api/missions/open');
  }

  function saveIdea(id) {
    const card = $$('[data-idea]').find((el) => el.dataset.idea === id);
    if (!card) return;
    actSup('POST', `/api/ideas/${encodeURIComponent(id)}`, {
      status: card.querySelector('[data-idea-status]').value,
      reply: clean(card.querySelector('[data-idea-reply]').value, 140),
    }).then((ok) => { if (ok) delete supDraft.idea[id]; });
  }

  function startEditMission(id) {
    const m = (sup.missions || []).find((x) => x.id === id);
    if (!m) return;
    missionEditId = id;
    const d = {
      title: m.title, desc: m.desc, type: m.type, diff: String(m.difficulty || 2), format: m.format,
      max: m.maxLen || 280, openAt: '', topic: '', subject: '', level: '',
      options: (m.options || []).map((o) => o.label),
    };
    try { localStorage.setItem(MISSION_DRAFT_KEY, JSON.stringify(d)); } catch (e) { /* ignore */ }
    supTab = 'missions';
    renderSupervisor();
    const f = $('#mission-form');
    if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // تصدير التقرير الأسبوعي كملف Excel (SpreadsheetML يفتح مباشرة ببرنامج Excel)
  function exportWeeklyXls() {
    if (!sup || !state) return;
    const x = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
    const wkStart = state.weekStart || 0;
    const wkEnd = wkStart + 7 * 86400000;
    const dstr = (ts) => { try { return new Date(ts).toLocaleDateString('ar', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
    const cell = (v, type, style) => `<Cell${style ? ` ss:StyleID="${style}"` : ''}><Data ss:Type="${type || 'String'}">${type === 'Number' ? Number(v) || 0 : x(v)}</Data></Cell>`;
    const row = (cells) => `<Row>${cells.join('')}</Row>`;
    const students = sup.students || [];
    const submitted = sup.submissions.filter((s) => s.at >= wkStart);
    const approvedWk = sup.submissions.filter((s) => s.state === 'approved' && (s.reviewedAt || s.at) >= wkStart);
    const pendingN = sup.submissions.filter((s) => s.state === 'pending').length;
    const partsN = new Set(submitted.map((s) => s.authorId)).size;
    const rows = [
      row([cell(`التقرير الأسبوعي — DOMINOS UNIVERSE`, 'String', 'hdr')]),
      row([cell('الفترة'), cell(`${dstr(wkStart)} - ${dstr(wkEnd)}`)]),
      row([cell('عدد حسابات الطلاب', 'String'), cell(students.length, 'Number')]),
      row([cell('شاركوا هذا الأسبوع', 'String'), cell(partsN, 'Number')]),
      row([cell('إجابات وصلت هذا الأسبوع', 'String'), cell(submitted.length, 'Number')]),
      row([cell('اعتُمدت هذا الأسبوع', 'String'), cell(approvedWk.length, 'Number')]),
      row([cell('بانتظار المراجعة', 'String'), cell(pendingN, 'Number')]),
      row([cell('سقف النقاط الأسبوعي', 'String'), cell(state.weeklyCap || 100, 'Number')]),
      '<Row/>',
      row(['الطالب', 'التخصص', 'السنة الدراسية', 'نقاط الأسبوع', 'إجابات الأسبوع', 'إجمالي النقاط', 'إجمالي الإجابات', 'شارك هذا الأسبوع'].map((h) => cell(h, 'String', 'hdr'))),
      ...students.map((st) => row([
        cell(st.alias), cell(st.major), cell(st.year),
        cell(st.weekXp || 0, 'Number'), cell(st.weekSubs || 0, 'Number'),
        cell(st.xp, 'Number'), cell(st.subs || 0, 'Number'),
        cell((st.weekSubs || 0) > 0 ? 'نعم' : 'لا'),
      ])),
    ].join('');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="hdr"><Font ss:Bold="1"/><Interior ss:Color="#DDD9F5" ss:Pattern="Solid"/></Style></Styles>
<Worksheet ss:Name="التقرير الأسبوعي"><Table>
<Column ss:Width="130"/><Column ss:Width="110"/><Column ss:Width="100"/><Column ss:Width="80"/><Column ss:Width="90"/><Column ss:Width="80"/><Column ss:Width="90"/><Column ss:Width="90"/>
${rows}
</Table></Worksheet></Workbook>`;
    const blob = new Blob(["\ufeff" + xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const a = document.createElement('a');
    const d = new Date();
    const name = `weekly-report-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.xls`;
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('نزل ملف Excel: ' + name, 4200);
  }

  // ---------- SCREEN ----------
  const CHAIN_PIPS = [[1, 1], [2, 2], [3, 1], [2, 4], [3, 3], [6, 3]];

  function screenMission() {
    const m = currentMission();
    if (!m) {
      return `<div class="tv-center">
        <p class="tv-kicker">المهمة الجاية</p>
        <h2 class="tv-h">قريباً</h2>
        <p class="tv-p">تابعوا الشاشة وصفحاتكم.</p>
      </div>`;
    }
    const t = TYPES[m.type];
    return `<div class="tv-split">
      <div class="tv-main">
        <p class="tv-kicker">مهمة هذا الأسبوع · ${t.ar}</p>
        <h2 class="tv-h">${esc(m.title)}</h2>
        <p class="tv-p">${esc(m.desc)}</p>
        <div class="tv-meta">
          <span class="tv-chip">تغلق خلال <b data-countdown="${esc(m.id)}"></b></span>
          <span class="tv-chip mint">${xpBase(m)} نقطة</span>
        </div>
      </div>
      <div class="tv-join">
        <div class="tv-qr"><img src="qr.svg?v=2" alt="رمز QR يفتح موقع دومينز يونيفرس" width="512" height="512"></div>
        <p>امسح الرمز بكاميرا هاتفك ويطلع لك الموقع مباشرة</p>
        <b class="tv-url" dir="ltr">mouhamadaminhajiali13-code.<wbr>github.io</b>
        <small>أو اكتب العنوان في متصفح الهاتف</small>
      </div>
    </div>`;
  }

  function screenLatest() {
    const list = state.submissions
      .filter((x) => x.state === 'approved')
      .sort((a, b) => (b.reviewedAt || b.at) - (a.reviewedAt || a.at))
      .slice(0, 4);
    if (!list.length) {
      return `<div class="tv-center">
        <p class="tv-kicker">أحدث الإجابات المعتمدة</p>
        <h2 class="tv-h">ما في إجابات معتمدة بعد</h2>
        <p class="tv-p">أول ما يعتمد المشرف إجابة، تظهر هنا.</p>
      </div>`;
    }
    const cards = list.map((x) => `<article class="tv-ans ${x.best ? 'best' : ''}">
      <header><b>${esc(x.author)}</b>${x.best ? '<span class="tv-star">اختيار المشرفين</span>' : ''}</header>
      <p>${esc(x.content)}</p>
    </article>`).join('');
    return `<div style="width:100%">
      <div class="tv-ans-list">${cards}</div>
    </div>`;
  }

  function screenResults() {
    const m = closedMissions()[0];
    if (!m) {
      return `<div class="tv-center">
        <p class="tv-kicker">نتائج المهمة السابقة</p>
        <h2 class="tv-h">ما في نتائج بعد</h2>
      </div>`;
    }
    if (!m.results) {
      return `<div class="tv-center">
        <p class="tv-kicker">نتائج المهمة السابقة</p>
        <h2 class="tv-h">${esc(m.title)}</h2>
        <p class="tv-p">هذه المهمة كتابية. شوفوا «أحدث الإجابات» على الشاشة.</p>
      </div>`;
    }
    const rows = m.results.map((r, i) => `<div class="res-row ${i === 0 ? 'first' : ''}">
      <div class="res-top"><span>${esc(r.label)}</span><b dir="ltr">${r.pct}%</b></div>
      <div class="res-bar"><i style="width:${esc(r.pct)}%"></i></div>
    </div>`).join('');
    return `<div style="width:100%">
      <p class="tv-kicker">نتائج المهمة السابقة</p>
      <h2 class="tv-h" style="margin-bottom:12px">${esc(m.title)}</h2>
      <div class="tv-results">${rows}</div>
    </div>`;
  }

  function screenIdea() {
    const it = state.ideas[state.ideas.length - 1];
    if (!it) {
      return `<div class="tv-center">
        <p class="tv-kicker">فكرة الأسبوع</p>
        <h2 class="tv-h">ما في فكرة هذا الأسبوع</h2>
      </div>`;
    }
    const label = it.status === 'done' ? 'نُفذت' : it.status === 'no' ? 'رُفضت' : 'قيد الدراسة عند الإدارة';
    return `<div class="tv-idea">
      <p class="tv-kicker">${esc(it.week)}</p>
      <p class="tv-quote">«${esc(it.text)}»</p>
      <p class="tv-who">اقترحها: ${esc(it.author)}</p>
      <span class="tv-status ${esc(it.status)}">${label}</span>
      ${it.reply ? `<div class="tv-reply"><b>رد المركز</b>${esc(it.reply)}</div>` : ''}
    </div>`;
  }

  function screenHonor() {
    const teams = state.teams.slice();
    if (!teams.length) {
      return `<div class="tv-center"><p class="tv-kicker">لوحة الشرف</p><h2 class="tv-h">ما في فرق بعد</h2></div>`;
    }
    const top = (k) => teams.slice().sort((a, b) => b[k] - a[k])[0];
    const best = [
      { title: 'الأعلى نقاطاً', team: top('points'), val: `${top('points').points}`, unit: 'نقطة', gold: true },
      { title: 'الأكثر تعاوناً', team: top('coop'), val: `${top('coop').coop}`, unit: 'تعاون', gold: false },
      { title: 'الأكثر تنوعاً', team: top('diversity'), val: `${top('diversity').diversity}`, unit: 'تخصصات', gold: false },
    ];
    return `<div style="width:100%">
      <p class="tv-kicker">لوحة شرف الفرق · هذا الشهر</p>
      <div class="tv-honor">${best.map((x) => `<div class="honor ${x.gold ? 'gold' : ''}">
        <span>${x.title}</span>
        <b>${esc(x.team.name)}</b>
        <em>${x.val} ${x.unit}</em>
      </div>`).join('')}</div>
    </div>`;
  }

  function screenNews() {
    if (!state.announcements.length) {
      return `<div class="tv-center"><p class="tv-kicker">إعلانات المركز</p><h2 class="tv-h">ما في إعلانات حالياً</h2></div>`;
    }
    return `<div style="width:100%">
      <p class="tv-kicker">إعلانات المركز</p>
      <div class="tv-news">${state.announcements.slice(0, 4).map((a) => `<article>
        <h3>${esc(a.title)}</h3><p>${esc(a.body)}</p>
      </article>`).join('')}</div>
    </div>`;
  }

  const SCREEN_MODES = [
    { key: 'mission', label: 'المهمة الحالية', html: screenMission },
    { key: 'latest', label: 'أحدث الإجابات', html: screenLatest },
    { key: 'results', label: 'نتائج المهمة السابقة', html: screenResults },
    { key: 'idea', label: 'فكرة الأسبوع', html: screenIdea },
    { key: 'honor', label: 'لوحة الشرف', html: screenHonor },
    { key: 'news', label: 'إعلانات المركز', html: screenNews },
  ];

  function renderScreen() {
    const box = $('#view-screen');
    const mode = SCREEN_MODES[screenIndex];
    const chain = SCREEN_MODES.map((md, i) => {
      const bits = CHAIN_PIPS[i] || [1, 1];
      return `<button type="button" class="dtile ${i === screenIndex ? 'on' : ''} ${screenPaused ? 'paused' : ''}" data-act="goto" data-i="${i}" aria-label="${md.label}" aria-pressed="${i === screenIndex}">
        ${dominoSVG(bits[0], bits[1], i === screenIndex ? 'on' : 'off')}<i class="prog"></i>
      </button>`;
    }).join('');

    box.innerHTML = `
      <div class="screen-shell ${screenChrome ? 'chrome-on' : ''}">
        <div class="tv" id="tv">
          <div class="tv-top"><span class="tv-brand">DOMINOS UNIVERSE</span><span class="tv-mode">${mode.label}</span></div>
          <div class="tv-stage">${mode.html()}</div>
          <div class="tv-foot"><span>مركز دومينز · كلية العلوم</span><span>كل ما يظهر هنا اعتمده المشرف</span></div>
        </div>
        <div class="tv-bar">
          <div class="chain" aria-label="أوضاع الشاشة">${chain}</div>
          <div class="tv-ctrls">
            <button type="button" class="btn ghost" data-act="pause">${screenPaused ? 'متابعة التبديل' : 'إيقاف التبديل'}</button>
            <button type="button" class="btn ghost" data-act="fs">ملء الشاشة</button>
            <button type="button" class="btn ghost" data-act="hide-chrome">إخفاء الأدوات</button>
          </div>
        </div>
        <p class="screen-note">الشاشة للعرض فقط. جرّب: اعتمد إجابة في تبويب المشرف ثم ارجع هنا.</p>
      </div>`;
    tickCountdowns();
  }

  function stopScreenTimer() {
    clearInterval(screenTimer);
    screenTimer = null;
  }

  function startScreenTimer() {
    stopScreenTimer();
    if (view !== 'screen' || screenPaused) return;
    screenTimer = setInterval(() => {
      screenIndex = (screenIndex + 1) % SCREEN_MODES.length;
      renderScreen();
    }, ROTATE_MS);
  }

  function setScreenChrome(on) {
    screenChrome = !!on;
    if (screenChromeTimer) { clearTimeout(screenChromeTimer); screenChromeTimer = null; }
    if (screenChrome) {
      screenChromeTimer = setTimeout(() => {
        screenChrome = false;
        screenChromeTimer = null;
        updateNav();
        if (view === 'screen') renderScreen();
      }, 20000);
    }
    updateNav();
    if (view === 'screen') renderScreen();
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen();
    } else if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  // زر تبديل الدور يظهر بصفحة المشرف، وعالشاشة بس بعد كشف الأدوات بنقر الشعار 3 مرات.
  function updateNav() {
    const sw = $('.role-switch');
    if (!sw) return;
    const isSup = !!(IS_ADMIN && supToken && sup);
    sw.hidden = !isSup || (view === 'screen' && !screenChrome);
    $$('.role-switch [data-view]').forEach((b) => { b.hidden = b.dataset.view === 'student'; });
  }

  function showView(name) {
    if (!IS_ADMIN) {
      name = 'student';
    } else {
      if (name !== 'screen') name = 'supervisor';
      if (name === 'screen' && !(supToken && sup)) name = 'supervisor';
    }
    view = name;
    if (name === 'screen') {
      screenChrome = false;
      if (screenChromeTimer) { clearTimeout(screenChromeTimer); screenChromeTimer = null; }
    }
    $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + name; });
    $$('.role-switch [data-view]').forEach((b) => {
      const on = b.dataset.view === name;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (name === 'screen') {
      renderScreen();
      startScreenTimer();
    } else {
      stopScreenTimer();
    }
    if (!state) {
      // قبل ما توصل البيانات: اعرض البوابة المناسبة فوراً بدل شاشة فاضية
      if (name === 'supervisor') renderSupervisorLogin();
      else if (name === 'student' && !studentToken) renderStudentAuth();
      updateNav();
      return;
    }
    if (name === 'supervisor') {
      renderSupervisor();
      if (supToken) poll();
    }
    updateNav();
    window.scrollTo(0, 0);
  }

  // رسالة انقطاع الاتصال مع زر إعادة المحاولة، داخل الشاشة الظاهرة
  function showOfflineNotice() {
    const html = '<section class="card offline-card"><p class="muted" style="margin:0">ما قدرنا نوصل للبيانات. تأكد من الإنترنت، وبعدها اضغط «إعادة المحاولة».</p><button type="button" class="btn primary" data-act="retry-load" style="margin-top:12px">إعادة المحاولة</button></section>';
    const host = IS_ADMIN ? $('#view-supervisor') : $('#view-student');
    if (!host) return;
    const wrap = host.querySelector('.auth-wrap');
    if (wrap) {
      wrap.insertAdjacentHTML('afterbegin', html);
      // نخفي نموذج الدخول/المشرف وهو معطّل لأن السيرفر غير متاح
      wrap.querySelectorAll(':scope > :not(.offline-card)').forEach((el) => { el.style.display = 'none'; });
    } else {
      host.innerHTML = '<div class="auth-wrap">' + html + '</div>';
    }
  }

  function renderAll() {
    if (!state) return;
    updateNav();
    const a = document.activeElement;
    const typingAns = !!(a && a.id === 'answer-text');
    const caret = typingAns ? a.selectionStart : 0;
    // إذا المشرف عم يكتب بحقل، منحفظ مكان المؤشر ومنرجّعه بعد إعادة الرسم
    const textLike = !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && ['text', 'search', 'url', 'tel', 'password'].includes(a.type)));
    const supField = (!typingAns && textLike && a.id && a.closest && a.closest('#view-supervisor')) ? a.id : '';
    const supCaret = (supField && typeof a.selectionStart === 'number') ? a.selectionStart : 0;
    if (IS_ADMIN) renderSupervisor(); else renderStudent();
    if (view === 'screen') renderScreen();
    tickCountdowns();
    if (typingAns) {
      const ta = $('#answer-text');
      if (ta) { ta.focus(); try { ta.setSelectionRange(caret, caret); } catch (e) { /* ignore */ } }
    } else if (supField) {
      const el = document.getElementById(supField);
      if (el) {
        el.focus();
        try { el.setSelectionRange(supCaret, supCaret); } catch (e) { /* ignore */ }
      }
    }
  }

  // ---------- EVENTS ----------
  function onClick(e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const action = t.dataset.act;
    const id = t.dataset.id;
    switch (action) {
      case 'retry-load': location.reload(); break;
      case 'approve': approve(id); break;
      case 'reject': openReject(id); break;
      case 'best': toggleBest(id); break;
      case 'close-mission': closeMission(); break;
      case 'open-mission': openMission(); break;
      case 'save-idea': saveIdea(id); break;
      case 'toggle-sup-nav': {
        const wasOpen = supNavOpen;
        supNavOpen = !supNavOpen;
        renderSupervisor();
        if (wasOpen) {
          const btn = $('#view-supervisor [data-act="toggle-sup-nav"][aria-controls="sup-drawer"]');
          if (btn) btn.focus();
        }
        break;
      }
      case 'sup-tab':
        supTab = t.dataset.tab || 'review';
        supNavOpen = false;
        annEditId = null;
        missionEditId = null;
        bulkSel = new Set();
        bulkRejectIds = [];
        renderSupervisor();
        break;
      case 'goto-screen': supNavOpen = false; showView('screen'); break;
      case 'edit-mission': startEditMission(id); break;
      case 'del-mission':
        if (window.confirm('نحذف هذه المهمة القديمة من القوائم؟ إجابات الطلاب عليها بتضل بسجلهم.')) actSup('POST', `/api/missions/${encodeURIComponent(id)}/delete`);
        break;
      case 'bulk-approve': bulkApprove(); break;
      case 'bulk-reject': openBulkReject(); break;
      case 'export-xls': exportWeeklyXls(); break;
      case 'cancel-mission-edit':
        missionEditId = null;
        clearMissionDraft();
        renderSupervisor();
        break;
      case 'del-student': {
        const alias = t.dataset.alias || '';
        if (window.confirm(`نحذف حساب «${alias}»؟ رح تنمسح إجاباته ونقاطه، وما فيك ترجّعه.`)) {
          actSup('POST', '/api/supervisor/students/delete', { alias });
        }
        break;
      }
      case 'restore-ann': actSup('POST', `/api/announcements/${encodeURIComponent(id)}/restore`); break;
      case 'fill-alias': {
        const al = $('#auth-alias');
        let la = '';
        try { la = localStorage.getItem('du_last_alias') || ''; } catch (e) { /* ignore */ }
        if (al && la) { al.value = la; al.focus(); }
        break;
      }
      case 'notif-read':
        try { localStorage.setItem(notifSeenKey(), String(Date.now())); } catch (e) { /* ignore */ }
        renderStudent(true);
        break;
      case 'pin-open': openPinDialog(); break;
      case 'pin-cancel': { const pd = $('#pin-dialog'); if (pd && pd.open) pd.close(); break; }
      case 'reset-pin': resetStudentPin(t.dataset.alias || ''); break;
      case 'reopen':
        actSup('POST', `/api/submissions/${encodeURIComponent(id)}/reopen`);
        break;
      case 'edit-ann': {
        annEditId = id;
        const a = sup && sup.announcements ? sup.announcements.find((x) => x.id === id) : null;
        supDraft.annTitle = a ? a.title : '';
        supDraft.annBody = a ? a.body : '';
        renderSupervisor();
        { const p = $('#ann-panel'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        break;
      }
      case 'cancel-ann-edit':
        annEditId = null;
        supDraft.annTitle = ''; supDraft.annBody = '';
        renderSupervisor();
        break;
      case 'logout-all':
        if (window.confirm('نخرج المشرف من كل الأجهزة؟')) {
          api('POST', '/api/supervisor/logout-all', undefined, true)
            .then(() => { leaveSup(); toast('خرج المشرف من كل الأجهزة.'); })
            .catch((err) => { if (err.status === 401) leaveSup(); toast(err.message || 'صار خطأ.'); });
        }
        break;
      case 'del-ann':
        if (window.confirm('نحذف هذا الإعلان من الشاشة؟ فيك ترجّعه بعدين من «الإعلانات المحذوفة».')) actSup('DELETE', `/api/announcements/${encodeURIComponent(id)}`);
        break;
      case 'reset':
        if (window.confirm('نرجع البيانات التجريبية مثل أول مرة؟ هذا يمسح كل إجابات الطلاب ومحتوى الشاشة. حسابات الطلاب تبقى.')) {
          screenIndex = 0;
          actSup('POST', '/api/reset');
        }
        break;
      case 'logout-student': logoutStudent(); break;
      case 'sup-logout': logoutSup(); break;
      case 'publish-mission': actSup('POST', `/api/missions/${encodeURIComponent(id)}/publish`); break;
      case 'cancel-mission':
        if (window.confirm('نلغي جدولة هذه المهمة؟')) actSup('POST', `/api/missions/${encodeURIComponent(id)}/cancel`);
        break;
      case 'report-open': openReport(id); break;
      case 'report-hide': actSup('POST', `/api/reports/${encodeURIComponent(id)}`, { action: 'hide' }); break;
      case 'report-dismiss': actSup('POST', `/api/reports/${encodeURIComponent(id)}`, { action: 'dismiss' }); break;
      case 'auth-switch':
        authMode = authMode === 'login' ? 'register' : 'login';
        renderStudentAuth();
        break;
      case 'goto':
        screenIndex = Number(t.dataset.i) || 0;
        renderScreen();
        startScreenTimer();
        break;
      case 'pause':
        screenPaused = !screenPaused;
        renderScreen();
        startScreenTimer();
        break;
      case 'fs': toggleFullscreen(); break;
      case 'hide-chrome': setScreenChrome(false); break;
    }
  }

  async function init() {
    $('#brand-dom').innerHTML = dominoSVG(1, 2, 'on');

    $$('.role-switch [data-view]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
    $('.brand').addEventListener('click', (e) => {
      e.preventDefault();
      if (view === 'screen') {
        // 3 نقرات سريعة على الشعار تكشف/تخفي أزرار التحكم بالشاشة
        const now = Date.now();
        screenChromeTaps = screenChromeTaps.filter((t) => now - t < 1500);
        screenChromeTaps.push(now);
        if (screenChromeTaps.length >= 3) {
          screenChromeTaps = [];
          setScreenChrome(!screenChrome);
        }
        return;
      }
      showView(IS_ADMIN ? 'supervisor' : 'student');
    });

    document.addEventListener('click', onClick);
    document.addEventListener('keydown', (e) => {
      if (!IS_ADMIN || !supNavOpen) return;
      if (e.key === 'Escape') {
        supNavOpen = false;
        if (view === 'supervisor' && state) {
          renderSupervisor();
          const btn = $('#view-supervisor [data-act="toggle-sup-nav"][aria-controls="sup-drawer"]');
          if (btn) btn.focus();
        }
        return;
      }
      if (e.key === 'Tab' && view === 'supervisor') {
        const drawer = $('#sup-drawer');
        if (!drawer) return;
        const f = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', drawer);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1], active = document.activeElement;
        if (e.shiftKey && (active === first || !drawer.contains(active))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (active === last || !drawer.contains(active))) { e.preventDefault(); first.focus(); }
      }
    });

    const dialog = $('#reject-dialog');
    dialog.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-reason]');
      if (chip) $('#reject-reason').value = chip.dataset.reason;
    });
    dialog.addEventListener('close', onRejectClose);

    const rDialog = $('#report-dialog');
    if (rDialog) {
      rDialog.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-reason]');
        if (chip) $('#report-reason').value = chip.dataset.reason;
      });
      rDialog.addEventListener('close', onReportClose);
    }

    setInterval(tickCountdowns, 1000);
    { const pf = $('#pin-form'); if (pf) { pf.addEventListener('submit', submitPinChange); $$('input', pf).forEach((inp) => inp.addEventListener('input', () => setFieldErr(pf, inp.name, ''))); } }
    $('#view-student').innerHTML = '<div class="card"><p class="muted" style="margin:0">جاري تحميل البيانات…</p></div>';

    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
    try { studentToken = IS_ADMIN ? '' : (sessionStorage.getItem(TOKEN_KEY) || ''); } catch (e) { /* ignore */ }
    if (!IS_ADMIN) draft = readAnswerDraft();
    try { supToken = sessionStorage.getItem(SUP_KEY) || ''; } catch (e) { /* ignore */ }
    if (!IS_ADMIN) supToken = '';
    // اعرض البوابة فوراً قبل طلب البيانات، حتى لو تأخر السيرفر أو انقطع
    showView(IS_ADMIN ? 'supervisor' : 'student');

    try {
      await loadPublic();
      if (IS_ADMIN && supToken) {
        try {
          sup = await api('GET', '/api/supervisor/state', undefined, true);
        } catch (e) {
          clearSupSession();
        }
      }
      showView(IS_ADMIN ? 'supervisor' : 'student');
      document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
      setInterval(poll, POLL_MS);
    } catch (e) {
      showOfflineNotice();
    }
  }

  init();
})();
