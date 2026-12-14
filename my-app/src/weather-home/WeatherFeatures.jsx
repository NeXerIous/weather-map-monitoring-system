import { useEffect, useRef } from "react";
import { Bell } from "lucide-react";
import mapPreview from "./assets/feature-map.webp";
import "./WeatherFeatures.css";

const exampleHours = [
  { time: "16:00", icon: "rainy-4", weather: "Дождь", temperature: "+2°" },
  { time: "17:00", icon: "cloudy", weather: "Облачно", temperature: "+1°" },
  { time: "18:00", icon: "cloudy-day-2", weather: "Переменная облачность", temperature: "+1°" },
];

export default function WeatherFeatures() {
  const section = useRef(null);

  useEffect(() => {
    if (!window.IntersectionObserver || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.dataset.reveal = "visible";
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.1 });

    for (const item of section.current.querySelectorAll("[data-reveal]")) {
      if (item.getBoundingClientRect().top < window.innerHeight) continue;
      item.dataset.reveal = "waiting";
      observer.observe(item);
    }

    return () => observer.disconnect();
  }, []);

  return (
    <section className="wh-features" id="features" ref={section} aria-labelledby="wh-features-title">
      <div className="wh-feature-intro" data-reveal="">
        <h2 id="wh-features-title">Когда лучше выйти из дома?</h2>
        <p>Прогулка вечером, дорога на работу или поездка за город. Иногда весь план зависит от одного дождливого часа.</p>
      </div>

      <article className="wh-feature wh-feature-map" data-reveal="">
        <div className="wh-feature-copy">
          <h3>Оглядитесь перед дорогой</h3>
          <p>Откройте карту, чтобы увидеть погоду в целом регионе. Приблизьте свой район и пролистайте часы, чтобы понять, чего ждать по пути.</p>
        </div>
        <figure>
          <img
            src={mapPreview}
            alt="Карта температуры в окрестностях Минска"
            width={912}
            height={520}
            loading="lazy"
            decoding="async"
          />
          <figcaption>
            <div className="wh-map-sample">
              <strong>Минск · −2,7 °C</strong>
              <span>2 декабря, 19:00 · архив</span>
            </div>
            <div className="wh-map-credit">
              <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
              {" · "}<a href="https://openfreemap.org/">OpenFreeMap</a>
              {" · "}<a href="https://openmaptiles.org/">© OpenMapTiles</a>
              {" · "}<a href="https://opendata.dwd.de/weather/nwp/icon-eu/grib/00/t/">DWD</a>
            </div>
          </figcaption>
        </figure>
      </article>

      <div className="wh-feature-pair">
        <article className="wh-feature wh-feature-forecast" data-reveal="">
          <div className="wh-feature-copy">
            <h3>Выберите час для прогулки</h3>
            <p>Найдите свой город и посмотрите, когда дождь стихнет. Может быть, сегодня достаточно выйти чуть позже.</p>
          </div>
          <figure className="wh-feature-example">
            <figcaption>Пример почасового прогноза · Минск</figcaption>
            <ul className="wh-hour-sample">
              {exampleHours.map(({ time, icon, weather, temperature }) => (
                <li key={time}>
                  <time>{time}</time>
                  <img src={`${import.meta.env.BASE_URL}weather/static/${icon}.svg`} alt={weather} width={38} height={38} loading="lazy" />
                  <strong>{temperature}</strong>
                </li>
              ))}
            </ul>
          </figure>
        </article>

        <article className="wh-feature wh-feature-alert" data-reveal="">
          <div className="wh-feature-copy">
            <h3>Узнайте о непогоде заранее</h3>
            <p>Сохраните город и включите алерты. Когда в прогнозе сильный дождь или порывы ветра, на сайте появится предупреждение.</p>
          </div>
          <figure className="wh-feature-example">
            <figcaption>Пример погодного уведомления</figcaption>
            <div className="wh-alert-sample">
              <span className="wh-alert-icon"><Bell size={22} aria-hidden="true" /></span>
              <div>
                <strong>Сильный дождь</strong>
                <span>Минск · завтра к 9:00</span>
              </div>
            </div>
          </figure>
        </article>
      </div>
    </section>
  );
}
