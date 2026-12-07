(() => {
  const selector = document.querySelector(".ft-selector");
  const dialog = document.getElementById("industry-detail");
  const opener = selector.querySelector("[data-industry=mining]");
  const plate = document.querySelector(".ft-plate");

  let revealed = selector.open;
  const summary = selector.querySelector("summary");
  summary.addEventListener("click", () => { revealed = true; });
  const revealOnScroll = () => {
    if (revealed || window.scrollY < 40) return;
    if (summary.getBoundingClientRect().top < window.innerHeight * .74) {
      revealIndustries();
      window.removeEventListener("scroll", revealOnScroll);
    }
  };
  window.addEventListener("scroll", revealOnScroll, { passive: true });

  function revealIndustries() {
    revealed = true;
    selector.open = true;
  }
  document.addEventListener("fintec:before-anchor", event => {
    if (event.detail.id === "uslugi") revealIndustries();
  });
  if (location.hash === "#uslugi") revealIndustries();
  window.addEventListener("hashchange", () => {
    if (location.hash === "#uslugi") revealIndustries();
  });

  opener.addEventListener("click", () => {
    dialog.querySelector("#detail-heading").textContent = opener.textContent.trim();
    dialog.querySelector(".detail-emblem").src = "icons/industry-mining.svg";
    dialog.showModal();
    window.showIndustryCatalog("mining");
    const equipment = dialog.querySelector(".mining-equipment");
    dialog.scrollTo({ top: equipment.offsetTop, behavior: "instant" });
  });
  dialog.querySelector(".detail-close").addEventListener("click", () => dialog.close());

  // block animatii
  async function showHeroModels() {
    const canvas = plate.querySelector("canvas");
    const [{ mountSurface }, { heroModels }] = await Promise.all([
      import("./mining-surface.js?v=853f70abf0"),
      import("./hero-equipment.js?v=0dbcce031d")
    ]);
    const renderer = mountSurface(canvas, { mode: "scatter", anchor: plate });
    if (!renderer) return;
    renderer.showSequence(heroModels, item => {
      canvas.setAttribute("aria-label", item.ariaLabel);
    });
    plate.classList.add("has-model");
  }
  showHeroModels().catch(error => console.warn("FINTEC: статичный вид контроллера", error));
})();
