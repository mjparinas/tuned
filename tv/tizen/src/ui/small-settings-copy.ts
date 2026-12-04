// Copy for the smaller settings (recording padding, reminder lead, guide days, refresh interval) and Settings search.
// Imported only by Settings (a lazy chunk), so the first-paint strings pack stays under the Chromium 69 budget.
// Wording follows the Android app's translations in app/src/main/res/values*/.
import { pickLanguage, plural, type Language } from "@tuned/shared/i18n";

const en = {
    recordPadding: "Start recordings early and end late",
    recordPaddingOff: "On time",
    recordPaddingMin: (n: number) => plural("en", n, { one: `${n} minute each side`, other: `${n} minutes each side` }),
    reminderLead: "Remind me before a programme",
    reminderAtStart: "When it starts",
    reminderMinBefore: (n: number) => plural("en", n, { one: `${n} minute before`, other: `${n} minutes before` }),
    guideDays: "Guide days to keep",
    days: (n: number) => plural("en", n, { one: `${n} day`, other: `${n} days` }),
    refreshEvery: "Refresh every",
    refreshOff: "Off",
    refreshEveryHours: (n: number) => plural("en", n, { one: "Every hour", other: `Every ${n} hours` }),
    searchSettings: "Search settings",
    searchSettingsNothing: (query: string) => `Nothing found for "${query}"`,
};

export type SmallSettingsCopy = typeof en;

