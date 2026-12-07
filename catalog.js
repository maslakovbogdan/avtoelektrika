(() => {
  const dialog = document.getElementById("industry-detail");
  const grid = dialog.querySelector(".brand-card-grid");
  const stage = dialog.querySelector(".mining-showcase");
  const canvas = stage.querySelector("canvas");
  const fallback = stage.querySelector(".mining-fallback");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 760px)");
  const catalog = window.industryCatalog.mining;
  const brandKeys = {
    "Epec": "epec", "Metso": "metso", "TANA": "tana", "Siemens": "siemens",
    "РЕГЛАБ": "reglab", "Allen-Bradley": "allen-bradley", "ОВЕН": "owen", "ЭМИКОН": "emicon"
  };

  let selection = [];
  let slide = 0;
  let renderer, loading;
  let instrumentDemo;

  function display(index, transition) {
    slide = ((index % selection.length) + selection.length) % selection.length;
    const item = selection[slide];
    canvas.setAttribute("aria-label", "3D-модель " + item.brand + " " + item.model + ". Стрелки поворачивают прибор.");
    fallback.src = item.image;
    fallback.alt = item.imageAlt;
    renderer?.show(item, transition);
  }

  function onRevolution(turns, flick) {
    if (dialog.open && selection.length > 1) display(slide + turns, { keepTurn: true, flick });
  }

  function selectBrand(brand) {
    selection = catalog.filter(item => item.brand === brand);
    for (const card of grid.children) card.setAttribute("aria-pressed", String(card.dataset.brand === brandKeys[brand]));
    display(0);
  }

  for (const [brand, key] of Object.entries(brandKeys)) {
    if (!catalog.some(item => item.brand === brand)) continue;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "brand-card";
    card.dataset.brand = key;
    card.setAttribute("aria-controls", stage.id);
    card.innerHTML = '<span class="brand-card-mark" aria-hidden="true"><span class="brand-mark-glow"></span></span><span class="brand-card-name"></span>';
    card.querySelector(".brand-card-name").textContent = brand;
    card.addEventListener("click", () => {
      if (brand !== selection[0]?.brand) selectBrand(brand);
      else display(slide + 1);
      if (narrow.matches) {
        stage.scrollIntoView({block: "start", behavior: motion.matches ? "instant" : "smooth"});
      }
    });
    grid.append(card);
  }

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    renderer?.stop();
  });

  window.showIndustryCatalog = async key => {
    if (key !== "mining") return;
    instrumentDemo ??= import("./instrument-demo.js?v=2f76191737")
      .then(({mountInstrumentDemo}) => mountInstrumentDemo(dialog.querySelector(".instrument-surface")))
      .catch(error => {
        instrumentDemo = null;
        console.warn("FINTEC: не удалось загрузить приборы", error);
      });
    dialog.classList.add("mining-open");
    if (selection.length) display(slide);
    else selectBrand("Epec");
    if (renderer) return;
    loading ??= Promise.all([
      import("./mining-surface.js?v=853f70abf0"),
      import("./catalog-owen.js?v=ee839743ca"),
      import("./catalog-rockwell.js?v=7db10586ca"),
      import("./catalog-emikon.js?v=489da5965f")
    ]).then(([surface]) => surface.mountSurface(canvas, {mode: "industry", onRevolution})).catch(() => null);
    renderer = await loading;
    stage.classList.toggle("has-surface", Boolean(renderer));
    if (dialog.open) renderer?.show(selection[slide]);
  };
})();
