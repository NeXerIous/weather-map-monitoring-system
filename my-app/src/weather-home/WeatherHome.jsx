import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Plus,
  Menu,
  X,
} from "lucide-react";
import "@fontsource-variable/manrope";
import WeatherScene from "./WeatherScene.jsx";
import WeatherFeatures from "./WeatherFeatures.jsx";
import logo from "./assets/logo.png";
import "./WeatherHome.css";

const links = [
  ["#features", "Возможности"],
  ["#help", "Вопросы и ответы"],
];
const questions = [
  {
    question: "Откуда берётся прогноз?",
    answer: "Погоду по городам и большую часть данных для карты берём из Open-Meteo. Для температуры на карте Европы также используем модель ICON-EU Немецкой метеослужбы.",
    sources: [
      ["Open-Meteo", "https://open-meteo.com/en/docs"],
      ["Данные ICON-EU", "https://opendata.dwd.de/weather/nwp/icon-eu/grib/00/t/"],
    ],
  },
  {
    question: "Откуда берётся сама карта?",
    answer: "Дороги, реки и названия городов берутся из открытых данных OpenStreetMap. Подложку для сайта предоставляет OpenFreeMap. Поверх неё мы рисуем погоду.",
    sources: [
      ["OpenStreetMap", "https://www.openstreetmap.org/copyright"],
      ["OpenFreeMap", "https://openfreemap.org/"],
    ],
  },
  {
    question: "Почему на карте и в карточке города разные температуры?",
    answer: "Карта показывает прогноз на час, который выбран внизу. В карточке отдельно показана текущая погода от Open-Meteo. Для карты Европы и прогноза в городе также могут использоваться разные модели.",
  },
  {
    question: "Когда появляются погодные уведомления?",
    answer: "Войдите, сохраните город и включите для него алерты. Если прогноз обещает сильный дождь или порывы ветра, предупреждение появится на сайте в панели алертов.",
  },
  {
    question: "Нужно ли регистрироваться?",
    answer: "Карту и прогнозы можно смотреть сразу. Аккаунт пригодится, чтобы сохранять города и получать для них алерты. Для регистрации нужно подтвердить почту кодом из письма.",
  },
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
      <nav id="wh-navigation" aria-label="Навигация по сайту" data-open={open}>
        {links.map(([href, name]) => (
          <a key={href} href={href} onClick={() => setOpen(false)}>
            {name}
          </a>
        ))}
        <a href={mapHref}>Карта</a>
      </nav>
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
            <a className="wh-map-link" href={mapHref}>
              Перейти к карте <ArrowRight size={20} aria-hidden="true" />
            </a>
          </div>
          <a className="wh-down" href="#features">
            <ArrowDown size={20} />
            Как это работает
          </a>
          <WeatherScene />
        </div>
        <WeatherFeatures />
        <div className="wh-info">
          <section className="wh-faq" id="help" aria-labelledby="wh-faq-title">
            <h2 id="wh-faq-title">Вопросы и ответы</h2>
            <div>
              {questions.map(({ question, answer, sources }) => (
                <details key={question}>
                  <summary>
                    {question}
                    <Plus width={20} height={20} aria-hidden="true" />
                  </summary>
                  <p>{answer}</p>
                  {sources && (
                    <p className="wh-faq-sources">
                      {sources.map(([name, href]) => <a key={href} href={href}>{name}</a>)}
                    </p>
                  )}
                </details>
              ))}
            </div>
          </section>
          <footer>
            <Brand />
          </footer>
        </div>
      </main>
    </div>
  );
}
