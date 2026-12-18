import { trackAxisDrag, watchMotion } from "./navigation-gesture.ts";
import type { Axis } from "./navigation-gesture.ts";

interface Page {
  id: string;
  node: HTMLElement;
}

interface Slide {
  offsets: Map<HTMLElement, number>;
  distance: number;
  animations: Animation[];
}

export interface PageHost {
  readonly active: string;
  show(id: string): void;
  destroy(): void;
}

interface PageHostOptions {
  /** A parent that moves as a whole owns the transition between its leaves. */
  axis?: Axis | "none";
  swipe?: boolean;
  available?(id: string): boolean;
  onNavigate?(id: string): void;
  onPreview?(from: string, to: string, progress: number): void;
}

const controls = "a[href],button,input,textarea,select,label,summary,[contenteditable]:not([contenteditable=false]),[draggable=true],[role=tablist],nav,[data-no-swipe],audio[controls],video[controls]";

// A mouse press on a glyph starts normal text selection. The space to either side
// of the same line remains available for dragging, and touch retains long-press selection.
function hitsText(doc: Document, x: number, y: number): boolean {
  const caret = doc.caretPositionFromPoint?.(x, y);
  const range = caret ? doc.createRange() : doc.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode ?? range?.startContainer;
  if (!range || node?.nodeType !== Node.TEXT_NODE) return false;
  const offset = caret?.offset ?? range.startOffset;
  range.setStart(node, Math.max(0, offset - 1));
  range.setEnd(node, Math.min((node as Text).length, offset + 1));
  return Array.from(range.getClientRects()).some(rect => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom);
}

