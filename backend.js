/* Khotwa secure cloud adapter. Private patient data is kept in memory, not localStorage. */
(() => {
  'use strict';
  const cfg = window.KHOTWA_SUPABASE_CONFIG || {};
  const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(cfg.url || '') && /^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+)$/.test(cfg.publishableKey || '');
  const PRIVATE_KEYS = new Set(['khotwa_demo_users','khotwa_demo_requests','khotwa_demo_doctor_profile']);
  const REMOTE_KEYS = new Set(['khotwa_site_settings','khotwa_site_copy','khotwa_public_notice','khotwa_notice_enabled']);
  const memory = new Map();
  const original = {
    get: Storage.prototype.getItem,
    set: Storage.prototype.setItem,
    remove: Storage.prototype.removeItem
  };
  let client = null, currentUser = null, currentProfile = null, role = null, initialized = false;
  let baselineUsers = [], baselineRequests = [], syncQueue = Promise.resolve(), lastSyncError = null, readyResolve;
  const ready = new Promise(resolve => { readyResolve = resolve; });
  const json = value => { try { return JSON.parse(value || 'null'); } catch { return null; } };
  const clone = value => JSON.parse(JSON.stringify(value));
  const emit = (message) => window.dispatchEvent(new CustomEvent('khotwa:backend:error', { detail: { message } }));
  const fail = (error, fallback = 'حصلت مشكلة في الاتصال بالخادم. راجع الإنترنت وحاول تاني.') => {
    console.error('[Khotwa backend]', error);
    emit(error?.message || fallback);
  };
  const writeMemory = (key, value) => memory.set(key, value == null ? null : String(value));
  const readMemory = key => memory.has(key) ? memory.get(key) : null;
  const throwIf = result => { if (result?.error) throw result.error; return result?.data; };
  const nowIso = () => new Date().toISOString();
  const safeRole = () => role;
  const isDataImage = value => typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,/i.test(value);
  const imageBlob = async dataUrl => await (await fetch(dataUrl)).blob();
  const emailToProfile = new Map();
  const rowsById = new Map();

  async function signedAvatar(path) {
    if (!path || !client) return '';
    const result = await client.storage.from('patient-private').createSignedUrl(path, 3600);
    return result.error ? '' : result.data.signedUrl;
  }
  async function profileToUser(row, historyMap) {
    const avatar = await signedAvatar(row.avatar_path);
    return {
      id: row.id, name: row.full_name || '', email: row.email || '', age: row.age || '', phone: row.phone || '',
      gender: row.gender || '', active: row.is_active !== false, photoData: avatar, photoPath: row.avatar_path || '',
      specialty: row.specialty || '', clinic: row.clinic_name || '', medicalHistory: historyMap.get(row.id) || null,
      createdAt: row.created_at, updatedAt: row.updated_at
    };
  }
  async function hydrateWorkspace() {
    const profilesResult = await client.from('profiles').select('id,email,full_name,age,phone,gender,role,is_active,avatar_path,specialty,clinic_name,created_at,updated_at').order('created_at', { ascending: false });
    const profiles = throwIf(profilesResult) || [];
    // Doctors receive completion metadata only. Full clinical details are fetched on demand
    // when a doctor opens one patient's record, and that read is audited.
    const historyColumns = role === 'doctor'
      ? 'patient_id,completed,saved_at,consent_accepted_at,consent_notice_version'
      : 'patient_id,medical_data,completed,saved_at,consent_accepted_at,consent_notice_version';
    const historyResult = await client.from('patient_histories').select(historyColumns);
    const histories = throwIf(historyResult) || [];
    const historyMap = new Map(histories.map(item => [item.patient_id, { ...(item.medical_data || {}), completed: !!item.completed, savedAt: item.saved_at, consentAccepted: !!item.consent_accepted_at, consentNoticeVersion: item.consent_notice_version || '' }]));
    const userRows = profiles.filter(item => item.role === 'patient');
    const users = await Promise.all(userRows.map(row => profileToUser(row, historyMap)));
    const requestColumns = role === 'doctor'
      ? 'id,patient_id,patient_email,patient_name,age,gender,phone,duration,pain,status,source,created_at,updated_at'
      : 'id,patient_id,patient_email,patient_name,age,gender,phone,duration,pain,complaint,medical_history_snapshot,status,doctor_note,source,created_at,updated_at';
    const requestsResult = await client.from('consultation_requests').select(requestColumns).order('created_at', { ascending: false });
    const requestRows = throwIf(requestsResult) || [];
    const requests = requestRows.map(row => ({
      id: row.id, patientId: row.patient_id, patientEmail: row.patient_email || '', patientName: row.patient_name || '', age: row.age || '', gender: row.gender || '', phone: row.phone || '', duration: row.duration || '', pain: row.pain,
      complaint: row.complaint || '', medicalHistory: row.medical_history_snapshot || (historyMap.get(row.patient_id) || null), status: row.status || 'new', doctorNote: row.doctor_note || '', source: row.source || 'patient-portal', createdAt: row.created_at, updatedAt: row.updated_at
    }));
    writeMemory('khotwa_demo_users', JSON.stringify(users));
    writeMemory('khotwa_demo_requests', JSON.stringify(requests));
    baselineUsers = clone(users); baselineRequests = clone(requests);
    emailToProfile.clear(); rowsById.clear();
    profiles.forEach(row => { emailToProfile.set((row.email || '').toLowerCase(), row); rowsById.set(row.id, row); });
    const own = profiles.find(row => row.id === currentUser.id);
    if (own?.role === 'doctor') {
      const doctorUser = await profileToUser(own, historyMap);
      writeMemory('khotwa_demo_doctor_profile', JSON.stringify({ id: own.id, name: own.full_name, specialty: own.specialty || '', clinic: own.clinic_name || '', phone: own.phone || '', photoData: doctorUser.photoData, photoPath: own.avatar_path || '' }));
    }
  }
  async function loadProfile(user) {
    const result = await client.from('profiles').select('id,email,full_name,age,phone,gender,role,is_active,avatar_path,specialty,clinic_name').eq('id', user.id).maybeSingle();
    const row = throwIf(result);
    if (!row) throw new Error('ملف الحساب مش موجود. تواصل مع إدارة الموقع.');
    if (row.is_active === false) { await client.auth.signOut(); throw new Error('الحساب متوقف مؤقتًا. تواصل مع إدارة الموقع.'); }
    currentUser = user; currentProfile = row; role = row.role;
    sessionStorage.setItem('khotwa_auth_role', role);
    sessionStorage.setItem('khotwa_user_email', user.email || row.email || '');
    sessionStorage.setItem('khotwa_user_name', row.full_name || '');
    await hydrateWorkspace();
    return row;
  }
  async function init() {
    if (!configured || !window.supabase?.createClient) { readyResolve(false); return false; }
    try {
      client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
        global: { headers: { 'x-application-name': 'khotwa-group37' } }
      });
      const sessionResult = await client.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      const user = sessionResult.data.session?.user;
      if (user) await loadProfile(user);
      await loadPublicSettings();
      client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT' || !session) {
          currentUser = null; currentProfile = null; role = null;
          memory.clear(); baselineUsers = []; baselineRequests = []; emailToProfile.clear(); rowsById.clear();
          ['khotwa_auth_role','khotwa_user_email','khotwa_user_name'].forEach(key => sessionStorage.removeItem(key));
        }
      });
      initialized = true;
      readyResolve(true); return true;
    } catch (error) {
      initialized = false; client = null; currentUser = null; currentProfile = null; role = null;
      memory.clear(); baselineUsers = []; baselineRequests = []; emailToProfile.clear(); rowsById.clear();
      ['khotwa_auth_role','khotwa_user_email','khotwa_user_name'].forEach(key => sessionStorage.removeItem(key));
      fail(error); readyResolve(false); return false;
    }
  }

  function queueMutation(key, value, removed = false) {
    if (!client || !currentUser || !role) return;
    syncQueue = syncQueue.catch(() => {}).then(async () => {
      if (PRIVATE_KEYS.has(key)) await syncPrivateKey(key, value, removed);
      else if (REMOTE_KEYS.has(key)) await savePublicSetting(key, value, removed);
      lastSyncError = null;
    }).catch(error => { lastSyncError = error; fail(error); });
  }
  async function uploadAvatar(userId, dataUrl) {
    if (!isDataImage(dataUrl)) return null;
    const blob = await imageBlob(dataUrl);
    if (blob.size > 3 * 1024 * 1024) throw new Error('الصورة بعد ضغطها أكبر من 3 ميجابايت. اختار صورة أصغر.');
    const mime = ['image/jpeg','image/png','image/webp'].includes(blob.type) ? blob.type : 'image/jpeg';
    const extension = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const path = `${userId}/avatars/${crypto.randomUUID()}.${extension}`;
    throwIf(await client.storage.from('patient-private').upload(path, blob, { contentType: mime, upsert: false, cacheControl: '3600' }));
    return path;
  }
  async function syncProfiles(value) {
    const users = json(value) || [];
    const oldMap = new Map(baselineUsers.map(item => [item.email.toLowerCase(), item]));
    for (const user of users) {
      if (!user.id) continue;
      const before = oldMap.get((user.email || '').toLowerCase()) || {};
      let avatarPath = Object.prototype.hasOwnProperty.call(user, 'photoPath') ? (user.photoPath || null) : (before.photoPath || null);
      if (isDataImage(user.photoData)) avatarPath = await uploadAvatar(user.id, user.photoData);
      if (role === 'doctor') {
        const changed = ['name','age','phone','gender','active'].some(k => String(user[k] ?? '') !== String(before[k] ?? '')) || avatarPath !== (before.photoPath || null);
        if (changed) throwIf(await client.rpc('doctor_update_patient', {
          p_patient_id: user.id, p_name: user.name, p_age: Number(user.age) || null, p_phone: user.phone || null,
          p_gender: user.gender || null, p_is_active: user.active !== false, p_avatar_path: avatarPath
        }));
      } else if (user.id === currentUser.id) {
        throwIf(await client.rpc('patient_update_own_profile', {
          p_name: user.name, p_age: Number(user.age) || null, p_phone: user.phone || null,
          p_gender: user.gender || null, p_avatar_path: avatarPath
        }));
      }
      if (before.photoPath && before.photoPath !== avatarPath) {
        const removed = await client.storage.from('patient-private').remove([before.photoPath]);
        if (removed.error) console.warn('Old avatar cleanup failed:', removed.error.message);
      }
      user.photoPath = avatarPath || '';
      user.photoData = avatarPath ? await signedAvatar(avatarPath) : '';
      if (user.medicalHistory?.completed) {
        const medical = { ...user.medicalHistory };
        const consentAccepted = medical.consentAccepted === true;
        const noticeVersion = medical.consentNoticeVersion || '';
        delete medical.completed; delete medical.savedAt; delete medical.consentAccepted; delete medical.consentNoticeVersion;
        const beforeMedical = before.medicalHistory ? { ...before.medicalHistory } : null;
        if (beforeMedical) { delete beforeMedical.completed; delete beforeMedical.savedAt; delete beforeMedical.consentAccepted; delete beforeMedical.consentNoticeVersion; }
        if (JSON.stringify(medical) !== JSON.stringify(beforeMedical) || before.medicalHistory?.consentAccepted !== consentAccepted || before.medicalHistory?.consentNoticeVersion !== noticeVersion) {
          throwIf(await client.rpc('save_patient_history', {
            p_medical_data: medical, p_consent_accepted: consentAccepted, p_notice_version: noticeVersion
          }));
        }
      }
    }
    if (role === 'doctor') {
      const newEmails = new Set(users.map(u => (u.email || '').toLowerCase()));
      for (const old of baselineUsers) if (!newEmails.has((old.email || '').toLowerCase())) await deletePatient(old.id);
    }
    writeMemory('khotwa_demo_users', JSON.stringify(users));
    baselineUsers = clone(users);
  }
  async function deletePatient(id) {
    if (!id || role !== 'doctor') throw new Error('غير مسموح بحذف الحساب ده.');
    const result = await client.functions.invoke('admin-user', { body: { action: 'delete_patient', patientId: id } });
    throwIf(result);
  }
  async function syncRequests(value) {
    const rows = json(value) || [];
    const oldMap = new Map(baselineRequests.map(item => [item.id, item]));
    for (const row of rows) {
      if (String(row.id || '').startsWith('DEMO-') || row.source === 'seed') continue;
      const before = oldMap.get(row.id);
      if (!before) {
        if (role !== 'patient' || row.patientEmail?.toLowerCase() !== (currentUser.email || '').toLowerCase()) continue;
        throwIf(await client.rpc('create_consultation_request', {
          p_id: row.id,
          p_phone: row.phone || '',
          p_duration: row.duration || '',
          p_pain: Number(row.pain),
          p_complaint: row.complaint || '',
          p_consent_accepted: row.consentAccepted === true,
          p_notice_version: row.consentNoticeVersion || ''
        }));
      } else if (role === 'doctor' && (before.status !== row.status || (before.doctorNote || '') !== (row.doctorNote || ''))) {
        throwIf(await client.from('consultation_requests').update({ status: row.status, doctor_note: row.doctorNote || null }).eq('id', row.id));
      }
    }
    baselineRequests = clone(rows.filter(r => r.source !== 'seed'));
  }
  async function syncPrivateKey(key, value, removed) {
    if (removed) return;
    if (key === 'khotwa_demo_users') return syncProfiles(value);
    if (key === 'khotwa_demo_requests') return syncRequests(value);
    if (key === 'khotwa_demo_doctor_profile') {
      const p = json(value) || {};
      if (role !== 'doctor') throw new Error('تعديل ملف الطبيب متاح للطبيب المسجل فقط.');
      let avatarPath = Object.prototype.hasOwnProperty.call(p, 'photoPath') ? (p.photoPath || null) : (currentProfile.avatar_path || null);
      if (isDataImage(p.photoData)) avatarPath = await uploadAvatar(currentUser.id, p.photoData);
      throwIf(await client.rpc('doctor_update_own_profile', { p_name:p.name, p_specialty:p.specialty || '', p_clinic_name:p.clinic || '', p_phone:p.phone || null, p_avatar_path:avatarPath }));
      if (currentProfile.avatar_path && currentProfile.avatar_path !== avatarPath) await client.storage.from('patient-private').remove([currentProfile.avatar_path]);
      p.photoPath = avatarPath || ''; p.photoData = avatarPath ? await signedAvatar(avatarPath) : '';
      writeMemory('khotwa_demo_doctor_profile', JSON.stringify(p));
      currentProfile = { ...currentProfile, full_name:p.name, specialty:p.specialty, clinic_name:p.clinic, phone:p.phone, avatar_path:avatarPath };
    }
  }
  async function savePublicSetting(localKey, value, removed) {
    if (role !== 'doctor') throw new Error('تعديل محتوى الموقع متاح لحساب الطبيب فقط.');
    const dbKey = ({ khotwa_site_settings:'site_settings', khotwa_site_copy:'site_copy', khotwa_public_notice:'public_notice', khotwa_notice_enabled:'notice_enabled' })[localKey];
    if (!dbKey) return;
    if (removed) throwIf(await client.from('site_settings').delete().eq('key', dbKey));
    else throwIf(await client.from('site_settings').upsert({ key: dbKey, value: json(value) ?? value, updated_by: currentUser.id }, { onConflict: 'key' }));
  }
  async function flush() { await syncQueue; if (lastSyncError) { const error = lastSyncError; lastSyncError = null; throw error; } }

  async function signUpPatient({ name, email, age, password, consentAccepted }) {
    await ready;
    if (!client) throw new Error('الموقع لسه مش متوصل بقاعدة البيانات. راجع إعدادات Supabase.');
    if (!consentAccepted) throw new Error('لازم توافق على إشعار الخصوصية قبل إنشاء الحساب.');
    if (String(password || '').length < 10) throw new Error('كلمة المرور لازم تكون 10 أحرف على الأقل.');
    const result = await client.auth.signUp({ email, password, options: { data: { full_name: name, age: Number(age), role: 'patient', privacy_consent: true, privacy_notice_version: 'v1-2026-11-24' } } });
    if (result.error) throw result.error;
    if (result.data.session && result.data.user) await loadProfile(result.data.user);
    return { user: result.data.user, session: result.data.session };
  }
  async function signIn(email, password, expectedRole) {
    await ready;
    if (!client) throw new Error('الموقع لسه مش متوصل بقاعدة البيانات. راجع إعدادات Supabase.');
    const result = await client.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    try {
      const profile = await loadProfile(result.data.user);
      if (profile.role !== expectedRole) throw new Error(expectedRole === 'doctor' ? 'الحساب ده مش حساب طبيب معتمد.' : 'الحساب ده مش حساب مريض.');
      if (expectedRole === 'doctor' && !profile.is_active) throw new Error('حساب الطبيب غير مفعل.');
      return { user: result.data.user, profile };
    } catch (error) { await client.auth.signOut(); throw error; }
  }
  async function signOut() {
    try { if (client) throwIf(await client.auth.signOut()); }
    finally {
      currentUser = null; currentProfile = null; role = null;
      memory.clear(); sessionStorage.clear();
    }
  }
  async function submitPublicRequest(data) {
    await ready;
    if (!currentUser || role !== 'patient') throw new Error('لازم تسجل دخول بحساب مريض الأول.');
    if (data?.consentAccepted !== true) throw new Error('لازم توافق على استخدام بيانات الطلب لغرض الاستشارة قبل الإرسال.');
    const own = (json(readMemory('khotwa_demo_users')) || []).find(item => item.id === currentUser.id);
    if (!own?.medicalHistory?.completed || own.medicalHistory.consentAccepted !== true || own.medicalHistory.consentNoticeVersion !== 'v1-2026-11-24') throw new Error('كمّل شيت التاريخ المرضي ووافق على حفظه لغرض الاستشارة الأول.');
    const phone = String(data.phone || '').replace(/[\s()-]/g, '');
    if (!/^(?:01[0125]\d{8}|\+201[0125]\d{8}|00201[0125]\d{8})$/.test(phone)) throw new Error('راجع رقم الموبايل المصري.');
    const rows = json(readMemory('khotwa_demo_requests')) || [];
    const id = data.id || `REQ-${crypto.randomUUID()}`;
    rows.unshift({ id, patientId:currentUser.id, patientEmail:currentUser.email, patientName:String(data.patientName || own.name), age:Number(data.age || own.age), gender:String(data.gender || own.gender || ''), phone, duration:String(data.duration || ''), pain:Number(data.pain ?? 5), complaint:String(data.complaint || ''), medicalHistory:own.medicalHistory, status:'new', source:'public-form', consentAccepted:true, consentAcceptedAt:nowIso(), consentNoticeVersion:'v1-2026-11-24', createdAt:nowIso() });
    memory.set('khotwa_demo_requests', JSON.stringify(rows));
    queueMutation('khotwa_demo_requests', JSON.stringify(rows));
    await flush();
    return { id };
  }
  async function requestPasswordReset(email) {
    await ready;
    if (!client) throw new Error('الموقع مش متوصل بقاعدة البيانات.');
    const redirectTo = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}reset-password.html`;
    throwIf(await client.auth.resetPasswordForEmail(email, { redirectTo }));
  }
  async function updatePassword(password) { await ready; if (!client) throw new Error('الموقع مش متوصل.'); if (String(password || '').length < 10) throw new Error('كلمة المرور لازم تكون 10 أحرف على الأقل.'); throwIf(await client.auth.updateUser({ password })); }
  async function loadPublicSettings() {
    if (!client) return;
    const result = await client.from('site_settings').select('key,value');
    if (result.error) throw result.error;
    const map = { site_settings:'khotwa_site_settings', site_copy:'khotwa_site_copy', public_notice:'khotwa_public_notice', notice_enabled:'khotwa_notice_enabled' };
    for (const row of result.data || []) {
      const key = map[row.key]; if (key) original.set.call(localStorage, key, typeof row.value === 'string' ? row.value : JSON.stringify(row.value));
    }
  }
  async function saveAudio(key, blob) {
    if (!client || !currentUser) throw new Error('سجّل دخولك قبل رفع التسجيل الصوتي.');
    let ownerId = currentUser.id, kind = 'history', requestId = null, path = '';
    if (key.startsWith('patient-history:')) { if (role !== 'patient') throw new Error('تسجيل التاريخ المرضي للمريض فقط.'); path = `${ownerId}/history/${crypto.randomUUID()}.webm`; }
    else if (key.startsWith('doctor-note:')) {
      if (role !== 'doctor') throw new Error('ملاحظات الطبيب متاحة للطبيب فقط.');
      kind = 'doctor_note'; requestId = key.slice('doctor-note:'.length);
      const req = json(readMemory('khotwa_demo_requests'))?.find(item => item.id === requestId);
      if (!req?.patientId) throw new Error('مش قادر أحدد المريض المرتبط بالطلب.');
      ownerId = req.patientId; path = `doctor-notes/${ownerId}/${requestId}-${crypto.randomUUID()}.webm`;
    } else throw new Error('نوع التسجيل غير معروف.');
    if (!(blob instanceof Blob) || !blob.size || blob.size > 10 * 1024 * 1024) throw new Error('حجم التسجيل لازم يكون أقل من 10 ميجابايت.');
    const rawMime = (blob.type || 'audio/webm').split(';')[0].toLowerCase();
    const mime = ['audio/webm','audio/mp4','audio/ogg'].includes(rawMime) ? rawMime : '';
    if (!mime) throw new Error('صيغة التسجيل الصوتي غير مدعومة. جرّب Chrome أو Edge.');
    path = path.replace(/\.(webm|m4a|ogg)$/i, mime === 'audio/mp4' ? '.m4a' : mime === 'audio/ogg' ? '.ogg' : '.webm');
    let previousQuery = client.from('audio_notes').select('id,storage_path').eq('patient_id', ownerId).eq('kind', kind);
    previousQuery = requestId ? previousQuery.eq('request_id', requestId) : previousQuery.is('request_id', null);
    const previous = await previousQuery;
    if (previous.error) throw previous.error;
    throwIf(await client.storage.from('patient-private').upload(path, blob, { contentType: mime, upsert: false, cacheControl: '3600' }));
    const meta = await client.rpc('create_audio_note', {
      p_patient_id: ownerId, p_request_id: requestId, p_kind: kind, p_storage_path: path,
      p_consent_accepted: true, p_notice_version: 'v1-2026-11-24'
    });
    if (meta.error) { await client.storage.from('patient-private').remove([path]); throw meta.error; }
    for (const old of previous.data || []) {
      const removed = await client.storage.from('patient-private').remove([old.storage_path]);
      if (!removed.error) throwIf(await client.from('audio_notes').delete().eq('id', old.id));
      else console.warn('Old recording cleanup failed:', removed.error.message);
    }
    return true;
  }
  async function getAudio(key) {
    if (!client || !currentUser) return null;
    let query = client.from('audio_notes').select('storage_path,created_at').order('created_at', { ascending: false }).limit(1);
    if (key.startsWith('patient-history:')) { const email = key.slice('patient-history:'.length).toLowerCase(); const owner = role === 'doctor' ? emailToProfile.get(email)?.id : currentUser.id; if (!owner) return null; if (role === 'doctor') await logPatientAccess(owner, 'audio_note'); query = query.eq('patient_id', owner).eq('kind', 'history'); }
    else if (key.startsWith('doctor-note:')) {
      const requestId = key.slice('doctor-note:'.length);
      if (role === 'doctor') {
        const row = (json(readMemory('khotwa_demo_requests')) || []).find(item => item.id === requestId);
        if (row?.patientId) await logPatientAccess(row.patientId, 'audio_note');
      }
      query = query.eq('request_id', requestId).eq('kind', 'doctor_note');
    } else return null;
    const result = await query.maybeSingle(); if (result.error || !result.data) return null;
    const signed = await client.storage.from('patient-private').createSignedUrl(result.data.storage_path, 300);
    if (signed.error) throw signed.error;
    const response = await fetch(signed.data.signedUrl); if (!response.ok) throw new Error('تعذر تحميل التسجيل الصوتي.');
    return await response.blob();
  }
  async function deleteAudio(key) {
    if (!client || !currentUser) return;
    const blob = await getAudioMetadata(key); if (!blob) return;
    throwIf(await client.storage.from('patient-private').remove([blob.storage_path]));
    throwIf(await client.from('audio_notes').delete().eq('storage_path', blob.storage_path));
  }
  async function getAudioMetadata(key) {
    if (!client || !currentUser) return null;
    let query = client.from('audio_notes').select('storage_path').order('created_at', { ascending:false }).limit(1);
    if (key.startsWith('patient-history:')) { const email = key.slice('patient-history:'.length).toLowerCase(); const owner = role === 'doctor' ? emailToProfile.get(email)?.id : currentUser.id; if (!owner) return null; query = query.eq('patient_id', owner).eq('kind','history'); }
    else if (key.startsWith('doctor-note:')) query = query.eq('request_id',key.slice('doctor-note:'.length)).eq('kind','doctor_note');
    else return null;
    const result = await query.maybeSingle(); return result.error ? null : result.data;
  }
  async function logPatientAccess(patientId, context) {
    if (role !== 'doctor' || !patientId) return false;
    const result = await client.rpc('doctor_log_patient_access', { p_patient_id: patientId, p_context: context });
    throwIf(result); return true;
  }
  async function getConsultationDetails(requestId) {
    if (role !== 'doctor' || !requestId) throw new Error('تفاصيل الطلب متاحة للطبيب المعتمد فقط.');
    const row = (json(readMemory('khotwa_demo_requests')) || []).find(item => item.id === requestId);
    if (!row?.patientId) throw new Error('الطلب أو المريض المرتبط بيه مش موجود.');
    await logPatientAccess(row.patientId, 'consultation_request');
    const result = await client.from('consultation_requests')
      .select('complaint,doctor_note,created_at,updated_at')
      .eq('id', requestId).maybeSingle();
    const details = throwIf(result);
    if (!details) throw new Error('الطلب مش موجود أو مش متاح لحسابك.');
    return details;
  }
  async function getPatientHistory(patientId, context = 'medical_history') {
    if (!client || !currentUser || !patientId) throw new Error('تعذر تحديد ملف المريض.');
    if (role === 'doctor') await logPatientAccess(patientId, context);
    else if (role !== 'patient' || patientId !== currentUser.id) throw new Error('غير مسموح بقراءة الملف الطبي ده.');
    const result = await client.from('patient_histories')
      .select('medical_data,completed,saved_at,consent_accepted_at,consent_notice_version')
      .eq('patient_id', patientId).maybeSingle();
    const row = throwIf(result);
    if (!row) return null;
    return { ...(row.medical_data || {}), completed: !!row.completed, savedAt: row.saved_at,
      consentAccepted: !!row.consent_accepted_at, consentNoticeVersion: row.consent_notice_version || '' };
  }
  async function doctorUpdatePatient(email, fields) {
    const user = (json(readMemory('khotwa_demo_users')) || []).find(item => item.email === email);
    if (!user) throw new Error('حساب المريض مش موجود.');
    return throwIf(await client.rpc('doctor_update_patient', { p_patient_id:user.id, p_name:fields.name, p_age:fields.age, p_phone:fields.phone || null, p_gender:fields.gender || null, p_is_active:fields.active, p_avatar_path:user.photoPath || null }));
  }
  async function deletePatientById(id) { return deletePatient(id); }
  async function resetPatientPassword(email) { return requestPasswordReset(email); }

  // Keep legacy page code working while keeping sensitive rows in memory only.
  Storage.prototype.getItem = function(key) {
    if (this === localStorage && PRIVATE_KEYS.has(String(key))) return readMemory(String(key));
    return original.get.call(this, key);
  };
  Storage.prototype.setItem = function(key, value) {
    if (this === localStorage && PRIVATE_KEYS.has(String(key))) { writeMemory(String(key), value); queueMutation(String(key), String(value)); return; }
    if (this === localStorage && REMOTE_KEYS.has(String(key))) { original.set.call(this, key, value); queueMutation(String(key), String(value)); return; }
    return original.set.call(this, key, value);
  };
  Storage.prototype.removeItem = function(key) {
    if (this === localStorage && PRIVATE_KEYS.has(String(key))) { writeMemory(String(key), null); queueMutation(String(key), '[]', true); return; }
    if (this === localStorage && REMOTE_KEYS.has(String(key))) { original.remove.call(this, key); queueMutation(String(key), null, true); return; }
    return original.remove.call(this, key);
  };

  window.KhotwaBackend = {
    ready, get configured() { return configured && initialized; }, get client() { return client; }, get user() { return currentUser; }, get profile() { return currentProfile; }, get role() { return safeRole(); },
    signUpPatient, signIn, signOut, requestPasswordReset, updatePassword, loadPublicSettings, submitPublicRequest, flush,
    saveAudio, getAudio, deleteAudio, doctorUpdatePatient, deletePatientById, resetPatientPassword, logPatientAccess, getPatientHistory, getConsultationDetails
  };
  init();
})();
