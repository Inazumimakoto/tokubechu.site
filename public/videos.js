const track = document.querySelector('.video-track');
const slides = [...document.querySelectorAll('.video-slide')];
const tabs = [...document.querySelectorAll('.video-tab')];
const tabList = document.querySelector('.video-tabs');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const count = slides.length;
// Only project the front arc. Recycle the 17 videos through it so adding
// more videos never flattens the visible curve.
const step = .68;
const wrap = n => ((n % count) + count) % count;
const distance = n => wrap(n + count / 2) - count / 2;
let position = 0;
let target = 0;
let current = -1;
let radius, pitch, animation, drift, timer, wheelTimer, drag, player;
let automatic = !reducedMotion.matches;
let wheelStart;
let suppressClick = false;

// React Bits CircularCarousel, panorama preset. Bend the poster in eight
// strips around the ring, leaving the actual YouTube player flat.
const cards = slides.map(slide => {
  const frame = slide.querySelector('.video-frame');
  const poster = slide.querySelector('.video-poster');
  const image = poster.querySelector('img');
  const tiles = Array.from({ length: 8 }, () => {
    const tile = document.createElement('span');
    tile.className = 'video-tile';
    tile.setAttribute('aria-hidden', 'true');
    tile.append(image.cloneNode());
    poster.insertBefore(tile, image);
    return tile;
  });
  image.remove();
  return { slide, frame, poster, tiles };
});

function render() {
  const nearest = wrap(Math.round(position));
  const changed = current !== nearest;
  if (changed) {
    current = nearest;
    const category = slides[current].dataset.category;
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.category === category)));
    const tab = tabs.find(item => item.dataset.category === category);
    tabList.scrollLeft = tab.offsetLeft - tabs[0].offsetLeft - (tabList.clientWidth - tab.offsetWidth) / 2;
  }
  cards.forEach(({ slide, frame, poster }, i) => {
    const offset = distance(i - position);
    const selected = i === current;
    if (changed) {
      slide.classList.toggle('current', selected);
      slide.setAttribute('aria-hidden', String(!selected));
      poster.tabIndex = selected ? 0 : -1;
    }
    const hidden = Math.abs(offset) > 1.7;
    if (hidden !== slide.hidden) slide.hidden = hidden;
    if (hidden) return;
    const angle = offset * step;
    const x = radius * Math.sin(angle);
    const z = radius * (1 - Math.cos(angle));
    frame.style.transform = selected && player ? 'none' :
      `perspective(${radius}px) translate3d(${x}px,0,${z}px) rotateY(${-angle}rad)`;
  });
}

function stopDrift() {
  clearTimeout(timer);
  cancelAnimationFrame(drift);
}

function schedule(delay = 0) {
  stopDrift();
  if (!automatic || player || drag || animation || wheelStart !== undefined ||
      document.hidden || !track.clientWidth) return;
  let last;
  function advance(now) {
    if (last !== undefined) {
      position += Math.min(now - last, 100) / 3000;
      target = Math.round(position);
      render();
    }
    last = now;
    drift = requestAnimationFrame(advance);
  }
  timer = setTimeout(() => { drift = requestAnimationFrame(advance); }, delay);
}

track.classList.add('panorama');
new ResizeObserver(() => {
  const width = track.clientWidth;
  if (!width) return;
  pitch = width + Math.min(26, width * .045);
  radius = pitch / step;
  cards.forEach(({ tiles }) => tiles.forEach((tile, i) => {
    const part = width / tiles.length;
    const angle = ((i + .5) * part - width / 2) / radius;
    const x = radius * Math.sin(angle);
    const z = radius * (1 - Math.cos(angle));
    tile.style.width = `${part + 2}px`;
    tile.style.marginLeft = `${-part / 2 - 1}px`;
    tile.style.transform = `translate3d(${x}px,0,${z}px) rotateY(${-angle}rad)`;
    tile.firstChild.style.width = `${width}px`;
    tile.firstChild.style.left = `${1 - i * part}px`;
  }));
  render();
  schedule();
}).observe(track);

function interrupt() {
  stopDrift();
  clearTimeout(wheelTimer);
  wheelStart = undefined;
  cancelAnimationFrame(animation);
  animation = null;
  if (player) {
    player.remove();
    cards[current].poster.hidden = false;
    player = null;
  }
}

function move(index, instant = false) {
  interrupt();
  target = Math.round(index);
  const start = position;
  const time = performance.now();
  const duration = Math.min(950, 360 + Math.abs(target - start) * 100);
  function tick(now) {
    const t = instant || reducedMotion.matches ? 1 : Math.min(1, (now - time) / duration);
    position = start + (target - start) * (1 - Math.cos(Math.PI * t)) / 2;
    render();
    if (t < 1) animation = requestAnimationFrame(tick);
    else {
      animation = null;
      schedule(1000);
    }
  }
  tick(time);
}

function choose(index) {
  move(position + distance(index - position));
}

