import { Martian_Mono, Mona_Sans, Shantell_Sans } from "next/font/google";

export const sans = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-sans", display: "swap" });
export const mono = Martian_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap", preload: false });
export const hand = Shantell_Sans({ subsets: ["latin"], variable: "--font-hand", display: "swap", preload: false });
