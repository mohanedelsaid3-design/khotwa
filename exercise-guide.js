(() => {
  'use strict';
  const checklistKey = 'khotwa_action_plan_v5';
  const selected = (() => { try { return JSON.parse(localStorage.getItem(checklistKey) || '{}'); } catch { return {}; } })();
  const steps = [...document.querySelectorAll('[data-plan-step]')];
  const value = document.getElementById('planProgressValue');
  const fill = document.getElementById('planProgressFill');
  const bar = document.getElementById('planProgressBar');
  function updateChecklist() {
    steps.forEach(input => { input.checked = Boolean(selected[input.dataset.planStep]); });
    const done = steps.filter(input => input.checked).length;
    const percent = steps.length ? Math.round(done / steps.length * 100) : 0;
    if (value) value.textContent = `${percent}%`;
    if (fill) fill.style.width = `${percent}%`;
    if (bar) bar.setAttribute('aria-valuenow', String(percent));
    try { localStorage.setItem(checklistKey, JSON.stringify(selected)); } catch { /* storage may be disabled */ }
  }
  steps.forEach(input => input.addEventListener('change', () => { selected[input.dataset.planStep] = input.checked; updateChecklist(); }));
  updateChecklist();

  let currentUtterance = null;
  let activeControls = null;
  function stopSpeaking() { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); if (activeControls) { activeControls.play.disabled = false; activeControls.stop.disabled = true; activeControls.note.textContent = 'تم إيقاف الشرح الصوتي.'; } activeControls = null; currentUtterance = null; }
  function buildExerciseText(card) {
    const title = card.querySelector('h3')?.innerText || 'تمرين الركبة';
    const description = card.querySelector('.target-line')?.innerText || '';
    const benefit = card.querySelector('.exercise-card-body > p:not(.target-line)')?.innerText || '';
    const steps = [...card.querySelectorAll('.exercise-details li')].map((node, index) => `الخطوة ${index + 1}: ${node.innerText}`).join('. ');
    const dose = card.querySelector('.dose')?.innerText || '';
    const breath = card.querySelector('.breath')?.innerText || '';
    return `شرح مبسط للتمرين. ${title}. ${description}. ${benefit}. ${steps}. ${dose}. ${breath}. اعمل الحركة بهدوء، وما تكملش لو فيه ألم حاد أو تورم بيزيد. الجرعة عامة ومش بديل عن تعليمات أخصائي العلاج الطبيعي.`;
  }
  function addArabicGuide(card) {
    if (card.querySelector('.exercise-audio-guide')) return;
    const shell = card.querySelector('.exercise-video-shell');
    if (!shell) return;
    const controls = document.createElement('div'); controls.className = 'exercise-audio-guide';
    const play = document.createElement('button'); play.type = 'button'; play.className = 'voice-guide-button'; play.textContent = '🔊 اسمع شرح التمرين بالعربي';
    const stop = document.createElement('button'); stop.type = 'button'; stop.className = 'voice-guide-stop'; stop.textContent = 'إيقاف الصوت'; stop.disabled = true;
    const note = document.createElement('small'); note.textContent = 'شرح صوتي مصري منفصل من المتصفح، مش دبلجة متزامنة للفيديو.';
    play.addEventListener('click', () => {
      if (!('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) { note.textContent = 'الصوت العربي مش مدعوم في المتصفح؛ اقرأ الخطوات المكتوبة تحت.'; return; }
      stopSpeaking();
      currentUtterance = new SpeechSynthesisUtterance(buildExerciseText(card)); activeControls = { play, stop, note }; currentUtterance.lang = 'ar-EG'; currentUtterance.rate = 0.88; currentUtterance.pitch = 1;
      const voices = window.speechSynthesis.getVoices(); const arabic = voices.find(voice => /^ar(-|_)/i.test(voice.lang)) || voices.find(voice => /arabic|عربي/i.test(voice.name)); if (arabic) currentUtterance.voice = arabic;
      currentUtterance.onend = () => { stop.disabled = true; play.disabled = false; activeControls = null; note.textContent = 'انتهى الشرح الصوتي. تقدر تسمعه تاني أو تراجع الخطوات.'; };
      currentUtterance.onerror = () => { stop.disabled = true; play.disabled = false; activeControls = null; note.textContent = 'الصوت مش متاح حاليًا. الخطوات المكتوبة موجودة تحت.'; };
      play.disabled = true; stop.disabled = false; note.textContent = 'بيتم تشغيل الشرح الصوتي بالعربي…'; window.speechSynthesis.speak(currentUtterance);
    });
    stop.addEventListener('click', () => { stopSpeaking(); stop.disabled = true; play.disabled = false; note.textContent = 'تم إيقاف الشرح الصوتي.'; });
    controls.append(play, stop, note); shell.insertAdjacentElement('afterend', controls);
  }
  document.querySelectorAll('.exercise-card').forEach(addArabicGuide);
  window.addEventListener('pagehide', stopSpeaking);
})();
