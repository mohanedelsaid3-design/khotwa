(async () => {
  'use strict';
  await (window.KhotwaBackend?.ready || Promise.resolve(false));
  if (!window.KhotwaBackend?.configured) {
    const note = document.createElement('aside'); note.style.cssText='margin:24px auto;max-width:850px;padding:18px 22px;border:1px solid #f0c36d;background:#fff8e7;color:#6b4b00;border-radius:14px;line-height:1.8;font:600 16px Cairo,sans-serif';
    note.textContent='الموقع لم يتم ربطه بقاعدة البيانات بعد. افتح ملف README_DEPLOY_AR.md ونفّذ خطوات إعداد Supabase قبل إنشاء الحسابات أو استخدام لوحات التحكم.'; document.body.prepend(note);
    document.querySelectorAll('form').forEach(form => form.querySelectorAll('button[type=submit]').forEach(button => button.disabled=true));
    return;
  }
  const $ = (id) => document.getElementById(id);
  const USERS_KEY = 'khotwa_demo_users';
  const REQUESTS_KEY = 'khotwa_demo_requests';
  const AUTH_KEY = 'khotwa_auth_role';
  const DOCTOR_PROFILE_KEY = 'khotwa_demo_doctor_profile';
  const getUsers = () => safeRead(USERS_KEY, []);
  const getRequests = () => safeRead(REQUESTS_KEY, []);
  const saveRequests = (rows) => localStorage.setItem(REQUESTS_KEY, JSON.stringify(rows));
  const safeRead = (key, fallback) => { try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return value ?? fallback; } catch { return fallback; } };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  window.addEventListener('khotwa:backend:error', event => {
    const text = event.detail?.message || 'فشل حفظ البيانات على الخادم. راجع الاتصال وحاول تاني.';
    const node = document.getElementById('toast'); if (node) { node.textContent = `تنبيه: ${text}`; node.classList.add('show'); }
  });
  function notify(message) {
    let node = $('toast');
    if (!node) { node = document.createElement('div'); node.id = 'toast'; node.className = 'toast'; document.body.append(node); }
    node.textContent = message; node.classList.add('show');
    window.clearTimeout(notify.timer); notify.timer = window.setTimeout(() => node.classList.remove('show'), 2600);
  }
  function setSession(role, email, name = '') {
    sessionStorage.setItem(AUTH_KEY, role);
    sessionStorage.setItem('khotwa_user_email', email);
    sessionStorage.setItem('khotwa_user_name', name);
  }
  function guard(expectedRole) {
    const actual = window.KhotwaBackend?.role;
    if (actual !== expectedRole || window.KhotwaBackend?.profile?.is_active === false) { location.replace('login.html'); return false; }
    return true;
  }


  document.querySelectorAll('[data-logout]').forEach(button => button.addEventListener('click', () => {
    window.KhotwaBackend.signOut().finally(() => { sessionStorage.removeItem(AUTH_KEY); sessionStorage.removeItem('khotwa_user_email'); sessionStorage.removeItem('khotwa_user_name'); location.href = 'login.html'; });
  }));

  // Auth tabs.
  const tabs = [...document.querySelectorAll('.auth-tab')];
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(item => { const active = item === tab; item.classList.toggle('active', active); item.setAttribute('aria-selected', String(active)); });
    document.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== tab.dataset.tab; });
  }));

  $('patientRegister')?.addEventListener('submit', async event => {
    event.preventDefault();
    const name = $('registerName').value.trim();
    const email = $('registerEmail').value.trim().toLowerCase();
    const age = Number($('registerAge').value);
    const password = $('registerPassword').value;
    const error = $('registerError'); error.textContent = '';
    if (name.length < 3 || !/^\S+@\S+\.\S+$/.test(email) || !Number.isInteger(age) || age < 18 || age > 110 || password.length < 10 || !$('registerConsent').checked) {
      error.textContent = 'راجع الاسم والبريد والسن، وخلي كلمة المرور 10 أحرف على الأقل، ووافق على التنويه.'; return;
    }
    try {
      const result = await window.KhotwaBackend.signUpPatient({ name, email, age, password, consentAccepted: $('registerConsent').checked });
      if (result.session) { setSession('patient', email, name); location.href = 'patient.html'; }
      else { error.textContent = 'الحساب اتعمل. افتح رسالة التأكيد اللي وصلت لبريدك، وبعدها ارجع سجّل دخولك.'; }
    } catch (err) { error.textContent = err.message || 'تعذر إنشاء الحساب. راجع البيانات وحاول تاني.'; }
  });

  $('patientLogin')?.addEventListener('submit', async event => {
    event.preventDefault();
    const email = $('loginEmail').value.trim().toLowerCase();
    const password = $('loginPassword').value;
    const error = $('loginError'); error.textContent = '';
    try { const result = await window.KhotwaBackend.signIn(email, password, 'patient'); setSession('patient', email, result.profile.full_name); location.href = 'patient.html'; }
    catch (err) { error.textContent = err.message || 'تعذر تسجيل الدخول. راجع البريد وكلمة المرور.'; }
  });

  $('doctorLogin')?.addEventListener('submit', async event => {
    event.preventDefault();
    const email = $('doctorEmail').value.trim().toLowerCase();
    const password = $('doctorPassword').value;
    const error = $('doctorError'); error.textContent = '';
    try { const result = await window.KhotwaBackend.signIn(email, password, 'doctor'); setSession('doctor', email, result.profile.full_name); location.href = 'doctor.html'; }
    catch (err) { error.textContent = err.message || 'بيانات الدخول غير صحيحة أو الحساب مش معتمد كطبيب.'; }
  });

  function statusText(status) { return ({ new:'جديد', review:'قيد المراجعة', progress:'قيد المتابعة', done:'مكتمل' })[status] || 'جديد'; }
  function requestStatusClass(status) { return ['new','review','progress','done'].includes(status) ? status : 'new'; }
  function painLevel(value) { const n = Number(value); if (!Number.isFinite(n) || n < 0 || n > 10) return 'unknown'; return n === 0 ? 'none' : n <= 3 ? 'mild' : n <= 6 ? 'moderate' : 'severe'; }
  function painLevelLabel(value) { return ({ none:'مفيش ألم', mild:'ألم خفيف', moderate:'ألم متوسط', severe:'ألم شديد', unknown:'غير محدد' })[painLevel(value)]; }
  function colorPainSlider(input, output, label) {
    if (!input) return;
    const value = Number(input.value), level = painLevel(value), color = ({none:'#94a3b8',mild:'#16a34a',moderate:'#d89a13',severe:'#dc4b4b',unknown:'#64748b'})[level];
    input.dataset.severity = level;
    input.style.setProperty('--pain-color', color);
    input.style.setProperty('--pain-progress', `${value * 10}%`);
    if (output) { output.textContent = `${value} / 10`; output.style.color = color; }
    if (label) { label.textContent = painLevelLabel(value); label.style.color = color; label.dataset.severity = level; }
  }

  // Patient account area.
  if ($('patientRequestForm')) {
    if (!guard('patient')) return;
    const email = sessionStorage.getItem('khotwa_user_email');
    const users = getUsers();
    let profile = users.find(user => user.email === email);
    if (!profile) { location.replace('login.html'); return; }
    $('patientGreeting').textContent = profile.name;
    $('patientSideName').textContent = profile.name;
    if ($('patientProfileName')) $('patientProfileName').value = profile.name;
    if ($('patientProfileAge')) $('patientProfileAge').value = profile.age;
    if ($('patientProfilePhone')) $('patientProfilePhone').value = profile.phone || '';
    if ($('patientProfileGender')) $('patientProfileGender').value = profile.gender || '';
    let pendingPhotoData = /^(?:data:image\/(?:jpeg|png|webp);base64,|https:\/\/)/.test(profile.photoData || '') ? profile.photoData : '';
    const paintAvatar = () => {
      const preview = $('patientAvatarPreview'), side = $('patientSideAvatar');
      const name = profile.name || 'م';
      [preview, side].filter(Boolean).forEach(node => {
        node.replaceChildren();
        if (pendingPhotoData) { const img=document.createElement('img'); img.src=pendingPhotoData; img.alt='الصورة الشخصية'; node.append(img); }
        else node.textContent = name.trim().charAt(0) || 'م';
      });
    };
    paintAvatar();
    $('patientProfilePhoto')?.addEventListener('change', async event => {
      const file = event.target.files?.[0]; if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) { notify('اختار صورة JPG أو PNG أو WebP وحجمها أقل من 8 ميجابايت.'); event.target.value=''; return; }
      try {
        const source = await createImageBitmap(file); const scale=Math.min(1,512/Math.max(source.width,source.height));
        const canvas=document.createElement('canvas'); canvas.width=Math.round(source.width*scale); canvas.height=Math.round(source.height*scale);
        const ctx=canvas.getContext('2d'); ctx.drawImage(source,0,0,canvas.width,canvas.height); source.close?.();
        pendingPhotoData=canvas.toDataURL('image/jpeg',0.82); paintAvatar(); notify('معاينة الصورة جاهزة. اضغط حفظ بيانات الحساب لتثبيتها.');
      } catch { notify('مش قادر أقرأ الصورة دي. جرّب صورة تانية.'); }
    });
    $('removePatientPhoto')?.addEventListener('click',()=>{ pendingPhotoData=''; if ($('patientProfilePhoto')) $('patientProfilePhoto').value=''; paintAvatar(); notify('الصورة هتتشال بعد حفظ بيانات الحساب.'); });

    const paint = () => {
      const mine = getRequests().filter(row => row.patientEmail === email);
      $('patientTotal').textContent = mine.length;
      $('patientPending').textContent = mine.filter(row => row.status !== 'done').length;
      $('patientDone').textContent = mine.filter(row => row.status === 'done').length;
      const box = $('patientRequests'); box.replaceChildren();
      if (!mine.length) { box.innerHTML = '<div class="empty-state"><span>☷</span><strong>لسه مفيش طلبات مرتبطة بحسابك</strong><p>تقدر تسجل طلب تجريبي من النموذج اللي تحت.</p></div>'; return; }
      mine.forEach(row => {
        const card = document.createElement('article'); card.className = 'request-item';
        card.innerHTML = `<div><strong>${esc(row.id)} · ${esc(row.duration || 'مدة غير محددة')}</strong><small>${new Date(row.createdAt).toLocaleString('ar-EG')} · شدة الألم ${esc(row.pain)}/10${row.doctorNote ? `<br>ملاحظة الفريق: ${esc(row.doctorNote)}` : ''}</small><div class="voice-player-host" data-audio-player="doctor-note:${esc(row.id)}"></div></div><span class="status-badge status-${requestStatusClass(row.status)}">${statusText(row.status)}</span>`;
        box.append(card);
      });
      document.dispatchEvent(new CustomEvent('khotwa:audio:refresh'));
    };

    $('patientProfileForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const name = $('patientProfileName').value.trim();
      const age = Number($('patientProfileAge').value);
      const phone = $('patientProfilePhone').value.replace(/[\s()-]/g, '');
      const gender = $('patientProfileGender').value;
      const error = $('patientProfileError'); error.textContent = '';
      if (name.length < 3 || !Number.isInteger(age) || age < 18 || age > 110 || (phone && !/^(?:01[0125]\d{8}|\+201[0125]\d{8}|00201[0125]\d{8})$/.test(phone))) {
        error.textContent = 'راجع الاسم والسن ورقم الموبايل المصري.'; return;
      }
      const rows = getUsers(); const index = rows.findIndex(user => user.email === email);
      if (index < 0) return;
      rows[index] = { ...rows[index], name, age, phone, gender, photoData: pendingPhotoData || '', photoPath: pendingPhotoData ? rows[index].photoPath : '', updatedAt: new Date().toISOString() };
      localStorage.setItem(USERS_KEY, JSON.stringify(rows)); await window.KhotwaBackend.flush(); profile = rows[index];
      $('patientGreeting').textContent = name; $('patientSideName').textContent = name; paintAvatar(); sessionStorage.setItem('khotwa_user_name', name);
      notify('اتحدّثت بيانات حسابك على الخادم.');
    });

    const historyForm = $('medicalHistoryForm');
    const historyFields = ['diagnosis','side','onset','painLocation','morningStiffness','walkLimit','weight','height','activityLevel','painTriggers','painRelief','patientGoal','injury','surgery','imaging','imagingDate','injuryDetails','medications','allergies','treatmentResponse','otherNotes'];
    const historyGroups = ['symptoms','limitations','conditions','previousTreatments'];
    function updateHistoryProgress() {
      if (!historyForm) return;
      const required = [...historyForm.querySelectorAll('[required]')];
      const completed = required.filter(node => node.type === 'checkbox' ? node.checked : String(node.value || '').trim() !== '').length;
      const percent = required.length ? Math.round(completed / required.length * 100) : 0;
      $('historyProgressBar').style.width = `${percent}%`;
      $('historyProgressText').textContent = `اكتمال البيانات المطلوبة: ${percent}%`;
    }
    function restoreHistory() {
      const h = profile.medicalHistory || {};
      historyFields.forEach(key => { const node = historyForm?.querySelector(`[name="${key}"]`); if (node && h[key] !== undefined) node.value = h[key]; });
      historyGroups.forEach(key => historyForm?.querySelectorAll(`[name="${key}"]`).forEach(node => { node.checked = Array.isArray(h[key]) && h[key].includes(node.value); }));
      if (h.completed) {
        $('historySavedBadge').textContent = 'اتحفظ بتاريخ'; $('historySavedBadge').className = 'history-badge history-complete';
        $('historySavedAt').textContent = `آخر تحديث: ${new Date(h.savedAt).toLocaleString('ar-EG')}`;
        $('historyProgressBar').style.width = '100%';
        $('historyProgressText').textContent = 'اكتمال البيانات المطلوبة: 100%';
      } else updateHistoryProgress();
    }
    restoreHistory();
    historyForm?.addEventListener('input', updateHistoryProgress); historyForm?.addEventListener('change', updateHistoryProgress);
    historyForm?.addEventListener('submit', async event => {
      event.preventDefault();
      const error = $('historyError'); error.textContent = '';
      if (!historyForm.reportValidity() || !$('historyConsent').checked) { error.textContent = 'راجع الحقول المطلوبة ووافق على حفظ بياناتك لغرض الاستشارة.'; return; }
      const fd = new FormData(historyForm); const history = {};
      historyFields.forEach(key => history[key] = String(fd.get(key) || '').trim());
      historyGroups.forEach(key => history[key] = fd.getAll(key).map(String));
      history.completed = true; history.savedAt = new Date().toISOString();
      history.consentAccepted = $('historyConsent').checked; history.consentNoticeVersion = 'v1-2026-11-24';
      const usersNow = getUsers(); const idx = usersNow.findIndex(user => user.email === email);
      if (idx < 0) return;
      usersNow[idx].medicalHistory = history; usersNow[idx].updatedAt = new Date().toISOString();
      localStorage.setItem(USERS_KEY, JSON.stringify(usersNow)); await window.KhotwaBackend.flush(); profile = usersNow[idx];
      $('historySavedBadge').textContent = 'الملف محفوظ'; $('historySavedBadge').className = 'history-badge history-complete';
      $('historySavedAt').textContent = `آخر تحديث: ${new Date(history.savedAt).toLocaleString('ar-EG')}`;
      $('historyProgressBar').style.width = '100%';
      notify('اتحفظ التاريخ المرضي على الخادم بنجاح.');
    });

    const slider = $('requestPain');
    const painLabel = $('requestPainSeverity');
    const updateRequestPain = () => colorPainSlider(slider, $('requestPainValue'), painLabel);
    slider?.addEventListener('input', updateRequestPain); updateRequestPain();
    $('patientRequestForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const phone = $('requestPhone').value.replace(/[\s()-]/g, '');
      const complaint = $('requestComplaint').value.trim();
      const error = $('patientRequestError'); error.textContent = '';
      if (!profile.medicalHistory?.completed || profile.medicalHistory.consentAccepted !== true || profile.medicalHistory.consentNoticeVersion !== 'v1-2026-11-24') { error.textContent = 'قبل طلب الاستشارة، كمّل واحفظ شيت التاريخ المرضي ووافق على حفظه لغرض الاستشارة.'; $('medical-history').scrollIntoView({behavior:'smooth'}); return; }
      if (!/^(?:01[0125]\d{8}|\+201[0125]\d{8}|00201[0125]\d{8})$/.test(phone) || complaint.length < 8 || !$('requestConsent').checked) { error.textContent = 'راجع رقم الموبايل والشكوى، ولازم توافق على التنويه.'; return; }
      const rows = getRequests();
      rows.unshift({ id: `REQ-${crypto.randomUUID()}`, createdAt: new Date().toISOString(), patientName: profile.name, age: profile.age, gender: profile.gender || '', phone, duration: $('requestDuration').value, pain: Number(slider.value), complaint, medicalHistory: profile.medicalHistory, status: 'new', source: 'patient-portal', patientEmail: email, consentAccepted: $('requestConsent').checked, consentAcceptedAt: new Date().toISOString(), consentNoticeVersion: 'v1-2026-11-24' });
      saveRequests(rows); await window.KhotwaBackend.flush(); event.target.reset(); slider.value = 5; updateRequestPain();
      $('requestPhone').value = profile.phone || ''; paint(); notify('اتسجل طلب الاستشارة على حسابك بنجاح.');
    });
    if ($('requestPhone') && profile.phone) $('requestPhone').value = profile.phone;
    paint();
  }

  // Doctor dashboard.
  if ($('requestsTableBody')) {
    if (!guard('doctor')) return;
    let selectedId = null;
    let selectedDetails = null;
    let returnFocus = null;
    const doctorProfile = safeRead(DOCTOR_PROFILE_KEY, { name:'د. فريق Group 37', specialty:'العلاج الطبيعي والتأهيل', clinic:'مشروع خطوة أريح', phone:'', photoData:'' });
    let pendingDoctorPhoto = /^(?:data:image\/(?:jpeg|png|webp);base64,|https:\/\/)/.test(doctorProfile.photoData || '') ? doctorProfile.photoData : '';
    const paintDoctorAvatar = () => { [ $('doctorAvatarPreview'), $('doctorSidebarAvatar') ].filter(Boolean).forEach(node => { node.replaceChildren(); if (pendingDoctorPhoto) { const img=document.createElement('img'); img.src=pendingDoctorPhoto; img.alt='الصورة الشخصية للطبيب'; node.append(img); } else node.textContent=(doctorProfile.name || 'ط').trim().charAt(0); }); };
    paintDoctorAvatar();
    $('doctorProfilePhoto')?.addEventListener('change', async event => { const file=event.target.files?.[0]; if(!file)return; if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>8*1024*1024){notify('اختار صورة JPG أو PNG أو WebP أقل من 8 ميجابايت.');event.target.value='';return;} try{const source=await createImageBitmap(file);const scale=Math.min(1,512/Math.max(source.width,source.height));const canvas=document.createElement('canvas');canvas.width=Math.round(source.width*scale);canvas.height=Math.round(source.height*scale);canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);source.close?.();pendingDoctorPhoto=canvas.toDataURL('image/jpeg',.82);paintDoctorAvatar();notify('معاينة صورة الطبيب جاهزة؛ احفظ ملف الطبيب لتثبيتها.');}catch{notify('مش قادر أقرأ الصورة دي. جرّب صورة تانية.');}});
    $('removeDoctorPhoto')?.addEventListener('click',()=>{pendingDoctorPhoto='';if($('doctorProfilePhoto'))$('doctorProfilePhoto').value='';paintDoctorAvatar();notify('الصورة هتتشال لما تحفظ الملف.');});
    const profileForm = $('doctorProfileForm');
    $('doctorHeaderName').textContent = doctorProfile.name || 'د. فريق Group 37';
    $('doctorSidebarName').textContent = doctorProfile.name || 'حساب الطبيب';
    if (profileForm) {
      $('doctorName').value = doctorProfile.name || '';
      $('doctorSpecialty').value = doctorProfile.specialty || '';
      $('doctorClinic').value = doctorProfile.clinic || '';
      $('doctorPhone').value = doctorProfile.phone || '';
    }
    const render = () => {
      const rows = getRequests();
      const query = ($('requestSearch').value || '').trim().toLowerCase();
      const filter = $('statusFilter').value;
      $('statTotal').textContent = rows.length;
      const registeredPatients = getUsers();
      if ($('statPatients')) $('statPatients').textContent = registeredPatients.length;
      if ($('statHistoryComplete')) $('statHistoryComplete').textContent = registeredPatients.filter(user => Boolean(user.medicalHistory?.completed)).length;
      $('statNew').textContent = rows.filter(row => row.status === 'new').length;
      $('statProgress').textContent = rows.filter(row => row.status === 'progress' || row.status === 'review').length;
      $('statDone').textContent = rows.filter(row => row.status === 'done').length;
      const painValues = rows.map(row => Number(row.pain)).filter(value => Number.isFinite(value) && value >= 0 && value <= 10);
      const averagePain = painValues.length ? (painValues.reduce((sum, value) => sum + value, 0) / painValues.length).toFixed(1) : '—';
      if ($('statPainAverage')) $('statPainAverage').textContent = averagePain;
      const counts = { new: 0, review: 0, progress: 0, done: 0, none: 0, mild: 0, moderate: 0, severe: 0 };
      rows.forEach(row => {
        if (Object.prototype.hasOwnProperty.call(counts, row.status)) counts[row.status] += 1;
        if (row.pain === null || row.pain === undefined || row.pain === '') return;
        const pain = Number(row.pain);
        if (!Number.isFinite(pain) || pain < 0 || pain > 10) return;
        if (pain === 0) counts.none += 1;
        else if (pain <= 3) counts.mild += 1;
        else if (pain <= 6) counts.moderate += 1;
        else counts.severe += 1;
      });
      const setBar = (barId, countId, value) => { if ($(countId)) $(countId).textContent = value; if ($(barId)) $(barId).style.width = `${rows.length ? value / rows.length * 100 : 0}%`; };
      setBar('barNew','countNew',counts.new); setBar('barReview','countReview',counts.review); setBar('barProgress','countProgress',counts.progress); setBar('barDone','countDone',counts.done);
      setBar('barPainNone','countPainNone',counts.none); setBar('barPainMild','countPainMild',counts.mild); setBar('barPainModerate','countPainModerate',counts.moderate); setBar('barPainSevere','countPainSevere',counts.severe);
      const filtered = rows.filter(row => (filter === 'all' || row.status === filter) && (`${row.patientName} ${row.phone} ${row.id}`).toLowerCase().includes(query));
      const body = $('requestsTableBody'); body.replaceChildren(); $('emptyRequests').hidden = filtered.length > 0;
      filtered.forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><div class="patient-cell"><strong>${esc(row.patientName || 'زائر الموقع')}</strong><small>${esc(row.id)} · ${esc(row.phone || 'بدون رقم')}</small></div></td><td>${esc(row.age || '—')}</td><td><span class="pain-score pain-${painLevel(row.pain)}">${esc(row.pain ?? '—')}/10</span></td><td>${esc(row.duration || '—')}</td><td>${new Date(row.createdAt).toLocaleDateString('ar-EG')}</td><td><span class="status-badge status-${requestStatusClass(row.status)}">${statusText(row.status)}</span></td><td><button class="table-action" data-open="${esc(row.id)}">التفاصيل</button></td>`;
        body.append(tr);
      });
      body.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => openRequest(button.dataset.open)));
      renderAccounts();
    };
    function renderAccounts() {
      const tbody = $('patientAccountsBody'); if (!tbody) return;
      const query = ($('accountSearch')?.value || '').trim().toLowerCase();
      const filter = $('accountStatusFilter')?.value || 'all';
      const users = getUsers().filter(user => {
        const matches = `${user.name} ${user.email}`.toLowerCase().includes(query);
        const active = user.active !== false, hasHistory = Boolean(user.medicalHistory?.completed);
        return matches && (filter === 'all' || (filter === 'active' && active) || (filter === 'disabled' && !active) || (filter === 'history' && hasHistory) || (filter === 'no-history' && !hasHistory));
      });
      $('accountCount').textContent = `${getUsers().length} حساب`;
      tbody.replaceChildren(); $('emptyAccounts').hidden = users.length > 0;
      users.forEach(user => {
        const tr = document.createElement('tr');
        const avatar = /^(?:data:image\/(?:jpeg|png|webp);base64,|https:\/\/)/.test(user.photoData || '')
          ? `<img src="${esc(user.photoData)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
          : `<span class="account-avatar-fallback" aria-hidden="true">${esc((user.name || 'م').trim().charAt(0))}</span>`;
        tr.innerHTML = `<td><div class="account-patient-cell">${avatar}<div><strong>${esc(user.name)}</strong><small>${esc(user.phone || 'من غير رقم')}</small></div></div></td><td>${esc(user.email)}</td><td>${esc(user.age)}</td><td><span class="status-badge ${user.medicalHistory?.completed?'status-done':'status-review'}">${user.medicalHistory?.completed?'مكتمل':'ناقص'}</span></td><td><span class="status-badge ${user.active===false?'status-new':'status-done'}">${user.active===false?'متوقف':'نشط'}</span></td><td><div class="account-actions"><button class="table-action" data-account-history="${esc(user.email)}">الملف الطبي</button><button class="table-action" data-account-edit="${esc(user.email)}">تعديل</button><button class="table-action" data-account-toggle="${esc(user.email)}">${user.active===false?'تفعيل':'تعطيل'}</button><button class="table-action danger-action" data-account-delete="${esc(user.email)}">حذف</button></div></td>`;
        tbody.append(tr);
      });
      tbody.querySelectorAll('[data-account-edit]').forEach(btn => btn.addEventListener('click', () => editUser(btn.dataset.accountEdit)));
      tbody.querySelectorAll('[data-account-history]').forEach(btn => btn.addEventListener('click', () => openUserHistory(btn.dataset.accountHistory)));
      tbody.querySelectorAll('[data-account-toggle]').forEach(btn => btn.addEventListener('click', async () => {
        const usersNow=getUsers(),idx=usersNow.findIndex(u=>u.email===btn.dataset.accountToggle); if(idx<0)return;
        usersNow[idx].active=usersNow[idx].active===false; localStorage.setItem(USERS_KEY,JSON.stringify(usersNow)); await window.KhotwaBackend.flush(); renderAccounts(); notify(usersNow[idx].active?'تم تفعيل حساب المريض.':'تم إيقاف حساب المريض.');
      }));
      tbody.querySelectorAll('[data-account-delete]').forEach(btn => btn.addEventListener('click', async () => {
        const target=btn.dataset.accountDelete; if(!confirm('متأكد إنك عايز تحذف حساب المريض وبياناته الصحية وطلباته نهائيًا من قاعدة البيانات؟ الإجراء مش قابل للتراجع.'))return;
        localStorage.setItem(USERS_KEY,JSON.stringify(getUsers().filter(u=>u.email!==target)));
        await window.KhotwaBackend.flush();
        saveRequests(getRequests().filter(r=>r.patientEmail!==target)); render(); notify('تم حذف حساب المريض وبياناته من قاعدة البيانات.');
      }));
    }
    async function openUserHistory(email) {
      const user=getUsers().find(u=>u.email===email); if(!user)return;
      $('userHistoryDetails').textContent = 'جاري تحميل الملف الطبي بأمان…';
      $('userHistoryModal').hidden=false;
      let h = null;
      try { h = await window.KhotwaBackend.getPatientHistory(user.id, 'medical_history'); }
      catch (error) { $('userHistoryDetails').textContent = error?.message || 'تعذر تحميل الملف الطبي.'; return; }
      const labels=h?[['التشخيص السابق',h.diagnosis],['الركبة',h.side],['بداية الألم',h.onset],['مكان الألم',h.painLocation],['تيبّس الصباح',h.morningStiffness],['القدرة على المشي',h.walkLimit],['الوزن (كجم)',h.weight],['الطول (سم)',h.height],['مستوى النشاط',h.activityLevel],['ما يزود الألم',h.painTriggers],['ما يخفف الألم',h.painRelief],['هدف المريض',h.patientGoal],['الأعراض',(h.symptoms||[]).join('، ')],['الأنشطة المتأثرة',(h.limitations||[]).join('، ')],['إصابة قديمة',h.injury],['عملية سابقة',h.surgery],['الفحوصات',h.imaging],['تاريخ الفحص',h.imagingDate],['تفاصيل الإصابة/العملية',h.injuryDetails],['الأمراض المصاحبة',(h.conditions||[]).join('، ')],['الأدوية',h.medications],['الحساسية',h.allergies],['العلاجات السابقة',(h.previousTreatments||[]).join('، ')],['الاستجابة للعلاج',h.treatmentResponse],['ملاحظات إضافية',h.otherNotes]]:[];
      const historyAvatar = /^(?:data:image\/(?:jpeg|png|webp);base64,|https:\/\/)/.test(user.photoData || '') ? `<img src="${esc(user.photoData)}" alt="الصورة الشخصية للمريض">` : `<span class="account-avatar-fallback" aria-hidden="true">${esc((user.name || 'م').trim().charAt(0))}</span>`;
      $('userHistoryDetails').innerHTML=`<div class="patient-history-identity">${historyAvatar}<div><strong>${esc(user.name)}</strong><small>${esc(user.email)} · ${esc(user.age)} سنة</small></div></div>${h?.completed?`<div class="modal-facts">${labels.map(([label,value])=>`<div><small>${esc(label)}</small><strong>${esc(value||'—')}</strong></div>`).join('')}</div><small class="history-date">آخر تحديث: ${esc(new Date(h.savedAt).toLocaleString('ar-EG'))}</small>`:'<p class="complaint-detail">المريض لسه ما ملأش ملف التاريخ المرضي.</p>'}`;
      window.KhotwaMedia?.renderPlayer($('userHistoryAudioPlayer'), `patient-history:${email}`, 'ملاحظة المريض الصوتية'); $('closeUserHistory').focus();
    }
    $('closeUserHistory')?.addEventListener('click',()=>{$('userHistoryModal').hidden=true;}); $('userHistoryModal')?.addEventListener('click',e=>{if(e.target===$('userHistoryModal'))$('userHistoryModal').hidden=true;});
    function editUser(email) {
      const user=getUsers().find(u=>u.email===email); if(!user)return;
      $('editUserEmail').value=user.email; $('editUserName').value=user.name; $('editUserAge').value=user.age; $('editUserPhone').value=user.phone||''; $('editUserGender').value=user.gender||''; $('editUserStatus').value=user.active===false?'disabled':'active'; $('userEditError').textContent=''; $('userEditModal').hidden=false; $('editUserName').focus();
    }
    $('userEditForm')?.addEventListener('submit', async event => {
      event.preventDefault(); const email=$('editUserEmail').value; const name=$('editUserName').value.trim(); const age=Number($('editUserAge').value); const phone=$('editUserPhone').value.replace(/[\s()-]/g,''); const gender=$('editUserGender').value;
      if(name.length<3 || !Number.isInteger(age)||age<18||age>110||(phone&&!/^(?:01[0125]\d{8}|\+201[0125]\d{8}|00201[0125]\d{8})$/.test(phone))){$('userEditError').textContent='راجع الاسم والسن ورقم الموبايل المصري.';return;}
      const users=getUsers(),idx=users.findIndex(u=>u.email===email);if(idx<0)return;users[idx]={...users[idx],name,age,phone,gender,active:$('editUserStatus').value==='active',updatedAt:new Date().toISOString()};localStorage.setItem(USERS_KEY,JSON.stringify(users));await window.KhotwaBackend.flush();$('userEditModal').hidden=true;render();notify('اتحفظت تعديلات حساب المريض.');
    });
    const closeUserEdit=()=>{$('userEditModal').hidden=true;}; $('closeUserEdit')?.addEventListener('click',closeUserEdit); $('userEditModal')?.addEventListener('click',e=>{if(e.target===$('userEditModal'))closeUserEdit();});
    $('resetUserPassword')?.addEventListener('click', async () => {
      const email=$('editUserEmail').value; if(!email)return;
      if(!confirm('هنبعت رابط تغيير كلمة المرور على بريد المريض. تكمل؟'))return;
      try { await window.KhotwaBackend.resetPatientPassword(email); notify('لو البريد مسجل، هيوصله رابط آمن لتغيير كلمة المرور.'); }
      catch(err) { $('userEditError').textContent=err.message || 'تعذر إرسال رابط تغيير كلمة المرور.'; }
    });

    $('accountSearch')?.addEventListener('input',renderAccounts); $('accountStatusFilter')?.addEventListener('change',renderAccounts);
    async function openRequest(id) {
      const row = getRequests().find(item => item.id === id); if (!row) return; selectedId = id;
      const linkedUser = getUsers().find(user => user.email === row.patientEmail);
      let h = null;
      if (row.patientId) {
        try {
          selectedDetails = await window.KhotwaBackend.getConsultationDetails(id);
          h = await window.KhotwaBackend.getPatientHistory(row.patientId, 'medical_history');
        } catch (error) { notify(error?.message || 'تعذر تحميل تفاصيل الطلب أو التاريخ المرضي.'); return; }
      } else { selectedDetails = { complaint: row.complaint || '', doctor_note: row.doctorNote || '' }; h = row.medicalHistory || linkedUser?.medicalHistory || null; }
      row.complaint = selectedDetails?.complaint || '';
      row.doctorNote = selectedDetails?.doctor_note || '';
      const historyLabels = h ? [['التشخيص السابق',h.diagnosis],['الركبة',h.side],['بداية الألم',h.onset],['مكان الألم',h.painLocation],['تيبس الصباح',h.morningStiffness],['حد المشي',h.walkLimit],['الوزن بالكيلو',h.weight],['الطول بالسنتيمتر',h.height],['مستوى النشاط',h.activityLevel],['ما يزود الألم',h.painTriggers],['ما يخفف الألم',h.painRelief],['هدف المريض',h.patientGoal],['إصابة سابقة',h.injury],['عملية سابقة',h.surgery],['الفحوصات',h.imaging],['تاريخ الفحص',h.imagingDate],['الأعراض', (h.symptoms||[]).join('، ')],['علامات تستدعي تقييم عاجل', (h.symptoms||[]).filter(item => ['حرارة عامة أو قشعريرة','صعوبة أو عجز عن تحميل الوزن'].includes(item)).join('، ') || 'لم يتم اختيارها'],['الأنشطة المتأثرة',(h.limitations||[]).join('، ')],['الأمراض المصاحبة',(h.conditions||[]).join('، ')],['العلاجات السابقة',(h.previousTreatments||[]).join('، ')],['الأدوية الحالية',h.medications],['الحساسية',h.allergies],['تفاصيل الإصابة/العملية',h.injuryDetails],['الاستجابة للعلاج',h.treatmentResponse],['ملاحظات إضافية',h.otherNotes]] : [];
      $('modalDetails').innerHTML = `<div class="modal-facts">${[['الاسم',row.patientName],['السن',row.age || '—'],['رقم الموبايل',row.phone || '—'],['النوع',row.gender || '—'],['مدة الألم',row.duration || '—'],['شدة الألم',`${row.pain ?? '—'} / 10`],['تاريخ الطلب',new Date(row.createdAt).toLocaleString('ar-EG')],['البريد المرتبط',row.patientEmail || 'غير متاح']].map(([label,value]) => `<div><small>${esc(label)}</small><strong>${esc(value || '—')}</strong></div>`).join('')}</div><p class="complaint-detail"><b>تفاصيل الشكوى:</b><br>${esc(row.complaint || 'لا توجد تفاصيل')}</p><h3 class="history-modal-title">التاريخ المرضي</h3>${h ? `<div class="modal-facts">${historyLabels.map(([label,value]) => `<div><small>${esc(label)}</small><strong>${esc(value || '—')}</strong></div>`).join('')}</div><small class="history-date">آخر تحديث للملف: ${esc(h.savedAt ? new Date(h.savedAt).toLocaleString('ar-EG') : 'غير محدد')}</small>` : '<p class="complaint-detail">المريض لسه ما سجلش التاريخ المرضي.</p>'}`;
      returnFocus = document.activeElement;
      $('modalStatus').value = requestStatusClass(row.status); $('doctorNote').value = row.doctorNote || ''; if ($('doctorAudioConsent')) $('doctorAudioConsent').checked = false; $('doctorNote').dataset.audioKey = `doctor-note:${row.id}`; $('requestModal').hidden = false; window.KhotwaMedia?.renderPlayer($('doctorNoteAudioPlayer'), `doctor-note:${row.id}`, 'الملاحظة الصوتية للطبيب'); window.KhotwaMedia?.renderPlayer($('patientHistoryAudioPlayer'), `patient-history:${row.patientEmail || ''}`, 'ملاحظة المريض الصوتية');
      $('closeModal').focus();
    }
    const closeRequestModal = () => { $('requestModal').hidden = true; returnFocus?.focus(); };
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('requestModal').hidden) closeRequestModal(); });
    $('requestSearch').addEventListener('input', render); $('statusFilter').addEventListener('change', render);
    $('closeModal').addEventListener('click', closeRequestModal);
    $('requestModal').addEventListener('click', event => { if (event.target === $('requestModal')) closeRequestModal(); });
    $('saveRequest').addEventListener('click', async () => {
      const rows = getRequests(); const index = rows.findIndex(row => row.id === selectedId); if (index < 0) return;
      rows[index].status = $('modalStatus').value; rows[index].complaint = selectedDetails?.complaint || rows[index].complaint || ''; rows[index].doctorNote = $('doctorNote').value.trim(); rows[index].updatedAt = new Date().toISOString(); saveRequests(rows);
      await window.KhotwaBackend.flush();
      closeRequestModal(); render(); notify('تم حفظ تحديث الطلب على قاعدة البيانات.');
    });
    $('exportCsv').addEventListener('click', () => {
      const rows = getRequests(); if (!rows.length) { notify('مفيش بيانات للتصدير لسه.'); return; }
      const header = ['رقم الطلب','الاسم','السن','النوع','رقم الموبايل','مدة الألم','شدة الألم','الحالة','تاريخ الطلب','الشكوى'];
      const csv = [header, ...rows.map(row => [row.id,row.patientName,row.age,row.gender,row.phone,row.duration,row.pain,statusText(row.status),row.createdAt,row.complaint])].map(row => row.map(value => `"${String(value ?? '').replace(/"/g,'""')}"`).join(',')).join('\n');
      const blob = new Blob(['\ufeff' + csv], { type:'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'khotwa-demo-requests.csv'; anchor.click(); URL.revokeObjectURL(url);
    });
    const bindToggle = (id, key, stateId, on, off) => {
      const input = $(id); const stored = localStorage.getItem(key); if (stored !== null) input.checked = stored === 'true';
      $(stateId).textContent = input.checked ? on : off;
      input.addEventListener('change', async () => { localStorage.setItem(key, String(input.checked)); try { await window.KhotwaBackend.flush(); $(stateId).textContent = input.checked ? on : off; notify('تم تحديث الإعداد على الخادم.'); } catch (err) { notify('تعذر حفظ الإعداد. راجع الاتصال.'); } });
    };
    bindToggle('noticeToggle','khotwa_notice_enabled','noticeState','مفعّلة','متوقفة');
    const announcement = $('siteAnnouncement');
    announcement.value = localStorage.getItem('khotwa_public_notice') || '';
    const updateAnnouncementLength = () => $('announcementLength').textContent = `${announcement.value.length} / 180`;
    updateAnnouncementLength(); announcement.addEventListener('input', updateAnnouncementLength);
    $('saveAnnouncement').addEventListener('click', async () => {
      localStorage.setItem('khotwa_public_notice', announcement.value.trim());
      await window.KhotwaBackend.flush(); notify('اتحفظت الرسالة وهتظهر لكل الزوار لو التفعيل شغال.');
    });
    $('clearAnnouncement').addEventListener('click', async () => {
      announcement.value = ''; localStorage.removeItem('khotwa_public_notice'); updateAnnouncementLength(); await window.KhotwaBackend.flush(); notify('اتمسحت رسالة التوعية من الموقع.');
    });
    const SITE_KEY='khotwa_site_settings';
    const defaultSiteSettings={heroTitle:'خشونة الركبة مش نهاية الحركة.. افهم ركبتك وارجع لحياتك الطبيعية',heroLead:'ألم الركبة ممكن يغيّر تفاصيل يومك، بس ده مش معناه إنك توقف حياتك. هنا هتفهم يعني إيه خشونة، وإزاي الحركة والتمارين المناسبة ونصايح بسيطة يساعدوك تتحكم في الأعراض.',weightFact:'في دراسة على 142 شخصًا أكبر سنًا وعندهم زيادة وزن وخشونة ركبة، فقدان 1 كجم ارتبط بانخفاض نحو 4 كجم-قوة في قوة الضغط على الركبة مع كل خطوة أثناء المشي. ودراسة تانية على 157 شخصًا عندهم سمنة وخشونة لقت تقديرًا يقارب 2.2 كجم-قوة لكل 1 كجم. دي نتائج ميكانيكية من مجموعات بحثية وظروف مشي محددة، مش معادلة ثابتة لكل شخص أو كل نشاط.',understandTitle:'يعني إيه خشونة الركبة؟',understandLead:'خلّينا نبسّطها: مفصل الركبة مش عظمة بتحتك في عظمة طول الوقت. فيه طبقة ناعمة بتساعد الحركة تبقى أسهل.',dailyTitle:'دليل العناية بالركبة في يومك',dailyLead:'اختار الموضوع اللي يهمك، وشوف إيه اللي ممكن يساعدك وإيه الأفضل تقلله أو تعدّله.',exerciseTitle:'مكتبة تمارين منزلية',exerciseLead:'التمارين دي أمثلة تعليمية للبداية؛ اختار التمرين والجرعة حسب تقييم أخصائي العلاج الطبيعي وتحملك.',mythTitle:'خرافات ولا حقايق؟',mythLead:'خلّينا نفرّق بين الكلام المنتشر والمعلومات اللي بتدعمها الإرشادات والأبحاث.',primary:'#0284C7',secondary:'#0D9488',heroImage:'https://images.pexels.com/photos/20860624/pexels-photo-20860624.jpeg?auto=compress&cs=tinysrgb&w=1600',anatomyImage:'https://public.cdn.cloud.veterans.gc.ca/images/mental-and-physical-health/mental-health-and-wellness/compensation-illness-or-injury/disability-benefits/entitlement-eligibility-guidelines/az-index/osteoarthritis/knee-anatomy-figure-1.png',videos:['-cGsBNpVPC8','J0JGkGLW9ow','IOCMerjw2ic','J9giOqA8IEs'],visible:{understand:true,daily:true,exercises:true,myths:true,consult:true}};
    const storedSiteSettings=safeRead(SITE_KEY,{}); const oldV4VideoIds=['-cGsBNpVPC8','mWFfkWu9_Vo','IOCMerjw2ic','gX8Asaz7ilI']; const storedVideos=Array.isArray(storedSiteSettings.videos)?storedSiteSettings.videos:null; const needsVideoMigration=storedVideos&&storedVideos.length===4&&storedVideos.every((id,index)=>id===oldV4VideoIds[index]); const currentSite={...defaultSiteSettings,...storedSiteSettings,visible:{...defaultSiteSettings.visible,...(storedSiteSettings.visible||{})},videos:needsVideoMigration?defaultSiteSettings.videos:(storedVideos||defaultSiteSettings.videos)};
    const siteInputs={siteHeroTitle:'heroTitle',siteHeroLead:'heroLead',siteWeightFact:'weightFact',siteUnderstandTitle:'understandTitle',siteUnderstandLead:'understandLead',siteDailyTitle:'dailyTitle',siteDailyLead:'dailyLead',siteExerciseTitle:'exerciseTitle',siteExerciseLead:'exerciseLead',siteMythTitle:'mythTitle',siteMythLead:'mythLead',sitePrimaryColor:'primary',siteSecondaryColor:'secondary',siteHeroImage:'heroImage',siteAnatomyImage:'anatomyImage'};
    Object.entries(siteInputs).forEach(([id,key])=>{if($(id))$(id).value=currentSite[key];});
    ['siteVideoQuad','siteVideoSlr','siteVideoTowel','siteVideoHamstring'].forEach((id,i)=>{if($(id))$(id).value=`https://www.youtube.com/watch?v=${currentSite.videos[i]}`;});
    [['siteShowUnderstand','understand'],['siteShowDaily','daily'],['siteShowExercises','exercises'],['siteShowMyths','myths'],['siteShowConsult','consult']].forEach(([id,key])=>{if($(id))$(id).checked=currentSite.visible[key]!==false;});
    $('siteSettingsForm')?.addEventListener('submit',async event=>{
      event.preventDefault();const updated={...currentSite};Object.entries(siteInputs).forEach(([id,key])=>updated[key]=$(id).value.trim());
      if(!/^#[0-9a-fA-F]{6}$/.test(updated.primary)||!/^#[0-9a-fA-F]{6}$/.test(updated.secondary)){$('siteSettingsFeedback').textContent='اكتب الألوان بصيغة HEX زي #0284C7.';return;}
      if(!/^https:\/\//i.test(updated.heroImage)||!/^https:\/\//i.test(updated.anatomyImage)){$('siteSettingsFeedback').textContent='روابط الصور لازم تبدأ بـ https://.';return;}
      const videoIds=['siteVideoQuad','siteVideoSlr','siteVideoTowel','siteVideoHamstring'].map(id=>{const val=$(id).value.trim();const match=val.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/);return match?match[1]:'';});
      if(videoIds.some(id=>!id)){$('siteSettingsFeedback').textContent='راجع روابط يوتيوب الأربعة؛ لازم تكون روابط فيديو صحيحة.';return;}
      updated.videos=videoIds;updated.visible={understand:$('siteShowUnderstand').checked,daily:$('siteShowDaily').checked,exercises:$('siteShowExercises').checked,myths:$('siteShowMyths').checked,consult:$('siteShowConsult').checked};
      localStorage.setItem(SITE_KEY,JSON.stringify(updated));await window.KhotwaBackend.flush();$('siteSettingsFeedback').textContent='اتحفظت الإعدادات على الخادم، وهتظهر لكل الزوار.';notify('تم حفظ إعدادات الموقع.');
    });
    $('resetSiteSettings')?.addEventListener('click',async()=>{localStorage.removeItem(SITE_KEY);await window.KhotwaBackend.flush(); notify('اتمسحت تعديلات الشكل والعناوين من الموقع.');location.reload();});

    // Detailed local CMS editor. It loads only explicitly marked copy blocks from the public page.
    async function initSiteCopyEditor() {
      const host = $('siteCopyEditor'), form = $('siteCopyForm');
      if (!host || !form) return;
      try {
        const response = await fetch('index.html', { cache: 'no-store' });
        if (!response.ok) throw new Error('page-load');
        const source = new DOMParser().parseFromString(await response.text(), 'text/html');
        const nodes = [...source.querySelectorAll('[data-cms-key]')];
        if (!nodes.length) throw new Error('no-copy');
        const overrides = safeRead('khotwa_site_copy', {});
        const groups = new Map();
        nodes.forEach(node => {
          const group = node.dataset.cmsGroup || 'محتوى عام';
          if (!groups.has(group)) groups.set(group, []);
          groups.get(group).push(node);
        });
        host.replaceChildren();
        for (const [groupName, entries] of groups) {
          const fieldset = document.createElement('fieldset'); fieldset.className = 'copy-group';
          const legend = document.createElement('legend'); legend.textContent = `${groupName} (${entries.length})`; fieldset.append(legend);
          entries.forEach(node => {
            const key = node.dataset.cmsKey;
            const label = document.createElement('label'); label.className = 'copy-field';
            const caption = document.createElement('span'); caption.textContent = node.dataset.cmsLabel || key;
            const textarea = document.createElement('textarea'); textarea.rows = node.tagName === 'LI' ? 2 : 3; textarea.maxLength = 1400; textarea.dataset.copyKey = key;
            textarea.value = Object.prototype.hasOwnProperty.call(overrides, key) ? String(overrides[key]) : node.textContent.trim();
            label.append(caption, textarea); fieldset.append(label);
          });
          host.append(fieldset);
        }
        form.addEventListener('submit', async event => {
          event.preventDefault();
          const next = { ...safeRead('khotwa_site_copy', {}) };
          host.querySelectorAll('textarea[data-copy-key]').forEach(input => { next[input.dataset.copyKey] = input.value.trim(); });
          localStorage.setItem('khotwa_site_copy', JSON.stringify(next));
          await window.KhotwaBackend.flush();
          $('siteCopyFeedback').textContent = `اتحفظت ${host.querySelectorAll('textarea').length} خانة نصية على الخادم وهتظهر لكل الزوار.`;
          notify('تم حفظ النصوص التفصيلية على الخادم.');
        });
        $('resetSiteCopy')?.addEventListener('click', async () => {
          if (!confirm('ترجع كل النصوص اللي اتعدلت للنصوص الأصلية؟')) return;
          localStorage.removeItem('khotwa_site_copy'); await window.KhotwaBackend.flush();
          host.querySelectorAll('textarea[data-copy-key]').forEach(textarea => {
            const original = nodes.find(node => node.dataset.cmsKey === textarea.dataset.copyKey);
            textarea.value = original?.textContent.trim() || '';
          });
          $('siteCopyFeedback').textContent = 'رجّعنا النصوص للأصل في النموذج. اضغط حفظ لو حابب تحفظها كقيم جديدة.';
        });
      } catch (error) {
        host.textContent = 'تعذر تحميل محرر النصوص. افتح المشروع من localhost أو HTTPS وتأكد إن ملف index.html موجود جنب doctor.html.';
      }
    }
    initSiteCopyEditor();
    profileForm?.addEventListener('submit', async event => {
      event.preventDefault();
      const name = $('doctorName').value.trim(); const specialty = $('doctorSpecialty').value.trim(); const clinic = $('doctorClinic').value.trim(); const phone = $('doctorPhone').value.trim();
      if (name.length < 3 || specialty.length < 3 || (phone && !/^(?:01[0125]\d{8}|\+201[0125]\d{8}|00201[0125]\d{8})$/.test(phone.replace(/[\s()-]/g, '')))) { $('doctorProfileError').textContent = 'راجع الاسم والتخصص ورقم الموبايل المصري لو أدخلته.'; return; }
      const updated = { name, specialty, clinic, phone, photoData: pendingDoctorPhoto || '', photoPath: pendingDoctorPhoto ? (doctorProfile.photoPath || '') : '' }; localStorage.setItem(DOCTOR_PROFILE_KEY, JSON.stringify(updated)); await window.KhotwaBackend.flush();
      $('doctorProfileError').textContent = 'اتحفظ ملف الطبيب على الخادم.';
      $('doctorHeaderName').textContent = name; $('doctorSidebarName').textContent = name; paintDoctorAvatar();
      sessionStorage.setItem('khotwa_user_name', name); notify('تم تحديث بيانات ملف الطبيب.');
    });
    $('seedDemo')?.addEventListener('click', () => { notify('إضافة الطلبات الوهمية متوقفة في نسخة النشر. استخدم حساب مريض تجريبي مستقل للاختبار.'); return;
      const rows = getRequests(); if (rows.some(row => row.source === 'seed')) { notify('الطلبات التجريبية موجودة بالفعل.'); return; }
      const sample = [['منى إبراهيم','52','01012345678','أنثى','من شهر لـ 6 شهور',6,'ألم مع طلوع السلم','new'],['أحمد محمود','61','01123456789','ذكر','أكتر من 6 شهور',8,'تيبّس وألم بعد القعدة','progress'],['سعاد حسن','47','01234567890','أنثى','أقل من شهر',4,'وجع بسيط بعد المشي','done']];
      sample.forEach((item,index) => rows.push({ id:`DEMO-${Date.now()}-${index}`, patientName:item[0], age:item[1], phone:item[2], gender:item[3], duration:item[4], pain:item[5], complaint:item[6], status:item[7], createdAt:new Date(Date.now()-index*86400000).toISOString(), source:'seed', patientEmail:'' }));
      notify('إضافة الطلبات الوهمية متوقفة في نسخة النشر.');
    });
    $('clearDemo').addEventListener('click', () => {
      if (confirm('مسح بيانات الطلبات التجريبية فقط غير متاح في نسخة النشر. هل تريد فتح قائمة الطلبات؟')) { notify('استخدم أدوات إدارة الطلبات الفعلية بدلًا من البيانات الوهمية.'); }
    });
    $('openPublicSite').addEventListener('click', () => location.href = 'index.html');
    render();
  }
})();
