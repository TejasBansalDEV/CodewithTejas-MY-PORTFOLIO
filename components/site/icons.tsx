const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, width: 20, height: 20 } as const;
export const SearchIcon = () => <svg {...base}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;
export const LampIcon = ({ on }: { on: boolean }) => (
  <svg {...base}><path d="M5 21h8M9 21 6.5 12.5 13 7" /><path d="m11 4.5 7.5 6.8-5.6 1.2-3.2-3.6z" fill={on ? "currentColor" : "none"} />{on && <path d="m18.5 15 1.2 1.6M15.5 16v2M21 12.4h.8" />}</svg>
);
export const Arrow = () => <svg {...base} width={18} height={18}><path d="M7 17 17 7M9 7h8v8" /></svg>;
export const Code = () => <svg {...base} width={18} height={18}><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg>;
export const Heart = () => <svg {...base}><path d="M12 20S4 15.2 4 9.6A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 8 2.2C20 15.2 12 20 12 20Z" /></svg>;
export const Share = () => <svg {...base} width={18} height={18}><path d="M12 15V4M8 7.5 12 3.5l4 4M5 13v6h14v-6" /></svg>;
