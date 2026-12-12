import { useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  ArrowRight,
  Map,
  Layers,
  MapPin,
  Bell,
  Plus,
  Menu,
  X,
} from "lucide-react";
import "@fontsource-variable/manrope";
import WeatherScene from "./WeatherScene.jsx";
import logo from "./assets/logo.png";
import "./WeatherHome.css";

const links = [
  ["features", "Возможности"],
  ["layers", "Слои карты"],
  ["help", "Вопросы и ответы"],
];
const features = [
  [
    Layers,
    "Интерактивная карта",
    "Рассмотрите температуру и осадки по регионам или приблизьте нужный район.",
  ],
  [
    MapPin,
    "Прогноз по городам",
    "Найдите город по названию и посмотрите, как изменится погода в течение дня.",
  ],
  [
    Bell,
    "Предупреждения",
    "Получайте предупреждения о сильном дожде и порывах ветра в сохранённых городах.",
  ],
];
const questions = [
  [
    "Как найти свой город?",
    "Откройте карту, введите название в поле «Найти город» и выберите подходящий вариант. Чтобы перейти к текущему местоположению, нажмите значок прицела и разрешите доступ к геопозиции.",
  ],
  [
    "Как посмотреть погоду на другое время?",
    "Передвиньте ползунок внизу карты или используйте стрелки рядом с датой. Цветной слой обновится для выбранного времени.",
  ],
  [
    "Как читать цвета на карте?",
    "Под переключателем слоёв есть шкала с единицами измерения. Сравните цвет участка карты с этой шкалой. У каждого слоя свои значения.",
  ],
  [
    "Погода на главной странице настоящая?",
    "Нет. Пейзаж с метеостанцией — иллюстрация. Солнце, дождь и снег можно переключать вручную. Для прогноза откройте карту.",
  ],
];
function Brand() {
  return (
    <a className="wh-brand" href="#home">
      <img src={logo} width="43" height="43" alt="" />
      Погодная карта
    </a>
  );
}
function Header({ mapHref }) {
  const [open, setOpen] = useState(false);
  return (
    <header
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <Brand />
      <nav id="wh-navigation" data-open={open}>
        {links.map(([id, name]) => (
          <a key={id} href={"#" + id} onClick={() => setOpen(false)}>
            {name}
          </a>
        ))}
      </nav>
      <a className="wh-outline" href={mapHref}>
        Открыть карту <ArrowUpRight size={19} />
      </a>
      <button
        type="button"
        className="wh-menu"
        aria-label={open ? "Закрыть меню" : "Открыть меню"}
        aria-expanded={open}
        aria-controls="wh-navigation"
        onClick={() => setOpen(!open)}
      >
        {open ? <X /> : <Menu />}
      </button>
    </header>
  );
}
export default function WeatherHome({ mapHref = "/map" }) {
  return (
    <div className="wh" id="home">
      <main>
        <div className="wh-hero">
          <Header mapHref={mapHref} />
          <div className="wh-intro">
            <div className="wh-label">Система мониторинга погоды</div>
            <h1>
              Вся погода
              <br />
              на одной карте
            </h1>
            <p>
              Следите за движением осадков, смотрите прогнозы по городам и
              получайте предупреждения о непогоде.
            </p>
            <a className="wh-action" href={mapHref}>
              <Map size={23} />
              Открыть карту
              <ArrowRight size={22} />
            </a>
          </div>
          <a className="wh-down" href="#features">
            <ArrowDown size={20} />
            Листайте вниз
          </a>
          <WeatherScene />
        </div>
        <div className="wh-info">
          <section id="features">
            <h2>Возможности сервиса</h2>
            <div className="wh-columns">
              {features.map(([Icon, title, text]) => (
                <article key={title}>
                  <Icon size={32} />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </section>
          <section id="layers">
            <h2>Слои карты</h2>
            <p>
              Переключайте слои на нижней панели карты, чтобы рассмотреть одно
              погодное явление за раз.
            </p>
            <div className="wh-layers">
              {[
                "Температура",
                "Ветер",
                "Влажность",
                "Давление",
                "Облачность",
                "Осадки",
              ].map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
            <a href={mapHref}>
              Открыть карту <ArrowUpRight />
            </a>
          </section>
          <section id="help">
            <h2>Вопросы и ответы</h2>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </section>
          <footer>
            <Brand />
            <a href={mapHref}>
              Открыть карту <ArrowUpRight />
            </a>
          </footer>
        </div>
      </main>
    </div>
  );
}
