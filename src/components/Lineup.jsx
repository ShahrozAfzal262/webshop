import { useEffect, useRef } from "react";

// Per-frame easing: closer to 1 = slower, smoother glide.
const EASE = 0.9;
// Scroll/drag distance (px) that moves the row by one look.
const SCROLL_PER_LOOK = 600;
const DRAG_PER_LOOK = 320;
// Space between models: 1.15 = cards are 15% apart (the photo's own
// background is blended away, so the visible gap is bigger than that).
// Higher = more space between pictures, but smaller pictures.
const GAP = 1.15;
// Angle between two models on the circle. Bigger = fewer, larger models
// in view (40° shows about 5 at a time).
const STEP = (40 * Math.PI) / 180;

const mod = (value, length) =>
  ((value % length) + length) % length;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/*
  "Try the look" circle: the models stand on a floor circle seen from
  the front. Scrolling walks them around it: the front model is the
  biggest, models at the sides get smaller and step back, then fade
  and pass behind to come round again.
*/
export default function Lineup({ looks, start, onPick, onFocus }) {
  const wrap = useRef(null);
  const strip = useRef(null);
  const initialStart = useRef(start);

  const state = useRef({
    position: start,
    target: start,
    lastDrawn: null,
    velocity: 0,
    down: false,
    moved: false,
    startX: 0,
    lastX: 0,
    clickedIndex: null,
    focus: start,
    centerX: 0,
    floorY: 0,
    halfWidth: 0,
    radius: 0,
    rise: 0,
    cardWidth: 0,
    cardHeight: 0,
  });

  useEffect(() => {
    const element = wrap.current;
    const row = state.current;
    const count = looks.length;

    if (!element || !strip.current || !count) return;

    row.position = mod(initialStart.current, count);
    row.target = row.position;
    row.velocity = 0;
    row.lastDrawn = null;

    let raf;
    let previousTime = 0;

    const updateSize = () => {
      row.lastDrawn = null; // force a redraw at the new size

      const width = element.clientWidth;
      const height = element.clientHeight;
      const mobile = width <= 700;

      // Desktop: the row lives left of the product panel.
      const panelWidth = Math.min(330, width * 0.29);
      const galleryWidth = mobile
        ? width
        : width * 0.95 - panelWidth - 40;

      row.centerX = galleryWidth / 2;
      row.halfWidth = galleryWidth / 2;

      // Radius of the circle: the side models reach the edge of the
      // gallery (on phones they walk a little off-screen).
      row.radius = galleryWidth * (mobile ? 0.7 : 0.48);

      // Distance between two neighbouring models at the front.
      const neighbour = row.radius * Math.sin(STEP);

      // Card size comes from that distance, so there is always a clear
      // gap between models. Photos are 2:3.
      const maxHeight = mobile
        ? Math.min(height * 0.42, 380)
        : Math.min(height * 0.6, 600);

      row.cardWidth = Math.min(neighbour / GAP, maxHeight / 1.5);
      row.cardHeight = row.cardWidth * 1.5;

      // How much higher the back of the circle sits (perspective).
      row.rise = row.cardHeight * 0.2;

      // Floor line the models stand on (above the bag button on mobile).
      row.floorY = mobile ? height - 96 : height * 0.93;
    };

    const handleWheel = (event) => {
      event.preventDefault();

      let movement =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;

      if (event.deltaMode === 1) movement *= 16;
      if (event.deltaMode === 2) movement *= element.clientWidth;

      // The row follows the scroll directly; nothing moves on its own.
      row.target += movement / SCROLL_PER_LOOK;
    };

    const down = (event) => {
      if (event.button !== 0) return;
      if (event.type === "pointerdown" && event.pointerType === "mouse") return;

      row.down = true;
      row.moved = false;
      row.velocity = 0;

      row.startX = event.clientX;
      row.lastX = event.clientX;

      const card = event.target.closest("[data-look-index]");
      row.clickedIndex = card ? Number(card.dataset.lookIndex) : null;

      if (event.pointerId !== undefined) {
        element.setPointerCapture(event.pointerId);
      }
    };

    const move = (event) => {
      if (event.type === "pointermove" && event.pointerType === "mouse") return;
      if (!row.down) return;

      const difference = event.clientX - row.lastX;
      row.lastX = event.clientX;

      const movement = -difference / DRAG_PER_LOOK;

      row.target += movement;
      row.velocity = movement;

      if (Math.abs(event.clientX - row.startX) > 6) {
        row.moved = true;
      }
    };

    const up = (event) => {
      if (event.type === "pointerup" && event.pointerType === "mouse") return;
      if (!row.down) return;

      if (event.type === "pointercancel") {
        row.clickedIndex = null;
        row.moved = true;
        row.velocity = 0;
      }

      row.down = false;

      if (!row.moved && row.clickedIndex !== null) {
        onPick(row.clickedIndex);
      } else if (row.moved) {
        // A little momentum after a swipe.
        row.target += row.velocity * 6;
        row.velocity = 0;
      }

      row.clickedIndex = null;
    };

    updateSize();

    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(element);

    element.addEventListener("wheel", handleWheel, { passive: false });
    element.addEventListener("pointerdown", down);
    element.addEventListener("mousedown", down);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);

    const tick = (time) => {
      const delta = previousTime
        ? Math.min((time - previousTime) / 16.67, 2)
        : 1;

      previousTime = time;

      const difference = row.target - row.position;

      if (Math.abs(difference) < 0.0005) {
        row.position = row.target;
      } else {
        row.position += difference * (1 - Math.pow(EASE, delta));
      }

      // Nothing changed since the last frame: leave the cards alone,
      // so they sit perfectly still.
      if (row.position === row.lastDrawn) {
        raf = requestAnimationFrame(tick);
        return;
      }

      // Speed this frame -> a light motion blur while the row slides.
      const speed =
        row.lastDrawn === null ? 0 : Math.abs(row.position - row.lastDrawn);
      const motionBlur = Math.min(speed * 30, 2.5);

      row.lastDrawn = row.position;

      Array.from(strip.current.children).forEach((card, index) => {
        // Where this model is on the circle: 0 = front centre.
        const offset =
          mod(index - row.position + count / 2, count) - count / 2;
        // Looks far round the back are hidden, so the loop never shows
        // its seam even though 10 × 40° is more than a full circle.
        const angle = clamp(offset * STEP, -Math.PI, Math.PI);

        const front = Math.cos(angle); // 1 front, 0 sides, -1 back
        const depth = (front + 1) / 2; // 1 front, 0 back

        const x = row.centerX + Math.sin(angle) * row.radius;
        // Models further back stand a little higher (perspective).
        const floor = row.floorY - (1 - depth) * row.rise * 2;

        const scale = 0.55 + depth * 0.45;
        const opacity = clamp((front + 0.25) / 0.5, 0, 1);
        const blur = clamp((0.45 - front) * 3, 0, 2.5) + motionBlur;

        card.style.width = `${row.cardWidth}px`;
        card.style.height = `${row.cardHeight}px`;

        card.style.opacity = opacity.toFixed(3);
        card.style.visibility = opacity < 0.01 ? "hidden" : "visible";
        card.style.pointerEvents = opacity > 0.5 ? "auto" : "none";
        card.style.zIndex = `${Math.round(1 + depth * 20)}`;
        card.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";

        // Feet stay on the floor line: anchor each card at its bottom centre.
        card.style.transform = `translate3d(${x.toFixed(2)}px, ${floor.toFixed(2)}px, 0) translate(-50%, -100%) scale(${scale.toFixed(4)})`;
      });

      const focus = mod(Math.round(row.position), count);

      if (focus !== row.focus) {
        row.focus = focus;
        onFocus(focus);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();

      element.removeEventListener("wheel", handleWheel);
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("mousedown", down);

      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [looks, onPick, onFocus]);

  return (
    <div className="lineup" ref={wrap} aria-label="Looks lineup">
      <div className="strip" ref={strip}>
        {looks.map((look, index) => (
          <button
            key={look.id}
            className="item"
            type="button"
            data-look-index={index}
            aria-label={`View ${look.name}`}
            style={{ "--i": index }}
          >
            <img
              src={look.image}
              alt={look.name}
              draggable="false"
              loading="eager"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
