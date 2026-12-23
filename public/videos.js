const track = document.querySelector('.video-track');
const slides = [...document.querySelectorAll('.video-slide')];
const tabs = [...document.querySelectorAll('.video-tab')];
const tabList = document.querySelector('.video-tabs');
const arrows = [...document.querySelectorAll('.video-arrow')];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const rotation = document.querySelector('.rotation');
const count = slides.length;
// Only project the front arc. Recycle the 17 videos through it so adding
// more videos never flattens the visible curve.
const step = .86;
const wrap = n => ((n % count) + count) % count;
const distance = n => wrap(n + count / 2) - count / 2;
let position = 0;
let target = 0;
let current = -1;
let radius, pitch, animation, timer, wheelTimer, drag, player;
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
  if (current !== nearest) {
    current = nearest;
    const category = slides[current].dataset.category;
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.category === category)));
    const tab = tabs.find(item => item.dataset.category === category);
    tabList.scrollLeft = tab.offsetLeft - tabs[0].offsetLeft - (tabList.clientWidth - tab.offsetWidth) / 2;
  }
  cards.forEach(({ slide, frame, poster }, i) => {
    const offset = distance(i - position);
    const selected = i === current;
    slide.classList.toggle('current', selected);
    slide.setAttribute('aria-hidden', String(!selected));
    poster.tabIndex = selected ? 0 : -1;
    slide.hidden = Math.abs(offset) > 1.85;
    if (slide.hidden) return;
    const angle = offset * step;
    const x = radius * Math.sin(angle);
    const z = radius * (Math.cos(angle) - 1);
    slide.style.zIndex = Math.round(100 - Math.abs(offset) * 10);
    frame.style.opacity = Math.min(1, (1.85 - Math.abs(offset)) / .45);
    frame.style.transform = selected && player ? 'none' :
      `perspective(${radius * 2.4}px) translate3d(${x}px,0,${z}px) rotateY(${angle}rad)`;
  });
}

function schedule() {
  clearTimeout(timer);
  rotation.textContent = automatic ? '停止' : '自動';
  rotation.setAttribute('aria-label', automatic ? '自動送りを停止' : '自動送りを開始');
  if (automatic && !player && !drag && !document.hidden && track.clientWidth) {
    timer = setTimeout(() => move(target + 1), 3500);
  }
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
    const z = radius * (Math.cos(angle) - 1);
    tile.style.width = `${part + 2}px`;
    tile.style.marginLeft = `${-part / 2 - 1}px`;
    tile.style.transform = `translate3d(${x}px,0,${z}px) rotateY(${angle}rad)`;
    tile.firstChild.style.width = `${width}px`;
    tile.firstChild.style.left = `${1 - i * part}px`;
  }));
  render();
  schedule();
}).observe(track);

function interrupt() {
  clearTimeout(timer);
  clearTimeout(wheelTimer);
  wheelStart = undefined;
  cancelAnimationFrame(animation);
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
    else schedule();
  }
  tick(time);
}

function choose(index) {
  move(position + distance(index - position));
}

tabs.forEach(tab => tab.onclick = () => choose(slides.findIndex(s => s.dataset.category === tab.dataset.category)));
arrows.forEach(arrow => arrow.onclick = () => choose(target + Number(arrow.dataset.direction)));
rotation.onclick = () => {
  automatic = !automatic;
  if (automatic && player) move(current, true);
  schedule();
};
reducedMotion.onchange = () => {
  automatic = !reducedMotion.matches;
  schedule();
};
document.addEventListener('visibilitychange', schedule);
track.onfocusin = e => {
  if (e.target.matches(':focus-visible') && !player) automatic = false;
  schedule();
};

track.onpointerdown = e => {
  if (!e.isPrimary || e.button || e.target.closest('a')) return;
  suppressClick = false;
  const surface = e.target.closest('button') || track;
  surface.setPointerCapture(e.pointerId);
  drag = { start: position, x: e.clientX, last: e.timeStamp, speed: 0, id: e.pointerId };
  clearTimeout(timer);
};
track.onpointermove = e => {
  if (drag?.id !== e.pointerId) return;
  if (!e.buttons && e.pointerType === "mouse") return release(e);
  const dx = drag.x - e.clientX;
  if (!suppressClick && Math.abs(dx) < 5) return;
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
  drag = null;
  if (suppressClick) settle(start, Math.max(-3, Math.min(3, speed * 180 / pitch)));
  else schedule();
}
track.onpointerup = track.onpointercancel = track.onlostpointercapture = release;
track.onwheel = e => {
  if (e.ctrlKey || drag) return;
  const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
  if (!dx || (!e.shiftKey && Math.abs(dx) < Math.abs(e.deltaY))) return;
  e.preventDefault();
  if (wheelStart === undefined) {
    interrupt();
    wheelStart = position;
  }
  clearTimeout(wheelTimer);
  position += dx * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pitch : 1) / pitch;
  render();
  wheelTimer = setTimeout(() => settle(wheelStart), 140);
};
track.onkeydown = e => {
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
    clearTimeout(timer);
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
