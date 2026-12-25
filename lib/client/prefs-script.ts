/** Runs before the first paint so the page never flashes the wrong light. */
export const PREFS_SCRIPT = `try{var d=document.documentElement,l=localStorage;if(l.getItem("theme")==="dark")d.dataset.theme="dark";var c=l.getItem("calm");if(c==="on"||(c!=="off"&&matchMedia("(prefers-reduced-motion: reduce)").matches))d.dataset.calm=""}catch(e){}`;
