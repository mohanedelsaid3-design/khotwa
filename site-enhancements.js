(async () => {
  'use strict';
  await (window.KhotwaBackend?.ready || Promise.resolve(false));
  await window.KhotwaBackend?.loadPublicSettings?.();
  // Reveal sections as they enter the viewport. Respect reduced-motion preferences.
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-motion');
    const targets = document.querySelectorAll('.feature-card,.info-card,.risk-card,.symptom-card,.advice-card,.exercise-card,.myth-card,.extra-info-card,.form-shell');
    targets.forEach((node, i) => { node.dataset.reveal = ''; node.style.transitionDelay = `${Math.min(i % 4, 3) * 70}ms`; });
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }), {threshold:.12,rootMargin:'0px 0px -35px 0px'});
    targets.forEach(node => observer.observe(node));
  }
  // Optional announcement managed from the local demo dashboard.
  try {
    const enabled = localStorage.getItem('khotwa_notice_enabled') !== 'false';
    const message = (localStorage.getItem('khotwa_public_notice') || '').trim();
    const header = document.querySelector('.site-header');
    if (enabled && message && header) {
      const banner = document.createElement('aside');
      banner.className = 'site-announcement';
      banner.setAttribute('role', 'status');
      banner.textContent = message;
      header.insertAdjacentElement('afterend', banner);
    }
  } catch (error) {
    console.warn('تعذر عرض رسالة التوعية المحلية.', error);
  }
})();

// Site settings shared through Supabase (public read, doctor-only write).
// Local demo site settings controlled from the doctor's dashboard.
(async () => {
  'use strict';
  await (window.KhotwaBackend?.ready || Promise.resolve(false));
  await window.KhotwaBackend?.loadPublicSettings?.();
  const defaults = {
    heroTitle: 'خشونة الركبة مش نهاية الحركة.. افهم ركبتك وارجع لحياتك الطبيعية',
    heroLead: 'ألم الركبة ممكن يغيّر تفاصيل يومك، بس ده مش معناه إنك توقف حياتك. هنا هتفهم يعني إيه خشونة، وإزاي الحركة والتمارين المناسبة ونصايح بسيطة يساعدوك تتحكم في الأعراض.',
    weightFact: 'في دراسة على 142 شخصًا أكبر سنًا وعندهم زيادة وزن وخشونة ركبة، فقدان 1 كجم ارتبط بانخفاض نحو 4 كجم-قوة في قوة الضغط على الركبة مع كل خطوة أثناء المشي. ودراسة تانية على 157 شخصًا عندهم سمنة وخشونة لقت تقديرًا يقارب 2.2 كجم-قوة لكل 1 كجم. دي نتائج ميكانيكية من مجموعات بحثية وظروف مشي محددة، مش معادلة ثابتة لكل شخص أو كل نشاط.',
    understandTitle: 'يعني إيه خشونة الركبة؟', understandLead: 'خلّينا نبسّطها: مفصل الركبة مش عظمة بتحتك في عظمة طول الوقت. فيه طبقة ناعمة بتساعد الحركة تبقى أسهل.',
    dailyTitle: 'دليل العناية بالركبة في يومك', dailyLead: 'اختار الموضوع اللي يهمك، وشوف إيه اللي ممكن يساعدك وإيه الأفضل تقلله أو تعدّله.',
    exerciseTitle: 'مكتبة تمارين منزلية', exerciseLead: 'التمارين دي أمثلة تعليمية للبداية؛ اختار التمرين والجرعة حسب تقييم أخصائي العلاج الطبيعي وتحملك.',
    mythTitle: 'خرافات ولا حقايق؟', mythLead: 'خلّينا نفرّق بين الكلام المنتشر والمعلومات اللي بتدعمها الإرشادات والأبحاث.',
    primary: '#0284C7', secondary: '#0D9488',
    videos: ['-cGsBNpVPC8', 'J0JGkGLW9ow', 'IOCMerjw2ic', 'J9giOqA8IEs'],
    visible: { understand: true, daily: true, exercises: true, myths: true, consult: true }
  };
  try {
    const stored = JSON.parse(localStorage.getItem('khotwa_site_settings') || 'null');
    const oldV4Videos = ['-cGsBNpVPC8', 'mWFfkWu9_Vo', 'IOCMerjw2ic', 'gX8Asaz7ilI'];
    const priorVideos = Array.isArray(stored?.videos) ? stored.videos : null;
    const isOldV4Set = priorVideos && priorVideos.length === 4 && priorVideos.every((id, index) => id === oldV4Videos[index]);
    const safe = { ...defaults, ...(stored || {}), visible: { ...defaults.visible, ...(stored?.visible || {}) }, videos: priorVideos && !isOldV4Set ? priorVideos : defaults.videos };
    if (stored) {
    if (safe.heroTitle && document.getElementById('hero-title')) document.getElementById('hero-title').textContent = safe.heroTitle;
    if (safe.heroLead && document.querySelector('.hero-lead')) document.querySelector('.hero-lead').textContent = safe.heroLead;
    const editableText = [['understandTitle','#understand-title'],['understandLead','#understand .section-heading p'],['dailyTitle','#care-title'],['dailyLead','#daily-care .section-heading p'],['exerciseTitle','#exercise-title'],['exerciseLead','#exercises .section-heading p'],['mythTitle','#myths-title'],['mythLead','#myths .section-heading p']];
    editableText.forEach(([key,selector])=>{const node=document.querySelector(selector);if(node&&safe[key])node.textContent=safe[key];});
    if (stored) {
      const heroImage = document.querySelector('.hero-real-photo');
      const anatomyImage = document.querySelector('.anatomy-figure img');
      if (heroImage && /^https:\/\//i.test(safe.heroImage || '')) heroImage.src = safe.heroImage;
      if (anatomyImage && /^https:\/\//i.test(safe.anatomyImage || '')) anatomyImage.src = safe.anatomyImage;
    }
    if (safe.weightFact) {
      const weightCard = document.querySelector('.risk-card');
      const paragraph = weightCard?.querySelector('p');
      if (paragraph) paragraph.textContent = safe.weightFact;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(safe.primary)) document.documentElement.style.setProperty('--blue', safe.primary);
    if (/^#[0-9a-fA-F]{6}$/.test(safe.secondary)) document.documentElement.style.setProperty('--teal', safe.secondary);
    const videoShells = [...document.querySelectorAll('.exercise-video-shell[data-video-id]')];
    videoShells.forEach((shell, index) => {
      const id = safe.videos[index];
      if (!/^[A-Za-z0-9_-]{6,20}$/.test(id || '')) return;
      shell.dataset.videoId = id;
      const image = shell.querySelector('img');
      if (image) image.src = `https://img.youtube.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
    });
    }
    const copyOverrides = JSON.parse(localStorage.getItem('khotwa_site_copy') || '{}');
    if (copyOverrides && typeof copyOverrides === 'object') {
      const editable = [...document.querySelectorAll('[data-cms-key]')];
      editable.forEach(node => {
        const key = node.dataset.cmsKey;
        if (Object.prototype.hasOwnProperty.call(copyOverrides, key)) node.textContent = String(copyOverrides[key]);
      });
    }
    const sections = { understand: 'understand', daily: 'daily-care', exercises: 'exercises', myths: 'myths', consult: 'consultation' };
    Object.entries(sections).forEach(([key, id]) => {
      const section = document.getElementById(id);
      if (section) section.style.display = safe.visible[key] === false ? 'none' : '';
    });
  } catch (error) {
    console.warn('تعذر تحميل إعدادات الموقع المحلية.', error);
  }
})();
