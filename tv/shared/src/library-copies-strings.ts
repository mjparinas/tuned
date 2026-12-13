// Unified-library Play source picker words in all 12 TV languages (docs/decisions/playlist.md › Unified library,
// languages.md). Shared by Samsung Tizen and Fire TV Vega. `@tuned/shared/library-copies-strings`.
import type { Language } from "./i18n.ts";
import { PICTURE_FHD, PICTURE_HD, PICTURE_SD, PICTURE_UHD } from "./library-copies.ts";

export interface LibraryCopiesWords {
    /** Sheet title when Play has more than one source. */
    playFrom: string;
    /** Spinner while switching playlist before play ("From Home"). */
    switchingFrom: (playlist: string) => string;
    /** Quality word for a picture tier; "Standard" when untagged. */
    quality: (picture: number) => string;
}

const qualityEn = (picture: number): string => {
    if (picture === PICTURE_UHD) return "4K";
    if (picture === PICTURE_FHD) return "FHD";
    if (picture === PICTURE_HD) return "HD";
    if (picture === PICTURE_SD) return "SD";
    return "Standard";
};

/** 4K / FHD / HD / SD stay Latin everywhere (Android's untranslated quality tags); only "Standard" is translated. */
function qualityWith(untagged: string): (picture: number) => string {
    return (picture) => {
        if (picture === PICTURE_UHD) return "4K";
        if (picture === PICTURE_FHD) return "FHD";
        if (picture === PICTURE_HD) return "HD";
        if (picture === PICTURE_SD) return "SD";
        return untagged;
    };
}

export const LIBRARY_COPIES_WORDS: Record<Language, LibraryCopiesWords> = {
    en: {
        playFrom: "Play from",
        switchingFrom: (p) => `From ${p}`,
        quality: qualityEn,
    },
    es: {
        playFrom: "Reproducir desde",
        switchingFrom: (p) => `De ${p}`,
        quality: qualityWith("Estándar"),
    },
    pt: {
        playFrom: "Reproduzir de",
        switchingFrom: (p) => `De ${p}`,
        quality: qualityWith("Padrão"),
    },
    fr: {
        playFrom: "Lire depuis",
        switchingFrom: (p) => `Depuis ${p}`,
        quality: qualityWith("Standard"),
    },
    de: {
        playFrom: "Wiedergeben von",
        switchingFrom: (p) => `Von ${p}`,
        quality: qualityWith("Standard"),
    },
    it: {
        playFrom: "Riproduci da",
        switchingFrom: (p) => `Da ${p}`,
        quality: qualityWith("Standard"),
    },
    tr: {
        playFrom: "Şuradan oynat",
        switchingFrom: (p) => `${p} kaynaklı`,
        quality: qualityWith("Standart"),
    },
    ru: {
        playFrom: "Смотреть из",
        switchingFrom: (p) => `Из ${p}`,
        quality: qualityWith("Обычное"),
    },
    pl: {
        playFrom: "Odtwórz z",
        switchingFrom: (p) => `Z ${p}`,
        quality: qualityWith("Standardowa"),
    },
    ar: {
        playFrom: "تشغيل من",
        switchingFrom: (p) => `من ${p}`,
        quality: qualityWith("عادية"),
    },
    hi: {
        playFrom: "यहाँ से चलाएँ",
        switchingFrom: (p) => `${p} से`,
        quality: qualityWith("सामान्य"),
    },
    zh: {
        playFrom: "选择来源播放",
        switchingFrom: (p) => `来自 ${p}`,
        quality: qualityWith("标准"),
    },
};
