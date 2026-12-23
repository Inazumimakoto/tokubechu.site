// LogoLoop's straight layout. Keep a single static set for keyboard and reduced motion.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
document.querySelectorAll('.logo-loop').forEach(loop => {
  const strip = loop.firstElementChild;
  const copy = strip.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  copy.querySelectorAll('a').forEach(link => link.tabIndex = -1);
  const belt = document.createElement('div');
  belt.className = 'logo-belt';
  loop.append(belt);
  belt.append(strip, copy);

  const direction = loop.dataset.direction === 'left' ? 1 : -1;
  let animation, pointer, dragged, hovering, resumeTimer;
  const pixelsPerSecond = 28;

  function resume() {
    clearTimeout(resumeTimer);
    if (!pointer && !hovering && !document.hidden) animation?.play();
  }

  function layout() {
    const keyboard = loop.querySelector(':focus-visible');
    const moving = !quiet.matches && !keyboard;
    loop.classList.toggle('is-moving', moving);
    animation?.cancel();
    animation = null;
    if (!moving) return;

    const width = strip.getBoundingClientRect().width;
    if (!width) return;
    const frames = [{ transform: 'translateX(0)' }, { transform: `translateX(-${width}px)` }];
    if (direction < 0) frames.reverse();
    const duration = width / pixelsPerSecond * 1000;
    // Animate both sets as a unit so the seam stays aligned while dragging.
    animation = belt.animate(frames, { duration, iterations: Infinity });
    animation.currentTime = duration * 10;
    if (hovering || pointer) animation.pause();
  }

  new ResizeObserver(layout).observe(loop);
  quiet.addEventListener('change', layout);
  loop.addEventListener('focusin', () => {
    if (loop.querySelector(':focus-visible')) layout();
  });
  loop.addEventListener('focusout', e => {
    if (!animation && !loop.contains(e.relatedTarget)) requestAnimationFrame(layout);
  });
  loop.onpointerenter = e => {
    hovering = e.pointerType === 'mouse';
    if (hovering) animation?.pause();
  };
  loop.onpointerleave = () => { hovering = false; resume(); };
  loop.ondragstart = e => e.preventDefault();
  loop.onpointerdown = e => {
    dragged = false;
    if (!animation || !e.isPrimary || e.button) return;
    animation.pause();
    const duration = animation.effect.getTiming().duration;
    pointer = { id: e.pointerId, x: e.clientX, time: duration * 10 + animation.currentTime % duration };
  };
  loop.onpointermove = e => {
    if (pointer?.id !== e.pointerId || !animation) return;
    const delta = pointer.x - e.clientX;
    if (!dragged && Math.abs(delta) < 6) return;
    if (!dragged) loop.setPointerCapture(e.pointerId);
    dragged = true;
    animation.currentTime = pointer.time + direction * delta * 1000 / pixelsPerSecond;
  };
  loop.onpointerup = loop.onpointercancel = loop.onlostpointercapture = e => {
    if (pointer?.id !== e.pointerId || (e.type === 'lostpointercapture' && e.target !== loop)) return;
    pointer = null;
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(resume, 1000);
  };
  loop.addEventListener('click', e => {
    if (dragged && e.detail) e.preventDefault();
  });
});
