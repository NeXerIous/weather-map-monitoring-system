import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import WeatherScene from "./WeatherScene.jsx";

vi.mock("./atmosphere.js", () => ({ animate: vi.fn() }));

let setVisible;

function mockMotionPreference(reduced) {
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

function advanceTime(ms) {
  act(() => vi.advanceTimersByTime(ms));
}

function expectWeather(name) {
  expect(screen.getByRole("button", { name }).getAttribute("aria-pressed")).toBe("true");
}

beforeEach(() => {
  vi.useFakeTimers();
  mockMotionPreference(false);
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback) {
      setVisible = (isIntersecting) => callback([{ isIntersecting }]);
    }

    observe() {
      setVisible(true);
    }

    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("переключает солнце, дождь и снег по кругу", () => {
  render(<WeatherScene />);
  expectWeather("Солнце");
  advanceTime(4_000);
  expectWeather("Дождь");
  advanceTime(4_000);
  expectWeather("Снег");
  advanceTime(4_000);
  expectWeather("Солнце");
});

it("отсчитывает новый интервал после ручного выбора и останавливается на паузе", () => {
  render(<WeatherScene />);
  advanceTime(3_000);
  fireEvent.click(screen.getByRole("button", { name: "Снег" }));
  advanceTime(3_999);
  expectWeather("Снег");

  fireEvent.click(screen.getByRole("button", { name: "Приостановить анимацию" }));
  advanceTime(8_000);
  expectWeather("Снег");
  fireEvent.click(screen.getByRole("button", { name: "Включить анимацию" }));
  advanceTime(4_000);
  expectWeather("Солнце");
});

it("ждёт, когда сцена снова станет видимой", () => {
  render(<WeatherScene />);
  act(() => setVisible(false));
  advanceTime(8_000);
  expectWeather("Солнце");
  act(() => setVisible(true));
  advanceTime(4_000);
  expectWeather("Дождь");
});

it("учитывает уменьшение движения и оставляет ручное переключение", () => {
  mockMotionPreference(true);
  render(<WeatherScene />);
  advanceTime(8_000);
  expectWeather("Солнце");
  fireEvent.click(screen.getByRole("button", { name: "Снег" }));
  advanceTime(8_000);
  expectWeather("Снег");
});
