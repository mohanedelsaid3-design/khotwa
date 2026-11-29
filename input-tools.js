(() => {
  'use strict';
  const patientEmail = () => (sessionStorage.getItem('khotwa_user_email') || '').toLowerCase();
  async function putRecording(key, blob) {
    if (!window.KhotwaBackend?.configured || !window.KhotwaBackend?.user) throw new Error('سجّل دخولك واتأكد إن الموقع متوصل بالخادم قبل حفظ التسجيلات.');
    await window.KhotwaBackend.saveAudio(key, blob);
  }
  async function getRecording(key) {
    if (!key || !window.KhotwaBackend?.configured || !window.KhotwaBackend?.user) return null;
    const remote = await window.KhotwaBackend.getAudio(key);
    return remote ? { key, blob: remote, updatedAt: new Date().toISOString() } : null;
  }
  async function deleteRecording(key) {
    if (!window.KhotwaBackend?.configured || !window.KhotwaBackend?.user) throw new Error('سجّل دخولك قبل حذف التسجيل من الخادم.');
    await window.KhotwaBackend.deleteAudio(key);
  }
  function currentKey(host) {
    const area = host.parentElement?.querySelector('textarea');
    if (area?.dataset.audioKey) return area.dataset.audioKey;
    const base = host.dataset.voiceKey || 'voice-note';
    return base === 'patient-history' ? `${base}:${patientEmail()}` : base;
  }
  function setStatus(node, message, kind = '') {
    node.textContent = message; node.className = `voice-tool-status ${kind}`.trim();
  }
  function createAudio(host, blob, label) {
    host.replaceChildren();
    const wrap = document.createElement('div'); wrap.className = 'voice-player-card';
    const title = document.createElement('strong'); title.textContent = label || 'تسجيل صوتي';
    const audio = document.createElement('audio'); audio.controls = true; audio.preload = 'metadata';
    const url = URL.createObjectURL(blob); audio.src = url; audio.addEventListener('emptied', () => URL.revokeObjectURL(url), { once: true });
    const key = host.dataset.audioKey || host.dataset.playerKey || '';
    const userRole = window.KhotwaBackend?.role;
    const mayDelete = (key.startsWith('patient-history:') && userRole === 'patient')
      || (key.startsWith('doctor-note:') && userRole === 'doctor');
    wrap.append(title, audio);
    if (mayDelete) {
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'voice-delete-button'; remove.textContent = 'حذف التسجيل';
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try { if (key) await deleteRecording(key); host.replaceChildren(); }
        catch (error) { remove.disabled = false; const message = document.createElement('p'); message.className = 'voice-tool-status is-error'; message.textContent = error?.message || 'تعذر حذف التسجيل من الخادم.'; wrap.append(message); }
      });
      wrap.append(remove);
    }
    host.append(wrap);
  }
  async function renderPlayer(host, key, label) {
    if (!host) return;
    host.dataset.audioKey = key;
    host.replaceChildren();
    try { const row = await getRecording(key); if (row?.blob) createAudio(host, row.blob, label); }
    catch { host.textContent = 'تعذّر تحميل التسجيل من مساحة الملفات الخاصة. اتأكد من صلاحيات الحساب والاتصال.'; }
  }
  function refreshPlayers(root = document) {
    root.querySelectorAll('[data-audio-player]').forEach(host => {
      const key = host.dataset.audioPlayer || '';
      if (host.dataset.audioHydrated === key) return;
      host.dataset.audioHydrated = key;
      renderPlayer(host, key, 'ملاحظة صوتية من الطبيب');
    });
  }

  function installDictation(textarea, host) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'voice-tool-button dictation-button';
    button.innerHTML = '<span aria-hidden="true">🎙</span> اكتب بالصوت';
    const status = document.createElement('span'); status.className = 'voice-tool-status'; status.setAttribute('aria-live', 'polite');
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { button.disabled = true; button.title = 'تحويل الكلام لنص مش مدعوم في المتصفح ده'; setStatus(status, 'الكتابة بالصوت مش مدعومة هنا. استخدم لوحة المفاتيح.'); }
    else {
      let recognition = null, listening = false;
      button.addEventListener('click', () => {
        if (listening && recognition) { recognition.stop(); return; }
        recognition = new Recognition(); recognition.lang = 'ar-EG'; recognition.continuous = true; recognition.interimResults = false;
        recognition.onstart = () => { listening = true; button.textContent = '⏹ إيقاف الإملاء'; setStatus(status, 'اسمعك… اتكلم بوضوح.'); };
        recognition.onresult = event => {
          let text = '';
          for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) text += event.results[i][0].transcript;
          if (text.trim()) { const start = textarea.selectionStart ?? textarea.value.length; const end = textarea.selectionEnd ?? textarea.value.length; const prefix = textarea.value && !/\s$/.test(textarea.value) ? ' ' : ''; textarea.setRangeText(prefix + text.trim(), start, end, 'end'); textarea.dispatchEvent(new Event('input', { bubbles: true })); }
        };
        recognition.onerror = event => setStatus(status, event.error === 'not-allowed' ? 'لازم تسمح باستخدام الميكروفون من إعدادات المتصفح.' : 'حصلت مشكلة في الإملاء. جرّب تاني أو اكتب يدويًا.', 'is-error');
        recognition.onend = () => { listening = false; button.innerHTML = '<span aria-hidden="true">🎙</span> اكتب بالصوت'; if (!status.classList.contains('is-error')) setStatus(status, 'انتهى الإملاء. راجع النص قبل الحفظ.'); };
        try { recognition.start(); } catch { listening = false; setStatus(status, 'المتصفح مش قادر يبدأ الإملاء دلوقتي.', 'is-error'); }
      });
    }
    host.append(button, status);
  }
  function installRecorder(host, textarea) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'voice-tool-button record-button'; button.innerHTML = '<span aria-hidden="true">⏺</span> سجّل ملاحظة صوتية';
    const status = document.createElement('span'); status.className = 'voice-tool-status'; status.setAttribute('aria-live', 'polite');
    const player = document.createElement('div'); player.className = 'voice-player-host';
    let recorder = null, stream = null, chunks = [], timer = null, startedAt = 0;
    const key = () => currentKey(host);
    button.addEventListener('click', async () => {
      if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
      if (!window.KhotwaBackend?.configured || !window.KhotwaBackend?.user) { setStatus(status, 'لازم تسجل دخولك وتتأكد إن ربط قاعدة البيانات شغال قبل تسجيل ملاحظة صحية.', 'is-error'); return; }
      const consent = host.dataset.consentCheckbox ? document.getElementById(host.dataset.consentCheckbox) : null;
      if (!consent || !consent.checked) { setStatus(status, 'لازم تسجل الموافقة على التسجيل الصوتي قبل تشغيل الميكروفون.', 'is-error'); consent?.focus(); return; }
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { setStatus(status, 'تسجيل الصوت مش مدعوم في المتصفح ده. جرّب Chrome أو Edge على HTTPS.', 'is-error'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = ['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(type => MediaRecorder.isTypeSupported?.(type));
        recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); chunks = []; startedAt = Date.now();
        recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
        recorder.onerror = () => setStatus(status, 'حصل خطأ أثناء التسجيل.', 'is-error');
        recorder.onstop = async () => {
          clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); stream = null;
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          if (!blob.size) { setStatus(status, 'التسجيل فاضي. جرّب مرة تانية.', 'is-error'); button.disabled = false; return; }
          try { await putRecording(key(), blob); await renderPlayer(player, key(), 'الملاحظة الصوتية المسجلة'); setStatus(status, 'اتحفظ التسجيل في ملفك الخاص على الخادم.'); }
          catch { setStatus(status, 'تعذر رفع التسجيل للخادم. راجع الاتصال وحاول تاني.', 'is-error'); }
          button.disabled = false; button.innerHTML = '<span aria-hidden="true">⏺</span> سجّل ملاحظة صوتية';
        };
        recorder.start(500); button.textContent = '⏹ إيقاف وحفظ'; button.classList.add('is-recording'); setStatus(status, 'جاري التسجيل… الحد الأقصى 90 ثانية.');
        timer = setTimeout(() => { if (recorder?.state === 'recording') recorder.stop(); }, 90000);
      } catch (error) {
        stream?.getTracks().forEach(track => track.stop()); stream = null;
        setStatus(status, error?.name === 'NotAllowedError' ? 'إذن الميكروفون مرفوض. فعّله من إعدادات الموقع.' : 'مش قادر أوصل للميكروفون. اتأكد إنه متاح وجرب تاني.', 'is-error');
      }
    });
    host.append(button, status, player);
    // Restore a previously saved recording when the form opens.
    renderPlayer(player, key(), 'الملاحظة الصوتية المحفوظة');
  }

  function init() {
    document.querySelectorAll('textarea').forEach(textarea => {
      if (textarea.dataset.voiceInitialized) return;
      textarea.dataset.voiceInitialized = 'true';
      const host = document.createElement('div'); host.className = 'voice-tools-row';
      installDictation(textarea, host);
      const parentHost = textarea.parentElement?.querySelector('.voice-tools-host');
      if (parentHost) installRecorder(parentHost, textarea);
      textarea.insertAdjacentElement('afterend', host);
    });
    refreshPlayers();
  }
  window.KhotwaMedia = { renderPlayer, refreshPlayers, getRecording };
  document.addEventListener('khotwa:audio:refresh', () => refreshPlayers());
  const observer = new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches?.('[data-audio-player]') || node.querySelector?.('[data-audio-player]'))))) refreshPlayers();
  });
  window.addEventListener('DOMContentLoaded', async () => { await (window.KhotwaBackend?.ready || Promise.resolve(false)); init(); observer.observe(document.body, { childList: true, subtree: true }); });
})();
