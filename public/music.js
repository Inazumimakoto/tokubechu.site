// LogoLoop's straight layout. Keep a single static set for keyboard and reduced motion.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const music = document.querySelector('.music');
const scrollRows = new Map();
// Equal-width logo slots. Match the purchase row's cycle without sharing playback state.
const purchaseCount = music.querySelector('[data-purchase] .logo-strip').childElementCount;
const purchaseSpeed = 28;

// Keep trackpad inertia on the row and axis where the gesture began.
let activeRow, previousWheel = -Infinity;
music.addEventListener('wheel', event => {
  if (event.ctrlKey || quiet.matches) return;
  const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
  if (event.timeStamp - previousWheel > 180) {
    activeRow = dx && (event.shiftKey || Math.abs(dx) >= Math.abs(event.deltaY))
      ? event.target.closest('.logo-loop') : null;
  }
  previousWheel = event.timeStamp;
  if (!activeRow?.classList.contains('is-moving')) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? activeRow.clientWidth : 1;
  scrollRows.get(activeRow)(dx * unit);
}, { passive: false });

music.querySelectorAll('.logo-loop').forEach(loop => {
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
  const pixelsPerSecond = purchaseSpeed * strip.childElementCount / purchaseCount;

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
  function resumeLater() {
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(resume, 1000);
  }

  scrollRows.set(loop, delta => {
    if (!animation || pointer) return;
    animation.pause();
    const duration = animation.effect.getTiming().duration;
    animation.currentTime = duration * 10 + animation.currentTime % duration
      + direction * delta * 1000 / pixelsPerSecond;
    resumeLater();
  });

  function horizontal(point) {
    const dx = point.clientX - pointer.x;
    const dy = point.clientY - pointer.y;
    if (!pointer.axis && Math.hypot(dx, dy) >= 5) {
      pointer.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }
    return pointer.axis === 'x';
  }

  loop.addEventListener('touchmove', event => {
    if (pointer && event.touches.length === 1 && horizontal(event.touches[0]) && event.cancelable) {
      event.preventDefault();
    }
  }, { passive: false });

  loop.onpointerdown = e => {
    dragged = false;
    if (!animation || !e.isPrimary || e.button) return;
    animation.pause();
    const duration = animation.effect.getTiming().duration;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, time: duration * 10 + animation.currentTime % duration };
  };
  loop.onpointermove = e => {
    if (pointer?.id !== e.pointerId || !animation) return;
    const delta = pointer.x - e.clientX;
    if (!horizontal(e)) return;
    if (!dragged) loop.setPointerCapture(e.pointerId);
    dragged = true;
    animation.currentTime = pointer.time + direction * delta * 1000 / pixelsPerSecond;
  };
  loop.onpointerup = loop.onpointercancel = loop.onlostpointercapture = e => {
    if (pointer?.id !== e.pointerId || (e.type === 'lostpointercapture' && e.target !== loop)) return;
    pointer = null;
    resumeLater();
  };
  loop.addEventListener('click', e => {
    if (dragged && e.detail) e.preventDefault();
  });
});
