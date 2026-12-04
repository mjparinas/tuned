// Settings › Countries and languages copy, imported only by that screen and Settings (lazy chunks), so the first-paint
// strings pack stays under the Chromium 69 budget (scripts/check-build.mjs). Wording follows the Android app's.
import { pickLanguage, plural, type Language } from "@tuned/shared/i18n";

const en = {
    regionsTitle: "Countries and languages",
    regionsNoneHidden: "Showing every country",
    regionsOtherHidden: "Streams with no country hidden",
    regionsCountriesHidden: (n: number) => plural("en", n, { one: `${n} country hidden`, other: `${n} countries hidden` }),
    regionsCountriesAndOtherHidden: (n: number) =>
        plural("en", n, {
            one: `${n} country and streams with no country hidden`,
            other: `${n} countries and streams with no country hidden`,
        }),
    regionsHelp:
        "Turn a language or country off to hide its channels, movies and shows everywhere, search included. A language covers the countries that speak it, so English covers US, UK, Canada and the rest.",
    regionsShowAll: "Show all",
    regionsHideAll: "Hide all",
    regionsSearch: "Search languages and countries",
    regionsLanguages: "Languages",
    regionsCountries: "Countries",
    regionsOther: "No country",
    regionsOtherSummary: (streams: string) => `Streams Tuned can't place in a country or language · ${streams}`,
    regionsLanguagePartial: (tags: string, streams: string) => `Only ${tags} on · ${streams}`,
    regionsStreams: (n: number) => plural("en", n, { one: `${n} stream`, other: `${n} streams` }),
    regionsNothing: (query: string) => `Nothing found for "${query}"`,
};

export type RegionsCopy = typeof en;

