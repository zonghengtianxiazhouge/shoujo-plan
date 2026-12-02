import { trackAxisDrag, watchMotion } from "./navigation-gesture.ts";

interface Item { id: string; node: HTMLButtonElement }
interface Box { x: number; y: number; width: number; height: number }
interface Stop { id: string; box: Box; center: number }

export interface LiquidNavigation {
  /** Synchronize after the owner has updated selection or changed the navigation layout. */
  sync(animate?: boolean): void;
  preview(from: string, to: string, progress: number): void;
  destroy(): void;
}

function between(a: Box, b: Box, progress: number): Box {
  const mix = (start: number, end: number) => start + (end - start) * progress;
  const x = mix(a.x, b.x), y = mix(a.y, b.y);
  const width = mix(a.width, b.width), height = mix(a.height, b.height);
  const dx = (b.x + b.width / 2) - (a.x + a.width / 2);
  const dy = (b.y + b.height / 2) - (a.y + a.height / 2);
  // Bow the leading and trailing edges in transit; both ends fit their buttons exactly.
  const bow = Math.sin(Math.PI * progress) * Math.min(13, Math.hypot(dx, dy) * .09);
  const dw = Math.abs(dx) >= Math.abs(dy) ? bow : -bow * .16;
  const dh = Math.abs(dx) >= Math.abs(dy) ? -bow * .16 : bow;
  return { x: x - dw / 2, y: y - dh / 2, width: width + dw, height: height + dh };
}

function frame(box: Box) {
  return { transform: "translate(" + box.x + "px," + box.y + "px)", width: box.width + "px", height: box.height + "px" };
}

function same(a: Box | undefined, b: Box): boolean {
  return !!a && Math.abs(a.x - b.x) < .1 && Math.abs(a.y - b.y) < .1 &&
    Math.abs(a.width - b.width) < .1 && Math.abs(a.height - b.height) < .1;
}

