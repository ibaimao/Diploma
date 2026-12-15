const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

export function positionCoach(
  tip: HTMLElement,
  ring: HTMLElement,
  anchor: HTMLElement | null,
  dialog?: HTMLDialogElement,
) {
  const viewport = window.visualViewport;
  let frame = 0;
  let reveal = true;
  const place = () => {
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const right = left + width,
      bottom = top + height;
    const pad = 10,
      gap = 15;
    tip.style.maxHeight = Math.floor(height * 0.46) + "px";
    const w = tip.offsetWidth,
      h = tip.offsetHeight;
    const compact = dialog && width < dialog.offsetWidth + 2 * (w + gap + pad);
    if (dialog) {
      // Reserve a strip outside native dialogs on phones. Inputs retain
      // their own scrollbar even while the on-screen keyboard is open.
      dialog.style.setProperty(
        "--coach-inset",
        top + (compact ? h + gap : pad) + "px",
      );
      dialog.style.setProperty(
        "--coach-height",
        Math.max(80, height - (compact ? h + gap : pad) - pad) + "px",
      );
      dialog.classList.add("coached-dialog");
    }
    if (reveal) {
      anchor?.scrollIntoView?.({
        block: "nearest",
        inline: "nearest",
        behavior: "instant",
      });
      reveal = false;
    }
    let x = left + (width - w) / 2,
      y = top + pad;
    const r = anchor?.getBoundingClientRect();
    ring.hidden = !r || !r.height || !r.width;
    if (r && r.height && r.width) {
      const a = dialog?.getBoundingClientRect() ?? r;
      const x1 = clamp(r.left - 4, left + 2, right - 2),
        x2 = clamp(r.right + 4, left + 2, right - 2);
      const y1 = clamp(r.top - 4, top + 2, bottom - 2),
        y2 = clamp(r.bottom + 4, top + 2, bottom - 2);
      Object.assign(ring.style, {
        left: x1 + "px",
        top: y1 + "px",
        width: Math.max(0, x2 - x1) + "px",
        height: Math.max(0, y2 - y1) + "px",
      });
      if (!compact) {
        const toRight = right - a.right >= w + gap + pad;
        const toLeft = a.left - left >= w + gap + pad;
        if (toRight || toLeft) {
          x = toRight ? a.right + gap : a.left - gap - w;
          y = r.top + (r.height - h) / 2;
        } else {
          x = r.left + (r.width - w) / 2;
          const above = r.top - top,
            below = bottom - r.bottom;
          y = above > below ? r.top - gap - h : r.bottom + gap;
          if (Math.max(above, below) < h + gap + pad) {
            tip.style.maxHeight =
              Math.max(70, Math.max(above, below) - gap - pad) + "px";
            y = above > below ? top + pad : r.bottom + gap;
          }
        }
      }
    }
    // A drag needs the whole week as a drop target. Leave both the
    // calendar and the highlighted chip accessible while moving.
    const calendar = anchor
      ?.closest(".calendar-paper")
      ?.getBoundingClientRect();
    if (
      calendar &&
      !dialog &&
      ["drag", "week", "day-open"].includes(tip.dataset.step ?? "")
    ) {
      if (right - calendar.right >= w + pad + gap) x = calendar.right + gap;
      else if (calendar.top - top >= h + gap + pad) y = calendar.top - gap - h;
    }
    // Keep alternative products, prices and category buttons usable too.
    if (
      !dialog &&
      anchor?.closest(".shop") &&
      ["try", "buy", "owned", "remove"].includes(tip.dataset.step ?? "")
    ) {
      const shop = anchor.closest(".shop")!.getBoundingClientRect();
      if (shop.top - top > h + gap + pad) y = shop.top - gap - h;
      else if (right - shop.right >= w + pad + gap) x = shop.right + gap;
    }
    if (
      !dialog &&
      tip.dataset.step === "cancel" &&
      r &&
      r.top - top > h + gap + pad
    ) {
      x = r.left + (r.width - w) / 2;
      y = r.top - gap - h;
    }
    tip.style.left = clamp(x, left + pad, right - w - pad) + "px";
    tip.style.top = clamp(y, top + pad, bottom - tip.offsetHeight - pad) + "px";
    tip.style.visibility = "visible";
  };
  const measure = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(place);
  };
  const resize = () => {
    reveal = true;
    measure();
  };
  const observer = new ResizeObserver(measure);
  observer.observe(tip);
  if (anchor) observer.observe(anchor);
  if (dialog) observer.observe(dialog);
  tip.scrollTop = 0;
  place();
  document.addEventListener("scroll", measure, true);
  window.addEventListener("resize", resize);
  viewport?.addEventListener("resize", resize);
  viewport?.addEventListener("scroll", measure);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener("scroll", measure, true);
    window.removeEventListener("resize", resize);
    viewport?.removeEventListener("resize", resize);
    viewport?.removeEventListener("scroll", measure);
    if (dialog) {
      dialog.classList.remove("coached-dialog");
      dialog.style.removeProperty("--coach-inset");
      dialog.style.removeProperty("--coach-height");
    }
  };
}
