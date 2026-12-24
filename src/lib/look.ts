// "Color blindness" and "High contrast": the whole site's, like the theme (see
// siteChoice.ts). With either on, every colour that carries information (seats
// free / almost full / full, course colours, section lines) comes from a palette
// made for it.
//
// The palettes were computed, not picked: the largest smallest difference
// between any two colours as that vision sees them (OKLab, after Machado 2009
// and, for tritan, Brettel 1997 too), while full colour vision still tells them
// apart. High contrast adds 7:1 for the seat colours (they are text) and 4.5:1
// for the others. The same values are in src/vision.css and src/contrast.css for
// the pages; tests/look.test.ts keeps them equal and measures them again.
import { siteChoice } from './siteChoice';

/** Red-blind, green-blind, blue-blind (and their milder forms). */
export type Vision = 'protan' | 'deutan' | 'tritan';
export const VISIONS: readonly Vision[] = ['protan', 'deutan', 'tritan'];

const vision = siteChoice<Vision>('kestly.vision', 'data-vision', VISIONS);
const contrast = siteChoice<'high'>('kestly.contrast', 'data-contrast', ['high']);
export const useVision = vision.use;
export const setVision = vision.set;
export const useHighContrast = () => contrast.use() === 'high';
export const setHighContrast = (on: boolean) => contrast.set(on ? 'high' : null);
/** Follows a change made in another open tab, even with the settings closed. */
export const useLook = () => ({ vision: useVision(), high: useHighContrast() });
export const resetLook = () => { vision.clear(); contrast.clear(); };

/** seats: free, almost full, full. slots: the 8 course colours and section lines. */
export interface Palette { seats: [string, string, string], slots: string[] }
interface Themes { dark: Palette, light: Palette }
export const VISION_PALETTES: Record<Vision, Themes> = {
    protan: {
        dark: { seats: ['#69b8fc', '#e3df38', '#f86111'], slots: ['#f86c59', '#1f6ad2', '#44c9f0', '#f7d471', '#a73385', '#796006', '#cf86fa', '#74b42d'] },
        light: { seats: ['#0067df', '#a25a05', '#860f27'], slots: ['#30bb60', '#780848', '#f96fa0', '#46acfc', '#9c672d', '#082e97', '#1f490c', '#8e52c4'] },
    },
    deutan: {
        dark: { seats: ['#5a8cfc', '#e3df38', '#f86111'], slots: ['#24aa83', '#e3df38', '#c084fa', '#f97c2f', '#1f6ad2', '#a73385', '#7e5d07', '#80d8fe'] },
        light: { seats: ['#0067df', '#a25a05', '#86111b'], slots: ['#6aae9b', '#3f1b91', '#662609', '#f97c2f', '#c084fa', '#307609', '#a73385', '#2671d8'] },
    },
    tritan: {
        dark: { seats: ['#4ee0f7', '#e4ae28', '#f04e7f'], slots: ['#26a9f1', '#cb4b00', '#fdbd69', '#24f7e6', '#216f7b', '#819808', '#f171b8', '#913fa8'] },
        light: { seats: ['#115629', '#a25a05', '#830f3b'], slots: ['#10b7a1', '#701423', '#f97c2f', '#2671d8', '#ca8def', '#3f1b91', '#bd3c7b', '#696713'] },
    },
};
/** High contrast, with or without colour blindness. */
export const HIGH_PALETTES: Record<Vision | 'normal', Themes> = {
    normal: {
        dark: { seats: ['#40bd96', '#fcdd5b', '#fa7f91'], slots: ['#b956ec', '#bffd29', '#04a322', '#f63656', '#42dde1', '#038bbf', '#feabea', '#e5a323'] },
        light: { seats: ['#085023', '#7d4b05', '#630321'], slots: ['#d91875', '#083818', '#0d7cb6', '#1e0fb0', '#008719', '#620054', '#8a30cc', '#884c1f'] },
    },
    protan: {
        dark: { seats: ['#46acfc', '#eae641', '#fb8087'], slots: ['#09bf2a', '#a45ffd', '#f53567', '#bffd29', '#3792b5', '#91dbd2', '#a97e0a', '#fa9ff2'] },
        light: { seats: ['#0f3bb7', '#7d4b05', '#551302'], slots: ['#924be8', '#1f3507', '#008719', '#1e0fb0', '#620054', '#884c1f', '#ce0f7d', '#2a7da6'] },
    },
    deutan: {
        dark: { seats: ['#05b2f3', '#eae641', '#fa8565'], slots: ['#fb5c99', '#fce841', '#24f7e6', '#0e919c', '#b47819', '#a6b2f7', '#5cd01f', '#af5bf5'] },
        light: { seats: ['#0f3bb7', '#7d4b05', '#551302'], slots: ['#7b55f4', '#243401', '#747c03', '#d02291', '#211bb7', '#8a3025', '#4a0b50', '#206079'] },
    },
    tritan: {
        dark: { seats: ['#3dd3ea', '#aeab18', '#fb817c'], slots: ['#fe3e5b', '#43fee2', '#6a73fb', '#fec4e0', '#a4c019', '#f56bed', '#15b7d6', '#a27f52'] },
        light: { seats: ['#045d35', '#804810', '#620329'], slots: ['#d51d83', '#180b96', '#316bfd', '#8b7122', '#53033f', '#8009af', '#265f7b', '#9c0b02'] },
    },
};

export interface Look { vision: Vision | null, high: boolean }
/** The palette of a look; null: the site's usual colours. */
export const paletteOf = ({ vision: v, high }: Look, dark: boolean): Palette | null =>
    (high ? HIGH_PALETTES[v ?? 'normal'] : v ? VISION_PALETTES[v] : null)?.[dark ? 'dark' : 'light'] ?? null;
