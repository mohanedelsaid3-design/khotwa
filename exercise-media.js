(() => {
  'use strict';
  const cards = document.querySelectorAll('.exercise-video-shell[data-video-id]');
  cards.forEach(shell => {
    const button = shell.querySelector('.video-launch');
    if (!button) return;
    button.addEventListener('click', () => {
      const videoId = shell.dataset.videoId;
      const videoTitle = shell.dataset.videoTitle || 'فيديو توضيحي للتمرين';
      if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId || '')) return;
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
      frame.title = videoTitle;
      frame.loading = 'eager';
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allowFullscreen = true;
      shell.replaceChildren(frame);
      shell.classList.add('is-playing');
    });
  });
})();
