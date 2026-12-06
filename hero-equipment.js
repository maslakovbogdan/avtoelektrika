import "./catalog-emikon.js?v=489da5965f";
import "./catalog-forest-units.js?v=befc81f328";
import "./catalog-logmate.js?v=d5fbf56215";
import "./catalog-road-instruments.js?v=fa5e932e2c";
import "./catalog-road-controls.js?v=d3e6b3d3c9";

function equipment(brand, model, title, kind, description, view, photo) {
  const [yaw,pitch,roll,lightX] = view;
  return {brand, model, title, kind, heroView:{yaw,pitch,roll,lightX}, photo,
    ariaLabel:brand+" "+title+". "+description};
}

export const heroModels = [
  equipment("Epec","3724 Control Unit","3724","Контроллер",
    "Литой корпус и четыре разъёма на лицевой панели.",[.48,.29,.48,.36]),
  equipment("ЭМИКОН","ЭК-2000","ЭК-2000","Модули управления",
    "Пять печатных плат расходятся веером. Под платами видны кабели.",[-.07,.065,0,-.43],
    "mining/emicon-ek2000-boards.webp"),
  equipment("Mitron","motomit IT · MCKC","motomit IT · MCKC","Модуль кнопок",
    "Вертикальный блок с четырьмя клеммными колодками и маркировкой на лицевой панели.",[-.25,.13,-.035,-.44],
    "forestry/mitron-mckc-studio.webp"),
  equipment("Log Max","LHM · Log Mate 510","LHM · Log Mate 510","Модуль харвестерной головки",
    "Узкий высокий корпус с рядом круглых боковых разъёмов.",[.54,.15,-.09,.34],
    "forestry/logmate-lhm-legend.webp"),
  equipment("Danfoss","MC024-120","MC024-120","Контроллер",
    "Две колодки спереди и П-образная монтажная рама сверху.",[-.49,.62,-.045,-.38]),
  {
    ...equipment("Радиоавтоматика","ПЦУ-ГГУ-3.01","ПЦУ-ГГУ-3.01","Пульт управления",
      "Лицевая панель с погашенным табло и кнопками. Видна верхняя грань.",[.27,.32,.025,.32],
      "roads/radioavt-pcu-front.webp"),
    displayOff: true
  }
];

await Promise.all(heroModels.filter(item => item.photo).map(async item => {
  const image = new Image();
  image.src = new URL("./img/catalog/"+item.photo, import.meta.url).href;
  try {
    await image.decode();
    item.photoSource = image;
  } catch {
    // The solid geometry remains available when a printed face cannot be loaded.
  }
}));
