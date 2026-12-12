import { useEffect, useRef, useState } from "react";
import { Sun, CloudRain, Snowflake, Pause, Play } from "lucide-react";
import valley from "./assets/valley.webp";

const modes = [
  ["sun", "Солнце", Sun],
  ["rain", "Дождь", CloudRain],
  ["snow", "Снег", Snowflake],
];
export default function WeatherScene() {
  const [weather, setWeather] = useState("sun");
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
        {modes.map(([id, label, Icon]) => (
          <button
            type="button"
            key={id}
            title={label}
            aria-label={label}
            aria-pressed={weather === id}
            onClick={() => setWeather(id)}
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
