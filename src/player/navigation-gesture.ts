export type Axis = "x" | "y";

interface DragHandlers {
  axis(event: PointerEvent): Axis | undefined;
  move(distance: number, first: boolean, axis: Axis): void;
  finish(released: boolean, distance: number, velocity: number): void;
}

/** Capture only after the requested axis wins, leaving taps, scrolling and pinch zoom native. */
export function trackAxisDrag(surface: HTMLElement, threshold: number, handlers: DragHandlers) {
  const doc = surface.ownerDocument;
  let tracking: { id: number; axis: Axis; start: number; cross: number; locked: boolean } | undefined;
  let distance = 0;
  let velocity = 0;
  let lastTime = 0;
  let suppressClick = false;

  function stop(): void {
    const pointer = tracking;
    tracking = undefined;
    doc.removeEventListener("pointermove", move);
    doc.removeEventListener("pointerup", up);
    doc.removeEventListener("pointercancel", cancel);
    doc.removeEventListener("pointerdown", secondPointer, true);
    doc.defaultView?.removeEventListener("blur", abort);
    if (pointer && surface.hasPointerCapture(pointer.id)) surface.releasePointerCapture(pointer.id);
  }

  function finish(released: boolean, time: number): void {
    const locked = tracking?.locked;
    stop();
    if (locked) handlers.finish(released, distance, time - lastTime <= 80 ? velocity : 0);
  }

  function abort(): void { finish(false, Infinity); }
  function secondPointer(event: PointerEvent): void {
    if (event.pointerId !== tracking?.id) abort();
  }

  function down(event: PointerEvent): void {
    if (tracking || !event.isPrimary || event.button !== 0 || event.defaultPrevented) return;
    suppressClick = false;
    const axis = handlers.axis(event);
    if (!axis) return;
    tracking = {
      id: event.pointerId, axis, start: axis === "x" ? event.clientX : event.clientY,
      cross: axis === "x" ? event.clientY : event.clientX, locked: false,
    };
    distance = velocity = 0;
    lastTime = event.timeStamp;
    doc.addEventListener("pointermove", move, { passive: false });
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", cancel);
    doc.addEventListener("pointerdown", secondPointer, true);
    doc.defaultView?.addEventListener("blur", abort);
  }

  function move(event: PointerEvent): void {
    const pointer = tracking;
    if (!pointer || event.pointerId !== pointer.id) return;
    const along = (pointer.axis === "x" ? event.clientX : event.clientY) - pointer.start;
    const across = (pointer.axis === "x" ? event.clientY : event.clientX) - pointer.cross;
    const first = !pointer.locked;
    if (first) {
      if (Math.max(Math.abs(along), Math.abs(across)) < threshold) return;
      if (Math.abs(across) >= Math.abs(along)) { stop(); return; }
      if (Math.abs(along) < Math.abs(across) * 1.3) return;
      pointer.locked = true;
      suppressClick = true;
      if (event.isTrusted) surface.setPointerCapture(pointer.id);
    }
    const elapsed = Math.max(8, event.timeStamp - lastTime);
    if (along !== distance) {
      velocity = (along - distance) / elapsed;
      lastTime = event.timeStamp;
      distance = along;
    }
    event.preventDefault();
    handlers.move(distance, first, pointer.axis);
  }

  function up(event: PointerEvent): void {
    if (event.pointerId !== tracking?.id) return;
    if (tracking.locked) {
      const along = (tracking.axis === "x" ? event.clientX : event.clientY) - tracking.start;
      if (along !== distance) move(event);
    }
    finish(true, event.timeStamp);
  }
  function cancel(event: PointerEvent): void {
    if (event.pointerId === tracking?.id) abort();
  }
  function lost(event: PointerEvent): void {
    // Touch devices first give the child implicit capture. Its loss bubbles here
    // when we take capture on the surface and must not cancel that new owner.
    if (event.target === surface) cancel(event);
  }
  function click(event: MouseEvent): void {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  surface.addEventListener("pointerdown", down);
  surface.addEventListener("lostpointercapture", lost);
  surface.addEventListener("click", click, true);
  return {
    stop,
    destroy() {
      stop();
      surface.removeEventListener("pointerdown", down);
      surface.removeEventListener("lostpointercapture", lost);
      surface.removeEventListener("click", click, true);
    },
  };
}

// A cold font decode or GPU paint can take longer than the entire slide.
// Follow the CSS path without spending it on frames that weren't presented.
export function paceEntrance(surface: HTMLDialogElement, camera?: Element | null) {
  const slides = surface.getAnimations().filter(a => a instanceof CSSTransition &&
    ["translate", "transform", "opacity"].includes(a.transitionProperty));
  if (!slides.length) return;
  if (camera) slides.push(...camera.getAnimations().filter(a =>
    a instanceof CSSTransition && a.transitionProperty === "translate"));
  // Don't take the clock away from CSS until the first frame arrives.
  // A suspended frame loop must not leave the controls off screen.
  requestAnimationFrame(start => {
    const travel = slides.filter(a => a.playState === "running").map(animation => {
      animation.pause();
      animation.currentTime = 0;
      return { animation, end: Number(animation.effect!.getComputedTiming().endTime) };
    });
    if (!travel.length) return;
    // Brief hitches should not eat the entrance. If rendering stalls for
    // several whole trips, land the rail and its camera together on resume.
    const deadline = start + 3 * Math.max(...travel.map(t => t.end));
    let elapsed = 0, last = start;
    function frame(now: number) {
      elapsed += Math.min(now - last, 1000 / 30);
      last = now;
      let moving = false;
      for (const { animation, end } of travel) {
        // Closing cancels the old transition. Its replacement belongs to CSS.
        if (animation.playState !== "paused") continue;
        if (elapsed >= end || now >= deadline) animation.finish();
        else { animation.currentTime = elapsed; moving = true; }
      }
      if (moving) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

export function watchMotion(doc: Document, changed: () => void) {
  const media = doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)");
  const quiet = () => doc.hidden || media?.matches === true || doc.documentElement.dataset.motion === "reduced";
  const observer = new MutationObserver(changed);
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  media?.addEventListener("change", changed);
  doc.addEventListener("visibilitychange", changed);
  return {
    quiet,
    destroy() {
      observer.disconnect();
      media?.removeEventListener("change", changed);
      doc.removeEventListener("visibilitychange", changed);
    },
  };
}