tabs.forEach(tab => tab.onclick = () => choose(slides.findIndex(s => s.dataset.category === tab.dataset.category)));
reducedMotion.onchange = () => {
  automatic = !reducedMotion.matches;
  schedule();
};
document.addEventListener('visibilitychange', () => schedule());
track.onfocusin = e => {
  if (e.target !== track && e.target.matches(':focus-visible')) stopDrift();
};
track.onfocusout = e => {
  if (!track.contains(e.relatedTarget)) schedule(1000);
};

// Commit to one axis for the whole gesture, including trackpad inertia.
function axisFor(dx, dy) {
  return Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
}

// Keep native vertical page scrolling and pinch zoom. A horizontal swipe
// must cancel native scrolling before the browser can take the pointer.
track.addEventListener('touchmove', e => {
  if (!drag || e.touches.length !== 1) return;
  const touch = e.touches[0];
  const dx = touch.clientX - drag.originX;
  const dy = touch.clientY - drag.y;
  if (!drag.axis && Math.hypot(dx, dy) >= 5) drag.axis = axisFor(dx, dy);
  if (drag.axis === 'x' && e.cancelable) e.preventDefault();
}, { passive: false });

track.onpointerdown = e => {
  if (!e.isPrimary || e.button || e.target.closest('a')) return;
  suppressClick = false;
  const surface = e.target.closest('button') || track;
  surface.setPointerCapture(e.pointerId);
  drag = { start: position, originX: e.clientX, y: e.clientY, x: e.clientX, last: e.timeStamp, speed: 0, id: e.pointerId };
  stopDrift();
};
track.onpointermove = e => {
  if (drag?.id !== e.pointerId) return;
  if (!e.buttons && e.pointerType === "mouse") return release(e);
  const dx = drag.x - e.clientX;
  const dy = drag.y - e.clientY;
  if (!drag.axis && Math.hypot(dx, dy) >= 5) drag.axis = axisFor(dx, dy);
  if (drag.axis !== 'x') return;
  if (!suppressClick) {
    interrupt();
    drag.start = position;
    suppressClick = true;
  }
  drag.speed = dx / Math.max(8, e.timeStamp - drag.last);
  drag.x = e.clientX;
  drag.last = e.timeStamp;
  position += dx / pitch;
  render();
};
// Short deliberate gestures should advance even below half a card.
function settle(start, momentum = 0) {
  const delta = position - start;
  let next = Math.round(position + momentum);
  if (Math.abs(delta) * pitch >= 26 && next === Math.round(start)) {
    next += Math.sign(delta);
  }
  move(next);
}

function release(e) {
  if (drag?.id !== e.pointerId) return;
  const speed = e.timeStamp - drag.last < 90 && !reducedMotion.matches ? drag.speed : 0;
  const start = drag.start;
  const vertical = drag.axis === 'y';
  drag = null;
  if (vertical) {
    suppressClick = true;
    schedule();
    return;
  }
  if (suppressClick) settle(start, Math.max(-3, Math.min(3, speed * 180 / pitch)));
  else schedule();
}
track.onpointerup = track.onpointercancel = track.onlostpointercapture = release;
let wheelAxis, lastWheel = -Infinity;
track.onwheel = e => {
  if (e.ctrlKey || drag) return;
  const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
  if (e.timeStamp - lastWheel > 180) {
    wheelAxis = e.shiftKey ? 'x' : axisFor(dx, e.deltaY);
  }
  lastWheel = e.timeStamp;
  if (wheelAxis !== 'x') return;
  e.preventDefault();
  if (wheelStart === undefined) {
    interrupt();
    wheelStart = position;
  }
  clearTimeout(wheelTimer);
  position += dx * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pitch : 1) / pitch;
  render();
  wheelTimer = setTimeout(() => settle(wheelStart), 180);
};
track.onkeydown = e => {
  if (e.target === track && e.key === ' ') {
    e.preventDefault();
    automatic = !automatic;
    schedule();
    return;
  }
  const destinations = { ArrowLeft: target - 1, ArrowRight: target + 1, Home: 0, End: count - 1 };
  if (e.target === track && e.key === 'Enter') cards[current].poster.click();
  if (!Object.hasOwn(destinations, e.key)) return;
  e.preventDefault();
  track.focus({ preventScroll: true });
  choose(destinations[e.key]);
};

cards.forEach(({ slide, poster }, index) => {
  poster.addEventListener('click', event => {
    if (suppressClick && event.detail) return;
    move(index, true);
    const iframe = document.createElement('iframe');
    player = iframe;
    stopDrift();
    render();
    const url = new URL(`https://www.youtube-nocookie.com/embed/${slide.dataset.videoId}`);
    url.searchParams.set('autoplay', '1');
    url.searchParams.set('playsinline', '1');
    url.searchParams.set('origin', window.location.origin);
    iframe.src = url.href;
    iframe.title = slide.querySelector('.video-caption h2').textContent;
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    poster.hidden = true;
    slide.querySelector('.video-frame').append(iframe);
    iframe.focus({ preventScroll: true });
  });
});
