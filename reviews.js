(() => {
  const section = document.getElementById("otzyvy");
  const pin = section.querySelector(".testimonials__pin");
  const cards = [...section.querySelectorAll(".review")];
  const animated = matchMedia("(min-height: 540px) and (prefers-reduced-motion: no-preference)");
  if (cards.length < 2) return;

  const last = cards.length - 1;
  const clamp = value => Math.max(0, Math.min(1, value));
  let travel = 0;
  let stride = 0;
  let previousProgress;
  let frame = 0;

  function render() {
    frame = 0;
    if (!travel) return;
    const progress = clamp(-section.getBoundingClientRect().top / travel);
    if (previousProgress === progress) return;
    previousProgress = progress;
    const cursor = progress * last;

    for (const [i, card] of cards.entries()) {
      const distance = i - cursor;
      const edge = clamp(Math.abs(distance) / 1.65);
      const y = distance * stride;
      const scale = 1 - edge * .12;
      card.style.transform = `translateY(${y.toFixed(2)}px) scale(${scale.toFixed(4)})`;
      card.style.opacity = (1 - edge).toFixed(3);
    }
  }

  function schedule() {
    if (travel && !frame) frame = requestAnimationFrame(render);
  }

  function measure() {
    section.toggleAttribute("data-animated", animated.matches);
    if (animated.matches) {
      section.style.setProperty("--review-travel", `${last * 38}svh`);
      stride = Math.max(...cards.map(card => card.offsetHeight)) + 24;
      travel = section.offsetHeight - pin.offsetHeight;
      previousProgress = undefined;
      render();
    } else {
      travel = 0;
      for (const card of cards) {
        card.style.removeProperty("transform");
        card.style.removeProperty("opacity");
      }
    }
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", measure);
  window.addEventListener("pageshow", measure);
  animated.addEventListener("change", measure);
  document.fonts.ready.then(measure);
  measure();
})();
