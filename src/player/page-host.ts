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

// Navigation behavior reference: Turing-Mirror/TRM-UI, PageHost.tsx at 44d6e48.
// Each existing page keeps its own DOM and scroll container. Offsets below are in page heights.
export function createPageHost(host: HTMLElement, pages: readonly Page[], initial: string): PageHost {
  const entries = new Map(pages.map((page, index) => [page.id, { ...page, index }]));
  const first = entries.get(initial);
  if (!first || entries.size !== pages.length) throw new Error("页面编号必须唯一，并包含初始页面");

  const doc = host.ownerDocument;
  const media = doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)");
  const scroll = new Map<HTMLElement, number>();
  let current = first;
  let slide: Slide | undefined;
  let destroyed = false;

  function expose(visible: ReadonlySet<HTMLElement>): void {
    for (const { node } of pages) {
      const active = node === current.node;
      node.inert = !active;
      if (active) node.removeAttribute("aria-hidden");
      else node.setAttribute("aria-hidden", "true");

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

  function settle(): void {
    cancelSlide();
    expose(new Set([current.node]));
  }

  function quiet(): boolean {
    return doc.hidden || media?.matches === true || doc.documentElement.dataset.motion === "reduced";
  }

  function settleIfQuiet(): void {
    if (slide && quiet()) settle();
  }

  function visibleOffsets(previous: HTMLElement): Map<HTMLElement, number> {
    if (!slide) return new Map([[previous, 0]]);
    const progress = slide.animations[0]?.effect?.getComputedTiming().progress ?? 0;
    const positions = new Map<HTMLElement, number>();
    for (const [node, start] of slide.offsets) {
      const position = start - slide.distance * progress;
      if (position > -1 && position < 1) positions.set(node, position);
    }
    return positions;
  }

  function show(id: string): void {
    const next = entries.get(id);
    if (destroyed || !next || next === current) return;
    const previous = current;
    current = next;
    if (quiet() || typeof host.animate !== "function") {
      settle();
      return;
    }

    // Preserve both visible edges on interruption. A newly requested page joins just outside
    // those edges, so even changing direction toward a third page keeps the current frame intact.
    const positions = visibleOffsets(previous.node);
    cancelSlide();
    let destination = positions.get(next.node);
    if (destination === undefined) {
      destination = next.index > previous.index
        ? Math.max(...positions.values()) + 1
        : Math.min(...positions.values()) - 1;
      positions.set(next.node, destination);
    }
    if (destination === 0) {
      settle();
      return;
    }

    expose(new Set(positions.keys()));
    const animations: Animation[] = [];
    const duration = 260 * Math.min(1, Math.abs(destination));
    for (const [node, offset] of positions) {
      animations.push(node.animate([
        { transform: `translateY(${offset * 100}%)` },
        { transform: `translateY(${(offset - destination) * 100}%)` },
      ], { duration, easing: "cubic-bezier(.22,.72,.18,1)", fill: "both" }));
    }
    const movement: Slide = { offsets: positions, distance: destination, animations };
    slide = movement;
    animations[0]!.onfinish = () => { if (slide === movement) settle(); };
  }

  expose(new Set([current.node]));
  const observer = new MutationObserver(settleIfQuiet);
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  media?.addEventListener("change", settleIfQuiet);
  doc.addEventListener("visibilitychange", settleIfQuiet);

  return {
    get active() { return current.id; },
    show,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      observer.disconnect();
      media?.removeEventListener("change", settleIfQuiet);
      doc.removeEventListener("visibilitychange", settleIfQuiet);
      settle();
    },
  };
}