export const REGIONS_COPY: Record<Language, RegionsCopy> = {
    en,
    es: {
        regionsTitle: "Países e idiomas",
        regionsNoneHidden: "Se muestran todos los países",
        regionsOtherHidden: "Emisiones sin país ocultas",
        regionsCountriesHidden: (n: number) =>
            plural("es", n, { one: `${n} país oculto`, many: `${n} países ocultos`, other: `${n} países ocultos` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("es", n, {
                one: `${n} país y las emisiones sin país ocultos`,
                many: `${n} países y las emisiones sin país ocultos`,
                other: `${n} países y las emisiones sin país ocultos`,
            }),
        regionsHelp:
            "Desactiva un idioma o país para ocultar sus canales, películas y series en todas partes, también en la búsqueda. Un idioma incluye los países que lo hablan; inglés incluye EE. UU., Reino Unido, Canadá y el resto.",
        regionsShowAll: "Mostrar todo",
        regionsHideAll: "Ocultar todo",
        regionsSearch: "Buscar idiomas y países",
        regionsLanguages: "Idiomas",
        regionsCountries: "Países",
        regionsOther: "Sin país",
        regionsOtherSummary: (streams: string) => `Emisiones que Tuned no puede asignar a un país o idioma · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Solo ${tags} activado · ${streams}`,
        regionsStreams: (n: number) => plural("es", n, { one: `${n} emisión`, many: `${n} emisiones`, other: `${n} emisiones` }),
        regionsNothing: (query: string) => `No se encontró nada para "${query}"`,
    },
    pt: {
        regionsTitle: "Países e idiomas",
        regionsNoneHidden: "Mostrando todos os países",
        regionsOtherHidden: "Transmissões sem país ocultas",
        regionsCountriesHidden: (n: number) =>
            plural("pt", n, { one: `${n} país oculto`, many: `${n} países ocultos`, other: `${n} países ocultos` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("pt", n, {
                one: `${n} país e transmissões sem país ocultos`,
                many: `${n} países e transmissões sem país ocultos`,
                other: `${n} países e transmissões sem país ocultos`,
            }),
        regionsHelp:
            "Desative um idioma ou país para ocultar os canais, filmes e séries dele em todo lugar, inclusive na busca. Um idioma cobre os países que o falam; inglês cobre EUA, Reino Unido, Canadá e os demais.",
        regionsShowAll: "Mostrar tudo",
        regionsHideAll: "Ocultar tudo",
        regionsSearch: "Buscar idiomas e países",
        regionsLanguages: "Idiomas",
        regionsCountries: "Países",
        regionsOther: "Sem país",
        regionsOtherSummary: (streams: string) => `Transmissões que o Tuned não consegue associar a um país ou idioma · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Só ${tags} ativado · ${streams}`,
        regionsStreams: (n: number) => plural("pt", n, { one: `${n} transmissão`, many: `${n} transmissões`, other: `${n} transmissões` }),
        regionsNothing: (query: string) => `Nada encontrado para "${query}"`,
    },
    fr: {
        regionsTitle: "Pays et langues",
        regionsNoneHidden: "Tous les pays sont affichés",
        regionsOtherHidden: "Flux sans pays masqués",
        regionsCountriesHidden: (n: number) =>
            plural("fr", n, { one: `${n} pays masqué`, many: `${n} pays masqués`, other: `${n} pays masqués` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("fr", n, {
                one: `${n} pays et les flux sans pays masqués`,
                many: `${n} pays et les flux sans pays masqués`,
                other: `${n} pays et les flux sans pays masqués`,
            }),
        regionsHelp:
            "Désactivez une langue ou un pays pour masquer ses chaînes, films et séries partout, recherche comprise. Une langue couvre les pays qui la parlent : l'anglais couvre les États-Unis, le Royaume-Uni, le Canada et les autres.",
        regionsShowAll: "Tout afficher",
        regionsHideAll: "Tout masquer",
        regionsSearch: "Rechercher des langues et des pays",
        regionsLanguages: "Langues",
        regionsCountries: "Pays",
        regionsOther: "Sans pays",
        regionsOtherSummary: (streams: string) => `Flux que Tuned ne peut associer à aucun pays ni langue · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Seul ${tags} est activé · ${streams}`,
        regionsStreams: (n: number) => plural("fr", n, { one: `${n} flux`, many: `${n} flux`, other: `${n} flux` }),
        regionsNothing: (query: string) => `Rien trouvé pour « ${query} »`,
    },
    de: {
        regionsTitle: "Länder und Sprachen",
        regionsNoneHidden: "Alle Länder werden angezeigt",
        regionsOtherHidden: "Streams ohne Land ausgeblendet",
        regionsCountriesHidden: (n: number) => plural("de", n, { one: `${n} Land ausgeblendet`, other: `${n} Länder ausgeblendet` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("de", n, {
                one: `${n} Land und Streams ohne Land ausgeblendet`,
                other: `${n} Länder und Streams ohne Land ausgeblendet`,
            }),
        regionsHelp:
            "Schalte eine Sprache oder ein Land aus, um seine Sender, Filme und Serien überall auszublenden, auch in der Suche. Eine Sprache umfasst die Länder, in denen sie gesprochen wird; Englisch umfasst die USA, Großbritannien, Kanada und die übrigen.",
        regionsShowAll: "Alle anzeigen",
        regionsHideAll: "Alle ausblenden",
        regionsSearch: "Sprachen und Länder suchen",
        regionsLanguages: "Sprachen",
        regionsCountries: "Länder",
        regionsOther: "Kein Land",
        regionsOtherSummary: (streams: string) => `Streams, die Tuned keinem Land und keiner Sprache zuordnen kann · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Nur ${tags} an · ${streams}`,
        regionsStreams: (n: number) => plural("de", n, { one: `${n} Stream`, other: `${n} Streams` }),
        regionsNothing: (query: string) => `Nichts gefunden für "${query}"`,
    },
    it: {
        regionsTitle: "Paesi e lingue",
        regionsNoneHidden: "Vengono mostrati tutti i paesi",
        regionsOtherHidden: "Stream senza paese nascosti",
        regionsCountriesHidden: (n: number) =>
            plural("it", n, { one: `${n} paese nascosto`, many: `${n} paesi nascosti`, other: `${n} paesi nascosti` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("it", n, {
                one: `${n} paese e gli stream senza paese nascosti`,
                many: `${n} paesi e gli stream senza paese nascosti`,
                other: `${n} paesi e gli stream senza paese nascosti`,
            }),
        regionsHelp:
            "Disattiva una lingua o un paese per nascondere ovunque i suoi canali, film e serie, ricerca compresa. Una lingua copre i paesi che la parlano: l'inglese copre Stati Uniti, Regno Unito, Canada e gli altri.",
        regionsShowAll: "Mostra tutti",
        regionsHideAll: "Nascondi tutti",
        regionsSearch: "Cerca lingue e paesi",
        regionsLanguages: "Lingue",
        regionsCountries: "Paesi",
        regionsOther: "Nessun paese",
        regionsOtherSummary: (streams: string) => `Stream che Tuned non riesce ad associare a un paese o a una lingua · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Solo ${tags} attivo · ${streams}`,
        regionsStreams: (n: number) => plural("it", n, { one: `${n} stream`, many: `${n} stream`, other: `${n} stream` }),
        regionsNothing: (query: string) => `Nessun risultato per "${query}"`,
    },
    tr: {
        regionsTitle: "Ülkeler ve diller",
        regionsNoneHidden: "Tüm ülkeler gösteriliyor",
        regionsOtherHidden: "Ülkesi olmayan yayınlar gizlendi",
        regionsCountriesHidden: (n: number) => plural("tr", n, { one: `${n} ülke gizlendi`, other: `${n} ülke gizlendi` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("tr", n, {
                one: `${n} ülke ve ülkesi olmayan yayınlar gizlendi`,
                other: `${n} ülke ve ülkesi olmayan yayınlar gizlendi`,
            }),
        regionsHelp:
            "Bir dili veya ülkeyi kapatarak o dilin ya da ülkenin kanallarını, filmlerini ve dizilerini arama dâhil her yerde gizle. Bir dil, onu konuşan ülkeleri kapsar; İngilizce ABD, Birleşik Krallık, Kanada ve diğerlerini kapsar.",
        regionsShowAll: "Tümünü göster",
        regionsHideAll: "Tümünü gizle",
        regionsSearch: "Dil ve ülke ara",
        regionsLanguages: "Diller",
        regionsCountries: "Ülkeler",
        regionsOther: "Ülke yok",
        regionsOtherSummary: (streams: string) => `Tuned'ın bir ülke veya dille eşleştiremediği yayınlar · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Yalnızca ${tags} açık · ${streams}`,
        regionsStreams: (n: number) => plural("tr", n, { one: `${n} yayın`, other: `${n} yayın` }),
        regionsNothing: (query: string) => `"${query}" için bir şey bulunamadı`,
    },
    ru: {
        regionsTitle: "Страны и языки",
        regionsNoneHidden: "Показаны все страны",
        regionsOtherHidden: "Потоки без страны скрыты",
        regionsCountriesHidden: (n: number) =>
            plural("ru", n, {
                one: `Скрыта ${n} страна`,
                few: `Скрыто ${n} страны`,
                many: `Скрыто ${n} стран`,
                other: `Скрыто ${n} страны`,
            }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("ru", n, {
                one: `Скрыты ${n} страна и потоки без страны`,
                few: `Скрыты ${n} страны и потоки без страны`,
                many: `Скрыты ${n} стран и потоки без страны`,
                other: `Скрыты ${n} страны и потоки без страны`,
            }),
        regionsHelp:
            "Отключите язык или страну, чтобы скрыть их каналы, фильмы и сериалы везде, включая поиск. Язык охватывает страны, где на нём говорят: английский охватывает США, Великобританию, Канаду и остальные.",
        regionsShowAll: "Показать все",
        regionsHideAll: "Скрыть все",
        regionsSearch: "Поиск языков и стран",
        regionsLanguages: "Языки",
        regionsCountries: "Страны",
        regionsOther: "Без страны",
        regionsOtherSummary: (streams: string) => `Потоки, которые Tuned не может отнести к стране или языку · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Включено только ${tags} · ${streams}`,
        regionsStreams: (n: number) =>
            plural("ru", n, { one: `${n} поток`, few: `${n} потока`, many: `${n} потоков`, other: `${n} потока` }),
        regionsNothing: (query: string) => `Ничего не найдено по запросу «${query}»`,
    },
    pl: {
        regionsTitle: "Kraje i języki",
        regionsNoneHidden: "Wyświetlane są wszystkie kraje",
        regionsOtherHidden: "Strumienie bez kraju ukryte",
        regionsCountriesHidden: (n: number) =>
            plural("pl", n, { one: `Ukryto ${n} kraj`, few: `Ukryto ${n} kraje`, many: `Ukryto ${n} krajów`, other: `Ukryto ${n} kraje` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("pl", n, {
                one: `Ukryto ${n} kraj i strumienie bez kraju`,
                few: `Ukryto ${n} kraje i strumienie bez kraju`,
                many: `Ukryto ${n} krajów i strumienie bez kraju`,
                other: `Ukryto ${n} kraje i strumienie bez kraju`,
            }),
        regionsHelp:
            "Wyłącz język lub kraj, aby wszędzie ukryć jego kanały, filmy i seriale, także w wyszukiwaniu. Język obejmuje kraje, w których się nim mówi: angielski obejmuje USA, Wielką Brytanię, Kanadę i pozostałe.",
        regionsShowAll: "Pokaż wszystko",
        regionsHideAll: "Ukryj wszystko",
        regionsSearch: "Szukaj języków i krajów",
        regionsLanguages: "Języki",
        regionsCountries: "Kraje",
        regionsOther: "Bez kraju",
        regionsOtherSummary: (streams: string) => `Strumienie, których Tuned nie może przypisać do kraju ani języka · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `Włączone tylko ${tags} · ${streams}`,
        regionsStreams: (n: number) =>
            plural("pl", n, { one: `${n} strumień`, few: `${n} strumienie`, many: `${n} strumieni`, other: `${n} strumienie` }),
        regionsNothing: (query: string) => `Nic nie znaleziono dla „${query}”`,
    },
    ar: {
        regionsTitle: "البلدان واللغات",
        regionsNoneHidden: "عرض كل البلدان",
        regionsOtherHidden: "البثوث التي بلا بلد مخفية",
        regionsCountriesHidden: (n: number) =>
            plural("ar", n, {
                zero: `${n} بلد مخفي`,
                one: `${n} بلد مخفي`,
                two: `${n} بلد مخفي`,
                few: `${n} بلدان مخفية`,
                many: `${n} بلد مخفي`,
                other: `${n} بلد مخفي`,
            }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("ar", n, {
                zero: `${n} بلد والبثوث التي بلا بلد مخفية`,
                one: `${n} بلد والبثوث التي بلا بلد مخفية`,
                two: `${n} بلد والبثوث التي بلا بلد مخفية`,
                few: `${n} بلدان والبثوث التي بلا بلد مخفية`,
                many: `${n} بلد والبثوث التي بلا بلد مخفية`,
                other: `${n} بلد والبثوث التي بلا بلد مخفية`,
            }),
        regionsHelp:
            "أوقف لغة أو بلدًا لإخفاء قنواته وأفلامه ومسلسلاته في كل مكان، بما في ذلك البحث. تشمل اللغة البلدان التي تتحدثها، فالإنجليزية تشمل الولايات المتحدة والمملكة المتحدة وكندا وغيرها.",
        regionsShowAll: "إظهار الكل",
        regionsHideAll: "إخفاء الكل",
        regionsSearch: "البحث في اللغات والبلدان",
        regionsLanguages: "اللغات",
        regionsCountries: "البلدان",
        regionsOther: "بلا بلد",
        regionsOtherSummary: (streams: string) => `بثوث لا يستطيع Tuned نسبتها إلى بلد أو لغة · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `${tags} فقط مفعّلة · ${streams}`,
        regionsStreams: (n: number) =>
            plural("ar", n, { zero: `${n} بث`, one: `${n} بث`, two: `${n} بث`, few: `${n} بثوث`, many: `${n} بث`, other: `${n} بث` }),
        regionsNothing: (query: string) => `لم يُعثر على شيء لـ "${query}"`,
    },
    hi: {
        regionsTitle: "देश और भाषाएं",
        regionsNoneHidden: "हर देश दिखाया जा रहा है",
        regionsOtherHidden: "बिना देश वाली स्ट्रीम छिपी हैं",
        regionsCountriesHidden: (n: number) => plural("hi", n, { one: `${n} देश छिपा है`, other: `${n} देश छिपे हैं` }),
        regionsCountriesAndOtherHidden: (n: number) =>
            plural("hi", n, { one: `${n} देश और बिना देश वाली स्ट्रीम छिपी हैं`, other: `${n} देश और बिना देश वाली स्ट्रीम छिपी हैं` }),
        regionsHelp:
            "किसी भाषा या देश को बंद करें ताकि उसके चैनल, फ़िल्में और शो हर जगह छिप जाएं, खोज में भी। एक भाषा उसे बोलने वाले देशों को शामिल करती है, इसलिए अंग्रेज़ी में US, UK, कनाडा और बाकी शामिल हैं।",
        regionsShowAll: "सभी दिखाएं",
        regionsHideAll: "सभी छिपाएं",
        regionsSearch: "भाषाएं और देश खोजें",
        regionsLanguages: "भाषाएं",
        regionsCountries: "देश",
        regionsOther: "कोई देश नहीं",
        regionsOtherSummary: (streams: string) => `ऐसी स्ट्रीम जिन्हें Tuned किसी देश या भाषा में नहीं रख सकता · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `केवल ${tags} चालू · ${streams}`,
        regionsStreams: (n: number) => plural("hi", n, { one: `${n} स्ट्रीम`, other: `${n} स्ट्रीम` }),
        regionsNothing: (query: string) => `"${query}" के लिए कुछ नहीं मिला`,
    },
    zh: {
        regionsTitle: "国家和语言",
        regionsNoneHidden: "显示所有国家",
        regionsOtherHidden: "已隐藏无国家的直播流",
        regionsCountriesHidden: (n: number) => plural("zh", n, { other: `已隐藏 ${n} 个国家` }),
        regionsCountriesAndOtherHidden: (n: number) => plural("zh", n, { other: `已隐藏 ${n} 个国家和无国家的直播流` }),
        regionsHelp:
            "关闭某种语言或国家，即可在所有地方（包括搜索）隐藏其频道、电影和剧集。语言涵盖使用该语言的国家，因此英语涵盖美国、英国、加拿大等。",
        regionsShowAll: "全部显示",
        regionsHideAll: "全部隐藏",
        regionsSearch: "搜索语言和国家",
        regionsLanguages: "语言",
        regionsCountries: "国家",
        regionsOther: "无国家",
        regionsOtherSummary: (streams: string) => `Tuned 无法归入任何国家或语言的直播流 · ${streams}`,
        regionsLanguagePartial: (tags: string, streams: string) => `仅开启 ${tags} · ${streams}`,
        regionsStreams: (n: number) => plural("zh", n, { other: `${n} 个直播流` }),
        regionsNothing: (query: string) => `未找到“${query}”`,
    },
};

function deviceLanguages(): string[] {
    if (typeof navigator === "undefined") return [];
    return navigator.languages?.length ? [...navigator.languages] : [navigator.language];
}

/** The TV's language, same pick as `strings.ts`. */
export const rc: RegionsCopy = REGIONS_COPY[pickLanguage(deviceLanguages())];
