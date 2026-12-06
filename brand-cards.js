(() => {
  const pointer = matchMedia("(any-hover: hover) and (prefers-reduced-motion: no-preference)");
  let active;
  let frame;
  let point;
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!active) return;
    if (active.classList.contains("brand-card")) {
      for (const key of ["--mx", "--my", "--rx", "--ry"]) active.style.removeProperty(key);
    }
    active = null;
  }
  function draw() {
    frame = 0;
    const rect = active.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (point.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (point.clientY - rect.top) / rect.height));
    active.style.setProperty("--mx", x * 100 + "%");
    active.style.setProperty("--my", y * 100 + "%");
    if (active.classList.contains("brand-card")) {
      active.style.setProperty("--rx", (0.5 - y) * 5 + "deg");
      active.style.setProperty("--ry", (x - 0.5) * 6 + "deg");
    }
  }
  document.addEventListener("pointermove", event => {
    if (!pointer.matches || event.pointerType === "touch") return;
    const card = event.target.closest(".brand-card, .utility-card");
    if (card !== active) reset();
    if (!card) return;
    active = card;
    point = event;
    if (!frame) frame = requestAnimationFrame(draw);
  }, { passive: true });
  document.addEventListener("pointerout", event => {
    if (active && !active.contains(event.relatedTarget)) reset();
  });
  pointer.addEventListener("change", reset);
  window.addEventListener("blur", reset);
})();