// Each page keeps its DOM. Offsets use fractions of its own width or height so
// both edges stay joined while the viewport resizes.
export function createPageHost(host: HTMLElement, pages: readonly Page[], initial: string, options: PageHostOptions = {}): PageHost {
  const order = pages.map((page, index) => ({ ...page, index }));
  const entries = new Map(order.map(page => [page.id, page]));
  const first = entries.get(initial);
  if (!first || entries.size !== pages.length) throw new Error("页面编号必须唯一，并包含初始页面");

  const available = (id: string) => options.available?.(id) ?? true;
  const doc = host.ownerDocument;
  const horizontal = options.axis === "x";
  const scroll = new Map<HTMLElement, number>();
  let current = first;
  let slide: Slide | undefined;
  let drag: { origin: Map<HTMLElement, number>; frame: Map<HTMLElement, number>; width: number; target: typeof current | undefined } | undefined;
  let destroyed = false;
  const motion = watchMotion(doc, () => { if (motion.quiet()) settle(); });
  const gesture = horizontal && options.swipe ? trackAxisDrag(host, 8, {
    axis(event) {
      if (doc.hidden || !(event.target instanceof Element) || event.target.closest(controls)) return;
      if (doc.getSelection()?.isCollapsed === false) return;
      if (event.pointerType === "mouse" && hitsText(doc, event.clientX, event.clientY)) return;
      // The native scrollbar can be a real pointer target on a non-overlay desktop.
      const rect = current.node.getBoundingClientRect();
      if (event.target === current.node && current.node.offsetWidth > current.node.clientWidth &&
        event.clientX >= rect.left + current.node.clientLeft + current.node.clientWidth) return;
      return "x";
    },
    move: moveDrag, finish: finishDrag,
  }) : undefined;

  function expose(visible: ReadonlySet<HTMLElement>): void {
    for (const { node } of pages) {
      const inactive = node !== current.node;
      // Folio leaves stay mounted. Their native scroll boxes keep their own
      // positions; reading then writing scrollTop between visibility changes
      // would lay out both the outgoing and the still-empty incoming page.
      if (options.axis === "none" && node.hidden === inactive && node.inert === inactive) continue;
      node.inert = inactive;
      if (inactive) node.setAttribute("aria-hidden", "true");
      else node.removeAttribute("aria-hidden");

      if (options.axis === "none") {
        node.hidden = inactive;
        continue;
      }
      if (visible.has(node)) {
        if (node.hidden) {
          node.hidden = false;
          const saved = scroll.get(node);
          if (saved !== undefined) node.scrollTop = saved;
        }
      } else if (!node.hidden) {
        scroll.set(node, node.scrollTop);
        node.hidden = true;
      }
    }
  }

  function cancelSlide(): void {
    for (const animation of slide?.animations ?? []) {
      animation.onfinish = null;
      animation.cancel();
    }
    slide = undefined;
  }

  function clearDrag(): void {
    gesture?.stop();
    if (!drag) return;
    for (const node of drag.frame.keys()) node.style.removeProperty("translate");
    drag = undefined;
  }

  function settle(): void {
    const wasDragging = !!drag;
    clearDrag();
    cancelSlide();
    expose(new Set([current.node]));
    if (wasDragging) options.onPreview?.(current.id, current.id, 0);
  }

  function visibleOffsets(includeCurrent = false): Map<HTMLElement, number> {
    if (drag) return new Map(drag.frame.size ? drag.frame : drag.origin);
    if (!slide) return new Map([[current.node, 0]]);
    const progress = slide.animations[0]?.effect?.getComputedTiming().progress ?? 0;
    const positions = new Map<HTMLElement, number>();
    for (const [node, start] of slide.offsets) {
      const position = start - slide.distance * progress;
      if ((position > -1 && position < 1) || (includeCurrent && node === current.node)) positions.set(node, position);
    }
    return positions;
  }

  function destination(positions: Map<HTMLElement, number>, next: typeof current): number {
    let offset = positions.get(next.node);
    if (offset === undefined) {
      offset = next.index > current.index ? Math.max(...positions.values()) + 1 : Math.min(...positions.values()) - 1;
      positions.set(next.node, offset);
    }
    return offset;
  }

  function transition(next: typeof current): void {
    const positions = visibleOffsets();
    const distance = destination(positions, next);
    clearDrag();
    cancelSlide();
    current = next;
    if (options.axis === "none" || Math.abs(distance) < 0.0001 || motion.quiet() || typeof host.animate !== "function") { settle(); return; }

    expose(new Set(positions.keys()));
    const animations: Animation[] = [];
    const duration = (horizontal ? 420 : 260) * Math.min(1, Math.abs(distance));
    const translate = (offset: number) => (horizontal ? "translateX(" : "translateY(") + offset * 100 + "%)";
    for (const [node, offset] of positions) {
      animations.push(node.animate([
        { transform: translate(offset) }, { transform: translate(offset - distance) },
      ], { duration, easing: horizontal ? "cubic-bezier(.32,.72,0,1)" : "cubic-bezier(.22,.72,.18,1)", fill: "both" }));
    }
    const movement = { offsets: positions, distance, animations };
    slide = movement;
    animations[0]!.onfinish = () => { if (slide === movement) settle(); };
  }

  function moveDrag(dx: number, starting: boolean): void {
    if (starting) {
      if (doc.getSelection()?.isCollapsed === false) { gesture?.stop(); return; }
      const origin = visibleOffsets(true);
      cancelSlide();
      drag = { origin, frame: new Map(), width: Math.max(1, host.clientWidth), target: undefined };
    }
    if (!drag) return;
    const step = -Math.sign(dx);
    let target = step === 0 ? undefined : order[current.index + step];
    while (target && !available(target.id)) target = order[target.index + step];
    const changed = starting || target !== drag.target;
    drag.target = dx === 0 ? undefined : target;
    if (motion.quiet()) return;
    const offsets = new Map(drag.origin);
    const offset = target ? destination(offsets, target) : 0;
    const shift = Math.sign(dx) * Math.min(Math.abs(dx / drag.width), Math.abs(offset));
    for (const node of drag.frame.keys()) if (!offsets.has(node)) node.style.removeProperty("translate");
    drag.frame = offsets;
    if (changed) expose(new Set(offsets.keys()));
    for (const [node, position] of offsets) {
      offsets.set(node, position + shift);
      node.style.translate = (position + shift) * 100 + "% 0";
    }
    options.onPreview?.(current.id, target?.id ?? current.id, target ? 1 - Math.min(1, Math.abs(offset + shift)) : 0);
  }

  function finishDrag(released: boolean, dx: number, velocity: number): void {
    if (!drag) return;
    const fling = Math.abs(dx) >= 24 && Math.sign(velocity) === Math.sign(dx) && Math.abs(velocity) >= 0.5;
    const target = released && (Math.abs(dx) >= drag.width * 0.25 || fling) ? drag.target : undefined;
    const next = target && available(target.id) ? target : undefined;
    if (motion.quiet()) {
      clearDrag();
      if (next) current = next;
      settle();
    } else {
      transition(next ?? current);
    }
    if (next) options.onNavigate?.(next.id);
    else options.onPreview?.(current.id, current.id, 0);
  }

  expose(new Set([current.node]));
  return {
    get active() { return current.id; },
    show(id) {
      const next = entries.get(id);
      if (!destroyed && next && available(next.id) && (next !== current || drag)) transition(next);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      settle();
      gesture?.destroy();
      motion.destroy();
    },
  };
}