export function createLiquidNavigation(
  nav: HTMLElement, items: readonly Item[], selected: () => string, onSelect: (id: string) => void,
): LiquidNavigation {
  const doc = nav.ownerDocument;
  const indicator = doc.createElement("span");
  indicator.className = "liquid-indicator";
  indicator.setAttribute("aria-hidden", "true");
  indicator.hidden = true;
  nav.prepend(indicator);
  const buttons = new Map(items.map(item => [item.id, item.node]));
  let animation: Animation | undefined;
  let destination: Box | undefined;
  let previewing = false;
  let interrupted: { from: string; to: string; at: number; box: Box } | undefined;
  let drag: { origin: number; stops: Stop[]; size: "width" | "height" } | undefined;
  let destroyed = false;
  const motion = watchMotion(doc, () => {
    if (motion.quiet()) { gesture.stop(); drag = undefined; sync(false); }
  });

  // The indicator and the buttons share the scroll container's coordinate space.
  // Moving the strip to reveal a tab must never scroll the document or a reading page.
  function measure(node: HTMLElement): Box | undefined {
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const container = nav.getBoundingClientRect();
    return { x: rect.left - container.left - nav.clientLeft + nav.scrollLeft,
      y: rect.top - container.top - nav.clientTop + nav.scrollTop, width: rect.width, height: rect.height };
  }

  function layout() {
    const boxes = items.flatMap(({ id, node }) => {
      const box = measure(node);
      return box && !node.disabled ? [{ id, box }] : [];
    });
    const row = boxes.length > 0 && Math.max(...boxes.map(p => p.box.y)) < Math.min(...boxes.map(p => p.box.y + p.box.height));
    const column = boxes.length > 0 && Math.max(...boxes.map(p => p.box.x)) < Math.min(...boxes.map(p => p.box.x + p.box.width));
    const axis = row ? "x" : column ? "y" : "grid";
    nav.dataset.liquidAxis = axis;
    const overflow = axis === "x" ? nav.scrollWidth > nav.clientWidth + 1 : axis === "y" && nav.scrollHeight > nav.clientHeight + 1;
    nav.toggleAttribute("data-liquid-scroll", overflow);
    return { axis, boxes, overflow } as const;
  }

  function cancelAnimation(): void {
    if (!animation) return;
    animation.onfinish = null;
    animation.cancel();
    animation = undefined;
  }

  function draw(box: Box): void {
    indicator.hidden = false;
    Object.assign(indicator.style, frame(box));
  }

  function sync(animate = true): void {
    if (destroyed) return;
    if (drag) { gesture.stop(); drag = undefined; }
    interrupted = undefined;
    const { axis, boxes, overflow } = layout();
    const box = boxes.find(item => item.id === selected())?.box;
    indicator.removeAttribute("data-dragging");
    if (!box) {
      cancelAnimation();
      destination = undefined;
      previewing = false;
      indicator.hidden = true;
      return;
    }
    if (overflow && axis === "x") {
      if (box.x < nav.scrollLeft) nav.scrollLeft = box.x;
      else if (box.x + box.width > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = box.x + box.width - nav.clientWidth;
    }
    if (!previewing && animate && same(destination, box)) return;
    const start = !indicator.hidden && animate ? measure(indicator) : undefined;
    cancelAnimation();
    previewing = false;
    destination = box;
    draw(box);
    if (!start || same(start, box) || motion.quiet() || typeof indicator.animate !== "function") return;
    animation = indicator.animate([
      frame(start), { ...frame(between(start, box, .50)), offset: .50 }, frame(box),
    ], { duration: 420, easing: "cubic-bezier(.32,.72,0,1)" });
    animation.onfinish = cancelAnimation;
  }

  function preview(from: string, to: string, progress: number): void {
    if (destroyed) return;
    if (from === to) { if (previewing) sync(); return; }
    if (motion.quiet()) return;
    const a = buttons.get(from), b = buttons.get(to);
    const start = a && measure(a), end = b && measure(b);
    if (!start || !end) return;
    const at = Math.max(0, Math.min(1, progress));
    if (animation && at > 0 && at < 1) {
      const live = measure(indicator);
      if (live) interrupted = { from, to, at, box: live };
    }
    cancelAnimation();
    previewing = true;
    // A finger can take over while a click is moving the lens. Join the live
    // frame on either side so moving forward and backing out both stay continuous.
    if (interrupted?.from === from && interrupted.to === to) {
      const pivot = interrupted;
      draw(at < pivot.at ? between(start, pivot.box, at / pivot.at) : between(pivot.box, end, (at - pivot.at) / (1 - pivot.at)));
    } else {
      interrupted = undefined;
      draw(between(start, end, at));
    }
  }

  function dragPosition(stops: Stop[], at: number): Box {
    const right = stops.findIndex(stop => stop.center >= at);
    if (right === -1) return stops[stops.length - 1]!.box;
    if (right === 0) return stops[0]!.box;
    const a = stops[right - 1]!, b = stops[right]!;
    return between(a.box, b.box, (at - a.center) / (b.center - a.center));
  }

  const gesture = trackAxisDrag(nav, 4, {
    axis(event) {
      const active = buttons.get(selected());
      if (!(event.target instanceof Node) || !active?.contains(event.target)) return;
      const { axis, overflow } = layout();
      if (axis === "grid" || (event.pointerType === "touch" && overflow)) return;
      return axis;
    },
    move(distance, first, axis) {
      if (first) {
        const start = measure(indicator);
        const layoutNow = layout();
        if (!start || layoutNow.axis !== axis) { gesture.stop(); return; }
        const center = (box: Box) => axis === "x" ? box.x + box.width / 2 : box.y + box.height / 2;
        const stops = layoutNow.boxes.map(item => ({ ...item, center: center(item.box) })).sort((a, b) => a.center - b.center);
        drag = { origin: center(start), stops, size: axis === "x" ? "width" : "height" };
      }
      if (!drag || motion.quiet()) return;
      cancelAnimation();
      previewing = true;
      indicator.setAttribute("data-dragging", "");
      draw(dragPosition(drag.stops, drag.origin + distance));
    },
    finish(released, distance, velocity) {
      if (!drag) return;
      const { origin, stops, size } = drag;
      drag = undefined;
      if (released) {
        const at = origin + distance;
        // A quick flick can tip a choice near the gap. Aiming at the center of even
        // a wide tab must still select it when its neighbor has a very short label.
        const reach = dragPosition(stops, at)[size] / 4;
        const projected = at + Math.max(-reach, Math.min(reach, velocity * 160));
        const target = stops.reduce((best, stop) => Math.abs(stop.center - projected) < Math.abs(best.center - projected) ? stop : best);
        if (target.id !== selected()) onSelect(target.id);
      }
      sync();
    },
  });

  function resized(): void {
    if (destroyed || previewing) return;
    const node = buttons.get(selected());
    const box = node && measure(node);
    sync(!!box && same(destination, box));
  }
  const resize = typeof ResizeObserver === "function" ? new ResizeObserver(resized) : undefined;
  resize?.observe(nav);
  for (const { node } of items) resize?.observe(node);
  doc.defaultView?.addEventListener("resize", resized);
  sync(false);
  return {
    sync, preview,
    destroy() {
      destroyed = true;
      gesture.destroy();
      motion.destroy();
      resize?.disconnect();
      doc.defaultView?.removeEventListener("resize", resized);
      cancelAnimation();
      indicator.remove();
      delete nav.dataset.liquidAxis;
      nav.removeAttribute("data-liquid-scroll");
    },
  };
}