export const SMALL_SETTINGS_COPY: Record<Language, SmallSettingsCopy> = {
    en,
    es: {
        recordPadding: "Empezar las grabaciones antes y terminarlas después",
        recordPaddingOff: "Puntual",
        recordPaddingMin: (n: number) =>
            plural("es", n, {
                one: `${n} minuto antes y después`,
                many: `${n} minutos antes y después`,
                other: `${n} minutos antes y después`,
            }),
        reminderLead: "Avisarme antes de un programa",
        reminderAtStart: "Al empezar",
        reminderMinBefore: (n: number) =>
            plural("es", n, { one: `${n} minuto antes`, many: `${n} minutos antes`, other: `${n} minutos antes` }),
        guideDays: "Días de guía que se guardan",
        days: (n: number) => plural("es", n, { one: `${n} día`, many: `${n} días`, other: `${n} días` }),
        refreshEvery: "Actualizar cada",
        refreshOff: "Desactivado",
        refreshEveryHours: (n: number) => plural("es", n, { one: `Cada ${n} hora`, many: `Cada ${n} horas`, other: `Cada ${n} horas` }),
        searchSettings: "Buscar en ajustes",
        searchSettingsNothing: (query: string) => `No se encontró nada para "${query}"`,
    },
    pt: {
        recordPadding: "Começar as gravações antes e terminar depois",
        recordPaddingOff: "No horário",
        recordPaddingMin: (n: number) =>
            plural("pt", n, {
                one: `${n} minuto antes e depois`,
                many: `${n} minutos antes e depois`,
                other: `${n} minutos antes e depois`,
            }),
        reminderLead: "Lembrar antes de um programa",
        reminderAtStart: "Quando começar",
        reminderMinBefore: (n: number) =>
            plural("pt", n, { one: `${n} minuto antes`, many: `${n} minutos antes`, other: `${n} minutos antes` }),
        guideDays: "Dias de guia para manter",
        days: (n: number) => plural("pt", n, { one: `${n} dia`, many: `${n} dias`, other: `${n} dias` }),
        refreshEvery: "Atualizar a cada",
        refreshOff: "Desativado",
        refreshEveryHours: (n: number) =>
            plural("pt", n, { one: `A cada ${n} hora`, many: `A cada ${n} horas`, other: `A cada ${n} horas` }),
        searchSettings: "Buscar configurações",
        searchSettingsNothing: (query: string) => `Nada encontrado para "${query}"`,
    },
    fr: {
        recordPadding: "Commencer les enregistrements plus tôt et les finir plus tard",
        recordPaddingOff: "À l'heure",
        recordPaddingMin: (n: number) =>
            plural("fr", n, {
                one: `${n} minute avant et après`,
                many: `${n} minutes avant et après`,
                other: `${n} minutes avant et après`,
            }),
        reminderLead: "Me prévenir avant un programme",
        reminderAtStart: "Au début",
        reminderMinBefore: (n: number) =>
            plural("fr", n, { one: `${n} minute avant`, many: `${n} minutes avant`, other: `${n} minutes avant` }),
        guideDays: "Jours de guide à conserver",
        days: (n: number) => plural("fr", n, { one: `${n} jour`, many: `${n} jours`, other: `${n} jours` }),
        refreshEvery: "Actualiser toutes les",
        refreshOff: "Désactivé",
        refreshEveryHours: (n: number) =>
            plural("fr", n, { one: `Toutes les ${n} h`, many: `Toutes les ${n} h`, other: `Toutes les ${n} h` }),
        searchSettings: "Rechercher dans les paramètres",
        searchSettingsNothing: (query: string) => `Aucun résultat pour « ${query} »`,
    },
    de: {
        recordPadding: "Aufnahmen früher starten und später beenden",
        recordPaddingOff: "Pünktlich",
        recordPaddingMin: (n: number) => plural("de", n, { one: `${n} Minute auf jeder Seite`, other: `${n} Minuten auf jeder Seite` }),
        reminderLead: "Vor einer Sendung erinnern",
        reminderAtStart: "Zu Beginn",
        reminderMinBefore: (n: number) => plural("de", n, { one: `${n} Minute vorher`, other: `${n} Minuten vorher` }),
        guideDays: "Gespeicherte Programmtage",
        days: (n: number) => plural("de", n, { one: `${n} Tag`, other: `${n} Tage` }),
        refreshEvery: "Aktualisieren alle",
        refreshOff: "Aus",
        refreshEveryHours: (n: number) => plural("de", n, { one: "Jede Stunde", other: `Alle ${n} Stunden` }),
        searchSettings: "Einstellungen durchsuchen",
        searchSettingsNothing: (query: string) => `Nichts gefunden für „${query}“`,
    },
    it: {
        recordPadding: "Inizia le registrazioni prima e finiscile dopo",
        recordPaddingOff: "In orario",
        recordPaddingMin: (n: number) =>
            plural("it", n, {
                one: `${n} minuto prima e dopo`,
                many: `${n} minuti prima e dopo`,
                other: `${n} minuti prima e dopo`,
            }),
        reminderLead: "Avvisami prima di un programma",
        reminderAtStart: "All'inizio",
        reminderMinBefore: (n: number) =>
            plural("it", n, { one: `${n} minuto prima`, many: `${n} minuti prima`, other: `${n} minuti prima` }),
        guideDays: "Giorni di guida da conservare",
        days: (n: number) => plural("it", n, { one: `${n} giorno`, many: `${n} giorni`, other: `${n} giorni` }),
        refreshEvery: "Aggiorna ogni",
        refreshOff: "Disattivato",
        refreshEveryHours: (n: number) => plural("it", n, { one: "Ogni ora", many: `Ogni ${n} ore`, other: `Ogni ${n} ore` }),
        searchSettings: "Cerca nelle impostazioni",
        searchSettingsNothing: (query: string) => `Nessun risultato per "${query}"`,
    },
    tr: {
        recordPadding: "Kayıtları erken başlat, geç bitir",
        recordPaddingOff: "Tam zamanında",
        recordPaddingMin: (n: number) => plural("tr", n, { one: `Her iki yanda ${n} dakika`, other: `Her iki yanda ${n} dakika` }),
        reminderLead: "Programdan önce hatırlat",
        reminderAtStart: "Başladığında",
        reminderMinBefore: (n: number) => plural("tr", n, { one: `${n} dakika önce`, other: `${n} dakika önce` }),
        guideDays: "Saklanacak rehber günleri",
        days: (n: number) => plural("tr", n, { one: `${n} gün`, other: `${n} gün` }),
        refreshEvery: "Yenileme sıklığı",
        refreshOff: "Kapalı",
        refreshEveryHours: (n: number) => plural("tr", n, { one: "Her saat", other: `Her ${n} saatte bir` }),
        searchSettings: "Ayarlarda ara",
        searchSettingsNothing: (query: string) => `"${query}" için sonuç yok`,
    },
    ru: {
        recordPadding: "Начинать записи раньше и заканчивать позже",
        recordPaddingOff: "Точно по времени",
        recordPaddingMin: (n: number) =>
            plural("ru", n, {
                one: `${n} минута с каждой стороны`,
                few: `${n} минуты с каждой стороны`,
                many: `${n} минут с каждой стороны`,
                other: `${n} минуты с каждой стороны`,
            }),
        reminderLead: "Напоминать до начала передачи",
        reminderAtStart: "В момент начала",
        reminderMinBefore: (n: number) =>
            plural("ru", n, {
                one: `За ${n} минуту`,
                few: `За ${n} минуты`,
                many: `За ${n} минут`,
                other: `За ${n} минуты`,
            }),
        guideDays: "Сколько дней телегида хранить",
        days: (n: number) => plural("ru", n, { one: `${n} день`, few: `${n} дня`, many: `${n} дней`, other: `${n} дня` }),
        refreshEvery: "Обновлять каждые",
        refreshOff: "Выкл.",
        refreshEveryHours: (n: number) =>
            plural("ru", n, {
                one: `Каждый ${n} час`,
                few: `Каждые ${n} часа`,
                many: `Каждые ${n} часов`,
                other: `Каждые ${n} часа`,
            }),
        searchSettings: "Поиск в настройках",
        searchSettingsNothing: (query: string) => `По запросу «${query}» ничего не найдено`,
    },
    pl: {
        recordPadding: "Zaczynaj nagrania wcześniej i kończ później",
        recordPaddingOff: "Punktualnie",
        recordPaddingMin: (n: number) =>
            plural("pl", n, {
                one: `${n} minuta z każdej strony`,
                few: `${n} minuty z każdej strony`,
                many: `${n} minut z każdej strony`,
                other: `${n} minuty z każdej strony`,
            }),
        reminderLead: "Przypominaj przed programem",
        reminderAtStart: "Gdy się zacznie",
        reminderMinBefore: (n: number) =>
            plural("pl", n, {
                one: `${n} minutę wcześniej`,
                few: `${n} minuty wcześniej`,
                many: `${n} minut wcześniej`,
                other: `${n} minuty wcześniej`,
            }),
        guideDays: "Ile dni programu przechowywać",
        days: (n: number) => plural("pl", n, { one: `${n} dzień`, few: `${n} dni`, many: `${n} dni`, other: `${n} dni` }),
        refreshEvery: "Odświeżaj co",
        refreshOff: "Wył.",
        refreshEveryHours: (n: number) =>
            plural("pl", n, {
                one: "Co godzinę",
                few: `Co ${n} godziny`,
                many: `Co ${n} godzin`,
                other: `Co ${n} godziny`,
            }),
        searchSettings: "Szukaj w ustawieniach",
        searchSettingsNothing: (query: string) => `Nic nie znaleziono dla „${query}”`,
    },
    ar: {
        recordPadding: "بدء التسجيلات مبكرًا وإنهاؤها متأخرًا",
        recordPaddingOff: "في الموعد",
        recordPaddingMin: (n: number) =>
            plural("ar", n, {
                zero: `${n} دقيقة من كل جانب`,
                one: "دقيقة واحدة من كل جانب",
                two: "دقيقتان من كل جانب",
                few: `${n} دقائق من كل جانب`,
                many: `${n} دقيقة من كل جانب`,
                other: `${n} دقيقة من كل جانب`,
            }),
        reminderLead: "ذكّرني قبل البرنامج",
        reminderAtStart: "عند البدء",
        reminderMinBefore: (n: number) =>
            plural("ar", n, {
                zero: `قبل ${n} دقيقة`,
                one: `قبل ${n} دقيقة`,
                two: `قبل ${n} دقيقة`,
                few: `قبل ${n} دقائق`,
                many: `قبل ${n} دقيقة`,
                other: `قبل ${n} دقيقة`,
            }),
        guideDays: "أيام الدليل المحفوظة",
        days: (n: number) =>
            plural("ar", n, {
                zero: `${n} يوم`,
                one: `${n} يوم`,
                two: `${n} يوم`,
                few: `${n} أيام`,
                many: `${n} يوم`,
                other: `${n} يوم`,
            }),
        refreshEvery: "التحديث كل",
        refreshOff: "إيقاف",
        refreshEveryHours: (n: number) =>
            plural("ar", n, {
                zero: `كل ${n} ساعة`,
                one: "كل ساعة",
                two: "كل ساعتين",
                few: `كل ${n} ساعات`,
                many: `كل ${n} ساعة`,
                other: `كل ${n} ساعة`,
            }),
        searchSettings: "البحث في الإعدادات",
        searchSettingsNothing: (query: string) => `لم يُعثر على شيء لـ "${query}"`,
    },
    hi: {
        recordPadding: "रिकॉर्डिंग जल्दी शुरू और देर से खत्म करें",
        recordPaddingOff: "समय पर",
        recordPaddingMin: (n: number) => plural("hi", n, { one: `दोनों ओर ${n} मिनट`, other: `दोनों ओर ${n} मिनट` }),
        reminderLead: "कार्यक्रम से पहले याद दिलाएं",
        reminderAtStart: "शुरू होने पर",
        reminderMinBefore: (n: number) => plural("hi", n, { one: `${n} मिनट पहले`, other: `${n} मिनट पहले` }),
        guideDays: "गाइड के कितने दिन रखें",
        days: (n: number) => plural("hi", n, { one: `${n} दिन`, other: `${n} दिन` }),
        refreshEvery: "रिफ़्रेश हर",
        refreshOff: "बंद",
        refreshEveryHours: (n: number) => plural("hi", n, { one: `हर ${n} घंटे में`, other: `हर ${n} घंटे में` }),
        searchSettings: "सेटिंग खोजें",
        searchSettingsNothing: (query: string) => `"${query}" के लिए कुछ नहीं मिला`,
    },
    zh: {
        recordPadding: "录制提前开始、延后结束",
        recordPaddingOff: "准时",
        recordPaddingMin: (n: number) => plural("zh", n, { other: `前后各 ${n} 分钟` }),
        reminderLead: "节目开始前提醒我",
        reminderAtStart: "开始时",
        reminderMinBefore: (n: number) => plural("zh", n, { other: `提前 ${n} 分钟` }),
        guideDays: "保留节目单天数",
        days: (n: number) => plural("zh", n, { other: `${n} 天` }),
        refreshEvery: "刷新间隔",
        refreshOff: "关闭",
        refreshEveryHours: (n: number) => plural("zh", n, { other: `每 ${n} 小时` }),
        searchSettings: "搜索设置",
        searchSettingsNothing: (query: string) => `未找到“${query}”`,
    },
};

function detectLanguage(): Language {
    if (typeof navigator === "undefined") return "en";
    return pickLanguage(navigator.languages?.length ? [...navigator.languages] : [navigator.language]);
}

export const sc: SmallSettingsCopy = SMALL_SETTINGS_COPY[detectLanguage()];
