// What's new words in all 12 Tuned languages (docs/decisions/languages.md), based on Android's strings_whats_new.xml. "Tuned" is never translated. Shared between Tizen and Vega so both TV apps stay identical and keep
// translations out of Tizen's first-paint chunk.
import { plural, type Language } from "./i18n.ts";
import type { ReleaseChangeKind, ReleaseCounts } from "./release-notes.ts";

export interface WhatsNewWords {
    readonly version: string;
    readonly whatsNew: string;
    readonly kicker: string;
    readonly title: (version: string) => string;
    readonly countNew: (n: number) => string;
    readonly countImproved: (n: number) => string;
    readonly countFixed: (n: number) => string;
    readonly kinds: Record<ReleaseChangeKind, string>;
    readonly loading: string;
    readonly failed: string;
    readonly empty: string;
    readonly retry: string;
    readonly done: string;
}

const p = (lang: Language, n: number, forms: Parameters<typeof plural>[2]) => plural(lang, n, forms).replace("%d", String(n));

export const WHATS_NEW: Record<Language, WhatsNewWords> = {
    en: {
        version: "Version",
        whatsNew: "What's new",
        kicker: "Tuned · Update",
        title: (v) => `What's new in ${v}`,
        countNew: (n) => p("en", n, { one: "%d new", other: "%d new" }),
        countImproved: (n) => p("en", n, { one: "%d improved", other: "%d improved" }),
        countFixed: (n) => p("en", n, { one: "%d fixed", other: "%d fixed" }),
        kinds: { new: "New", improved: "Improved", fixed: "Fixed" },
        loading: "Loading this version's changes…",
        failed: "Couldn't load this version's changes.",
        empty: "This version has no changes to list.",
        retry: "Try again",
        done: "Done",
    },
    es: {
        version: "Versión",
        whatsNew: "Novedades",
        kicker: "Tuned · Actualización",
        title: (v) => `Novedades de ${v}`,
        countNew: (n) => p("es", n, { one: "%d nueva", many: "%d nuevas", other: "%d nuevas" }),
        countImproved: (n) => p("es", n, { one: "%d mejorada", many: "%d mejoradas", other: "%d mejoradas" }),
        countFixed: (n) => p("es", n, { one: "%d corregida", many: "%d corregidas", other: "%d corregidas" }),
        kinds: { new: "Nuevo", improved: "Mejorado", fixed: "Corregido" },
        loading: "Cargando los cambios de esta versión…",
        failed: "No se pudieron cargar los cambios de esta versión.",
        empty: "Esta versión no tiene cambios que mostrar.",
        retry: "Reintentar",
        done: "Listo",
    },
    pt: {
        version: "Versão",
        whatsNew: "Novidades",
        kicker: "Tuned · Atualização",
        title: (v) => `Novidades da ${v}`,
        countNew: (n) => p("pt", n, { one: "%d novidade", many: "%d novidades", other: "%d novidades" }),
        countImproved: (n) => p("pt", n, { one: "%d melhoria", many: "%d melhorias", other: "%d melhorias" }),
        countFixed: (n) => p("pt", n, { one: "%d correção", many: "%d correções", other: "%d correções" }),
        kinds: { new: "Novo", improved: "Melhorado", fixed: "Corrigido" },
        loading: "Carregando as mudanças desta versão…",
        failed: "Não foi possível carregar as mudanças desta versão.",
        empty: "Esta versão não tem mudanças para listar.",
        retry: "Tentar de novo",
        done: "Concluído",
    },
    fr: {
        version: "Version",
        whatsNew: "Nouveautés",
        kicker: "Tuned · Mise à jour",
        title: (v) => `Nouveautés de la ${v}`,
        countNew: (n) => p("fr", n, { one: "%d nouveauté", many: "%d nouveautés", other: "%d nouveautés" }),
        countImproved: (n) => p("fr", n, { one: "%d amélioration", many: "%d améliorations", other: "%d améliorations" }),
        countFixed: (n) => p("fr", n, { one: "%d correction", many: "%d corrections", other: "%d corrections" }),
        kinds: { new: "Nouveau", improved: "Amélioré", fixed: "Corrigé" },
        loading: "Chargement des changements de cette version…",
        failed: "Impossible de charger les changements de cette version.",
        empty: "Cette version n'a aucun changement à lister.",
        retry: "Réessayer",
        done: "OK",
    },
    de: {
        version: "Version",
        whatsNew: "Neuigkeiten",
        kicker: "Tuned · Update",
        title: (v) => `Neu in ${v}`,
        countNew: (n) => p("de", n, { one: "%d neu", other: "%d neu" }),
        countImproved: (n) => p("de", n, { one: "%d verbessert", other: "%d verbessert" }),
        countFixed: (n) => p("de", n, { one: "%d behoben", other: "%d behoben" }),
        kinds: { new: "Neu", improved: "Verbessert", fixed: "Behoben" },
        loading: "Änderungen dieser Version werden geladen…",
        failed: "Die Änderungen dieser Version konnten nicht geladen werden.",
        empty: "Diese Version hat keine Änderungen zum Auflisten.",
        retry: "Erneut versuchen",
        done: "Fertig",
    },
    it: {
        version: "Versione",
        whatsNew: "Novità",
        kicker: "Tuned · Aggiornamento",
        title: (v) => `Novità della ${v}`,
        countNew: (n) => p("it", n, { one: "%d novità", many: "%d novità", other: "%d novità" }),
        countImproved: (n) => p("it", n, { one: "%d miglioramento", many: "%d miglioramenti", other: "%d miglioramenti" }),
        countFixed: (n) => p("it", n, { one: "%d correzione", many: "%d correzioni", other: "%d correzioni" }),
        kinds: { new: "Novità", improved: "Migliorato", fixed: "Corretto" },
        loading: "Caricamento delle modifiche di questa versione…",
        failed: "Impossibile caricare le modifiche di questa versione.",
        empty: "Questa versione non ha modifiche da elencare.",
        retry: "Riprova",
        done: "Fine",
    },
    tr: {
        version: "Sürüm",
        whatsNew: "Yenilikler",
        kicker: "Tuned · Güncelleme",
        title: (v) => `${v} sürümündeki yenilikler`,
        countNew: (n) => p("tr", n, { one: "%d yeni", other: "%d yeni" }),
        countImproved: (n) => p("tr", n, { one: "%d iyileştirme", other: "%d iyileştirme" }),
        countFixed: (n) => p("tr", n, { one: "%d düzeltme", other: "%d düzeltme" }),
        kinds: { new: "Yeni", improved: "İyileştirildi", fixed: "Düzeltildi" },
        loading: "Bu sürümdeki değişiklikler yükleniyor…",
        failed: "Bu sürümdeki değişiklikler yüklenemedi.",
        empty: "Bu sürümde listelenecek değişiklik yok.",
        retry: "Tekrar dene",
        done: "Bitti",
    },
    ru: {
        version: "Версия",
        whatsNew: "Что нового",
        kicker: "Tuned · Обновление",
        title: (v) => `Что нового в ${v}`,
        countNew: (n) => p("ru", n, { one: "%d новое", few: "%d новых", many: "%d новых", other: "%d новых" }),
        countImproved: (n) => p("ru", n, { one: "%d улучшение", few: "%d улучшения", many: "%d улучшений", other: "%d улучшения" }),
        countFixed: (n) => p("ru", n, { one: "%d исправление", few: "%d исправления", many: "%d исправлений", other: "%d исправления" }),
        kinds: { new: "Новое", improved: "Улучшено", fixed: "Исправлено" },
        loading: "Загружаем изменения этой версии…",
        failed: "Не удалось загрузить изменения этой версии.",
        empty: "В этой версии нет изменений для показа.",
        retry: "Повторить",
        done: "Готово",
    },
    pl: {
        version: "Wersja",
        whatsNew: "Co nowego",
        kicker: "Tuned · Aktualizacja",
        title: (v) => `Co nowego w ${v}`,
        countNew: (n) => p("pl", n, { one: "%d nowość", few: "%d nowości", many: "%d nowości", other: "%d nowości" }),
        countImproved: (n) => p("pl", n, { one: "%d ulepszenie", few: "%d ulepszenia", many: "%d ulepszeń", other: "%d ulepszenia" }),
        countFixed: (n) => p("pl", n, { one: "%d poprawka", few: "%d poprawki", many: "%d poprawek", other: "%d poprawki" }),
        kinds: { new: "Nowość", improved: "Ulepszone", fixed: "Poprawione" },
        loading: "Wczytujemy zmiany w tej wersji…",
        failed: "Nie udało się wczytać zmian w tej wersji.",
        empty: "Ta wersja nie ma zmian do pokazania.",
        retry: "Spróbuj ponownie",
        done: "Gotowe",
    },
    ar: {
        version: "الإصدار",
        whatsNew: "ما الجديد",
        kicker: "Tuned · تحديث",
        title: (v) => `ما الجديد في ${v}`,
        countNew: (n) =>
            p("ar", n, { zero: "%d جديد", one: "%d جديد", two: "%d جديد", few: "%d جديدة", many: "%d جديد", other: "%d جديد" }),
        countImproved: (n) =>
            p("ar", n, { zero: "%d محسّن", one: "%d محسّن", two: "%d محسّن", few: "%d محسّنة", many: "%d محسّن", other: "%d محسّن" }),
        countFixed: (n) =>
            p("ar", n, { zero: "%d مُصلَح", one: "%d مُصلَح", two: "%d مُصلَح", few: "%d مُصلَحة", many: "%d مُصلَح", other: "%d مُصلَح" }),
        kinds: { new: "جديد", improved: "محسّن", fixed: "مُصلَح" },
        loading: "جارٍ تحميل تغييرات هذا الإصدار…",
        failed: "تعذّر تحميل تغييرات هذا الإصدار.",
        empty: "لا توجد تغييرات في هذا الإصدار.",
        retry: "إعادة المحاولة",
        done: "تم",
    },
    hi: {
        version: "वर्ज़न",
        whatsNew: "नया क्या है",
        kicker: "Tuned · अपडेट",
        title: (v) => `${v} में नया क्या है`,
        countNew: (n) => p("hi", n, { one: "%d नया", other: "%d नए" }),
        countImproved: (n) => p("hi", n, { one: "%d बेहतर", other: "%d बेहतर" }),
        countFixed: (n) => p("hi", n, { one: "%d ठीक किया", other: "%d ठीक किए" }),
        kinds: { new: "नया", improved: "बेहतर", fixed: "ठीक किया" },
        loading: "इस वर्ज़न के बदलाव लोड हो रहे हैं…",
        failed: "इस वर्ज़न के बदलाव लोड नहीं हो सके।",
        empty: "इस वर्ज़न में बताने लायक कोई बदलाव नहीं है।",
        retry: "फिर से कोशिश करें",
        done: "हो गया",
    },
    zh: {
        version: "版本",
        whatsNew: "新功能",
        kicker: "Tuned · 更新",
        title: (v) => `${v} 新功能`,
        countNew: (n) => p("zh", n, { other: "%d 项新增" }),
        countImproved: (n) => p("zh", n, { other: "%d 项改进" }),
        countFixed: (n) => p("zh", n, { other: "%d 项修复" }),
        kinds: { new: "新增", improved: "改进", fixed: "修复" },
        loading: "正在加载此版本的更新内容…",
        failed: "无法加载此版本的更新内容。",
        empty: "此版本没有可列出的更新内容。",
        retry: "重试",
        done: "完成",
    },
};

export function formatWhatsNewCounts(words: WhatsNewWords, counts: ReleaseCounts): string {
    return [words.countNew(counts.new), words.countImproved(counts.improved), words.countFixed(counts.fixed)].join(" · ");
}
