(() => {
  'use strict';

  const menuToggle = document.getElementById('menuToggle');
  const mainNav = document.getElementById('mainNav');
  if (menuToggle && mainNav) {
    menuToggle.addEventListener('click', () => {
      const isOpen = mainNav.classList.toggle('open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
      menuToggle.setAttribute('aria-label', isOpen ? 'قفل القائمة' : 'فتح القائمة');
    });
    mainNav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
      mainNav.classList.remove('open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'فتح القائمة');
    }));
  }

  // Daily advice category filters.
  const filterButtons = [...document.querySelectorAll('.filter-btn')];
  const adviceCards = [...document.querySelectorAll('.advice-card')];
  filterButtons.forEach(button => button.addEventListener('click', () => {
    const filter = button.dataset.filter;
    filterButtons.forEach(item => {
      const active = item === button;
      item.classList.toggle('active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    adviceCards.forEach(card => {
      card.hidden = filter !== 'all' && card.dataset.category !== filter;
    });
  }));

  // Repetition counters are independent for each exercise.
  document.querySelectorAll('[data-counter]').forEach(counter => {
    const output = counter.querySelector('output');
    let count = 0;
    counter.querySelectorAll('[data-count]').forEach(button => button.addEventListener('click', () => {
      const action = button.dataset.count;
      if (action === 'plus') count = Math.min(99, count + 1);
      if (action === 'minus') count = Math.max(0, count - 1);
      if (action === 'reset') count = 0;
      output.value = String(count);
      output.textContent = String(count);
    }));
  });

  // A simple in-card hold timer. No user data is persisted.
  document.querySelectorAll('[data-timer]').forEach(button => {
    const duration = Number(button.dataset.timer);
    const defaultText = button.innerHTML;
    let intervalId = null;
    button.addEventListener('click', () => {
      if (intervalId) return;
      let remaining = duration;
      button.disabled = true;
      button.textContent = `اثبت بهدوء... ${remaining} ثانية`;
      intervalId = window.setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          button.textContent = `اثبت بهدوء... ${remaining} ثانية`;
        } else {
          window.clearInterval(intervalId);
          intervalId = null;
          button.disabled = false;
          button.innerHTML = defaultText;
          showToast('خلص وقت الثبات. ريّح العضلة وخد نفسك.');
        }
      }, 1000);
    });
  });

  // Live pain score and description.
  const painSlider = document.getElementById('pain');
  const painValue = document.getElementById('painValue');
  const painDescription = document.getElementById('painDescription');
  function painLabel(value) {
    if (value === 0) return 'مفيش ألم';
    if (value <= 3) return 'ألم خفيف';
    if (value <= 6) return 'ألم متوسط';
    return 'ألم شديد';
  }
  function updatePain() {
    if (!painSlider) return;
    const value = Number(painSlider.value);
    const level = value === 0 ? 'none' : value <= 3 ? 'mild' : value <= 6 ? 'moderate' : 'severe';
    const color = ({none:'#94a3b8',mild:'#16a34a',moderate:'#d89a13',severe:'#dc4b4b'})[level];
    painValue.textContent = `${value} / 10`;
    painValue.style.color = color;
    painDescription.textContent = `${value} من 10 — ${painLabel(value)}`;
    painDescription.dataset.severity = level;
    painDescription.style.color = color;
    painSlider.dataset.severity = level;
    painSlider.style.setProperty('--pain-color', color);
    painSlider.style.setProperty('--pain-progress', `${value * 10}%`);
  }
  painSlider?.addEventListener('input', updatePain);
  updatePain();

  const form = document.getElementById('consultForm');
  const result = document.getElementById('submissionResult');
  if (form && window.KhotwaBackend?.ready) {
    window.KhotwaBackend.ready.then(connected => {
      if (connected) return;
      const note = document.getElementById('consultation-auth-hint');
      if (note) { note.textContent = 'طلب الاستشارة الإلكتروني لسه مش متفعّل. فريق الموقع لازم يربط قاعدة البيانات ويختبرها قبل استقبال أي بيانات.'; note.hidden = false; }
      form.querySelectorAll('button[type="submit"]').forEach(button => { button.disabled = true; button.title = 'الخدمة غير متاحة قبل إعداد الخادم.'; });
    });
  }
  const summaryList = document.getElementById('summaryList');
  const formShell = document.querySelector('.form-shell');
  const toast = document.getElementById('toast');
  let toastTimeout = null;
  let currentRequestId = null;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => toast.classList.remove('show'), 2600);
  }

  const fieldRules = {
    fullName: value => value.trim().length >= 3 ? '' : 'اكتب اسمك بالكامل (3 حروف على الأقل).',
    age: value => {
      const age = Number(value);
      return value !== '' && Number.isInteger(age) && age >= 18 && age <= 110 ? '' : 'اكتب سن صحيح من 18 لـ 110 سنة.';
    },
    phone: value => {
      const cleaned = value.replace(/[\s()-]/g, '');
      return /^(?:01[0125]\d{8}|\+201[0125]\d{8}|00201[0125]\d{8})$/.test(cleaned)
        ? '' : 'اكتب رقم موبايل مصري صحيح، زي 01012345678.';
    },
    duration: value => value ? '' : 'اختار مدة الألم من الاختيارات.'
  };
  const errorIds = { fullName: 'nameError', age: 'ageError', phone: 'phoneError', duration: 'durationError' };

  function setFieldError(field, message) {
    const error = document.getElementById(errorIds[field.id] || `${field.id}Error`);
    if (error) error.textContent = message;
    field.classList.toggle('invalid', Boolean(message));
    field.setAttribute('aria-invalid', String(Boolean(message)));
  }

  Object.keys(fieldRules).forEach(id => {
    const field = document.getElementById(id);
    if (!field) return;
    const validate = () => setFieldError(field, fieldRules[id](field.value));
    field.addEventListener('input', validate);
    field.addEventListener('change', validate);
    field.addEventListener('blur', validate);
  });

  const consent = document.getElementById('consent');
  consent?.addEventListener('change', () => {
    const error = document.getElementById('consentError');
    if (error) error.textContent = consent.checked ? '' : 'لازم توافق على التنويه عشان تكمل.';
    consent.setAttribute('aria-invalid', String(!consent.checked));
  });

  function addSummary(label, value, wide = false) {
    const wrapper = document.createElement('div');
    if (wide) wrapper.classList.add('wide');
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = value || '—';
    wrapper.append(term, description);
    summaryList.append(wrapper);
  }

  form?.addEventListener('submit', async event => {
    event.preventDefault();
    let valid = true;
    Object.keys(fieldRules).forEach(id => {
      const field = document.getElementById(id);
      const message = fieldRules[id](field.value);
      setFieldError(field, message);
      if (message) valid = false;
    });
    const consentError = document.getElementById('consentError');
    if (!consent.checked) {
      consentError.textContent = 'لازم توافق على التنويه عشان تكمل.';
      consent.setAttribute('aria-invalid', 'true');
      valid = false;
    } else {
      consentError.textContent = '';
      consent.setAttribute('aria-invalid', 'false');
    }
    if (!valid) {
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      firstInvalid?.focus();
      showToast('راجع البيانات اللي عليها تنبيه قبل ما تكمل.');
      return;
    }

    const data = new FormData(form);
    const gender = data.get('gender') || 'غير محدد';
    const complaint = data.get('complaint').trim();
    // A request is written only for an authenticated patient account.
    try {
      await (window.KhotwaBackend?.ready || Promise.resolve(false));
      if (!window.KhotwaBackend?.configured) throw new Error('الموقع لسه مش متوصل بقاعدة البيانات. حاول تاني بعد إعداد الحساب.');
      await window.KhotwaBackend.submitPublicRequest({
        id: currentRequestId || undefined,
        patientName: String(data.get('fullName') || ''), age: Number(data.get('age')),
        gender, phone: String(data.get('phone') || ''), duration: String(data.get('duration') || ''),
        pain: Number(data.get('pain') || 5), complaint, consentAccepted: consent.checked
      });
      currentRequestId = null;
    } catch (error) {
      showToast(error.message || 'تعذر إرسال الطلب.');
      const isPatientSession = window.KhotwaBackend?.role === 'patient';
      const nextLink = document.createElement('a');
      nextLink.href = isPatientSession ? 'patient.html#medical-history' : 'login.html';
      nextLink.textContent = isPatientSession ? 'افتح حسابك وكمل التاريخ المرضي' : 'سجّل دخولك أو أنشئ حساب مريض';
      const note = document.getElementById('consultation-auth-hint');
      if (note) { note.replaceChildren(document.createTextNode(`${error.message} `), nextLink); note.hidden = false; }
      else location.href = nextLink.href;
      return;
    }
    summaryList.replaceChildren();
    addSummary('الاسم', data.get('fullName'));
    addSummary('السن', `${data.get('age')} سنة`);
    addSummary('النوع', gender);
    addSummary('رقم الموبايل', data.get('phone'));
    addSummary('مدة الألم', data.get('duration'));
    addSummary('شدة الألم', `${data.get('pain')} / 10 — ${painLabel(Number(data.get('pain')))}`);
    if (complaint) addSummary('تفاصيل الشكوى', complaint, true);
    result.hidden = false;
    form.hidden = true;
    result.focus();
    formShell.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  document.getElementById('editRequest')?.addEventListener('click', () => {
    result.hidden = true;
    form.hidden = false;
    document.getElementById('fullName').focus();
    showToast('تقدر تعدّل بياناتك قبل عرض الملخص تاني.');
  });

  document.getElementById('newRequest')?.addEventListener('click', () => {
    currentRequestId = null;
    form.reset();
    Object.keys(fieldRules).forEach(id => {
      const field = document.getElementById(id);
      setFieldError(field, '');
    });
    document.getElementById('consentError').textContent = '';
    consent.setAttribute('aria-invalid', 'false');
    updatePain();
    summaryList.replaceChildren();
    result.hidden = true;
    form.hidden = false;
    form.querySelector('input,select,textarea')?.focus();
    showToast('النموذج جاهز لطلب جديد.');
  });

  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
})();
