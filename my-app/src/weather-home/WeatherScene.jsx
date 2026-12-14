import { useEffect, useRef, useState } from "react";
import { Sun, CloudRain, Snowflake, Pause, Play } from "lucide-react";
import valley from "./assets/valley.webp";

const modes = [
  ["sun", "Солнце", Sun],
  ["rain", "Дождь", CloudRain],
  ["snow", "Снег", Snowflake],
];
const WEATHER_INTERVAL_MS = 4_000;

export default function WeatherScene() {
  const [modeIndex, setModeIndex] = useState(0);
  const [weather] = modes[modeIndex];
  const [paused, setPaused] = useState(
    () =>
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const canvas = useRef(null);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setPaused(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    if (paused) return;

    let timer;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry.isIntersecting) {
        timer = setTimeout(
          () => setModeIndex((modeIndex + 1) % modes.length),
          WEATHER_INTERVAL_MS,
        );
      }
    });
    observer.observe(canvas.current);

    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [modeIndex, paused]);

  useEffect(() => {
    let disposed = false,
      stop;
    if (paused && weather === "sun") return;
    import("./atmosphere.js")
      .then(({ animate }) => {
        if (!disposed) stop = animate(canvas.current, weather, paused);
      })
      .catch(() => {});
    return () => {
      disposed = true;
      stop?.();
    };
  }, [weather, paused]);
  return (
    <>
      <div className="wh-scene" data-weather={weather} aria-hidden="true">
        <img src={valley} alt="" decoding="async" fetchPriority="high" />
        <canvas ref={canvas} />
      </div>
      <div
        className="wh-controls"
        role="group"
        aria-label="Погода на иллюстрации"
      >
        {modes.map(([id, label, Icon], index) => (
          <button
            type="button"
            key={id}
            title={label}
            aria-label={label}
            aria-pressed={weather === id}
            onClick={() => setModeIndex(index)}
          >
            <Icon />
          </button>
        ))}
        <span />
        <button
          type="button"
          aria-label={paused ? "Включить анимацию" : "Приостановить анимацию"}
          title={paused ? "Включить анимацию" : "Приостановить анимацию"}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play size={18} /> : <Pause size={18} />}
        </button>
      </div>
    </>
  );
}
