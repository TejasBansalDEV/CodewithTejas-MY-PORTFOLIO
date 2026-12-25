"use client";
import { useSyncExternalStore } from "react";

/** Light, motion and sound: kept in the browser, shared by every component. */
type Prefs = { dark: boolean; calm: boolean; sound: boolean };
const start: Prefs = { dark: false, calm: false, sound: false };
let now = start;
const heard = new Set<() => void>();

function read(): Prefs {
  const d = document.documentElement.dataset;
  return { dark: d.theme === "dark", calm: d.calm !== undefined, sound: localStorage.getItem("sound") === "on" };
}
function changed() {
  now = read();
  heard.forEach((f) => f());
}
function subscribe(f: () => void) {
  if (now === start) queueMicrotask(changed);
  heard.add(f);
  return () => void heard.delete(f);
}
export const usePrefs = () => useSyncExternalStore(subscribe, () => now, () => start);

/** Switches the light. The new light spreads out from wherever it was switched. */
export function setDark(dark: boolean, from?: { x: number; y: number }) {
  const el = document.documentElement;
  if ((el.dataset.theme === "dark") === dark) return;
  const apply = () => {
    if (dark) el.dataset.theme = "dark";
    else delete el.dataset.theme;
    el.style.removeProperty("--night");
    localStorage.setItem("theme", dark ? "dark" : "light");
    changed();
  };
  if (!document.startViewTransition || el.dataset.calm !== undefined) return apply();
  el.style.setProperty("--lx", `${from?.x ?? innerWidth - 60}px`);
  el.style.setProperty("--ly", `${from?.y ?? 40}px`);
  el.dataset.lamp = "";
  document.startViewTransition(apply).finished.finally(() => delete el.dataset.lamp);
}

export function setCalm(calm: boolean) {
  if (calm) document.documentElement.dataset.calm = "";
  else delete document.documentElement.dataset.calm;
  localStorage.setItem("calm", calm ? "on" : "off");
  changed();
}
export function setSound(on: boolean) {
  localStorage.setItem("sound", on ? "on" : "off");
  changed();
}


let toastTimer = 0;
export function toast(text: string) {
  document.querySelector(".toast")?.remove();
  const el = Object.assign(document.createElement("div"), { className: "toast", textContent: text });
  el.setAttribute("role", "status");
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 2600);
}
export async function copy(text: string, said: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
  } catch {
    toast("Your browser did not allow copying");
  }
}
