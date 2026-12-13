// Settings › Order groups copy, imported only by that screen and Settings (lazy chunks), so the first-paint
// strings pack stays under the Chromium 69 budget (scripts/check-build.mjs).
import { pickLanguage, type Language } from "@tuned/shared/i18n";

const en = {
    orderGroups: "Order groups",
    orderGroupsSummary: "Reorder Live TV, Movies and Shows category chips",
    orderGroupsHint: "Pinned groups stay at the front. Reorder the rest here. New groups after a refresh appear at the end.",
    orderGroupsEmpty: "No groups in this section yet.",
};

export type OrderGroupsCopy = typeof en;

export const ORDER_GROUPS_COPY: Record<Language, OrderGroupsCopy> = {
    en,
    es: {
        orderGroups: "Ordenar grupos",
        orderGroupsSummary: "Reordena las categorías de TV en directo, Películas y Series",
        orderGroupsHint:
            "Los grupos fijados se quedan al frente. Reordena el resto aquí. Los grupos nuevos tras una actualización aparecen al final.",
        orderGroupsEmpty: "Aún no hay grupos en esta sección.",
    },
    pt: {
        orderGroups: "Ordenar grupos",
        orderGroupsSummary: "Reordene as categorias de TV ao vivo, Filmes e Séries",
        orderGroupsHint: "Grupos fixados ficam na frente. Reordene o resto aqui. Novos grupos após uma atualização aparecem no fim.",
        orderGroupsEmpty: "Ainda não há grupos nesta seção.",
    },
    fr: {
        orderGroups: "Ordonner les groupes",
        orderGroupsSummary: "Réordonner les catégories TV en direct, Films et Séries",
        orderGroupsHint:
            "Les groupes épinglés restent devant. Réordonnez le reste ici. Les nouveaux groupes après une actualisation apparaissent à la fin.",
        orderGroupsEmpty: "Aucun groupe dans cette section pour l'instant.",
    },
    de: {
        orderGroups: "Gruppen sortieren",
        orderGroupsSummary: "Live-TV-, Film- und Serien-Kategorien neu ordnen",
        orderGroupsHint:
            "Angepinnte Gruppen bleiben vorne. Ordne den Rest hier. Neue Gruppen nach einer Aktualisierung erscheinen am Ende.",
        orderGroupsEmpty: "Noch keine Gruppen in diesem Bereich.",
    },
    it: {
        orderGroups: "Ordina gruppi",
        orderGroupsSummary: "Riordina le categorie di Live TV, Film e Serie",
        orderGroupsHint:
            "I gruppi fissati restano in cima. Riordina il resto qui. I nuovi gruppi dopo un aggiornamento compaiono in fondo.",
        orderGroupsEmpty: "Nessun gruppo in questa sezione ancora.",
    },
    tr: {
        orderGroups: "Grupları sırala",
        orderGroupsSummary: "Canlı TV, Filmler ve Diziler kategori çiplerini yeniden sırala",
        orderGroupsHint: "Sabitlenen gruplar önde kalır. Gerisini burada sırala. Yenilemeden sonra yeni gruplar sonda görünür.",
        orderGroupsEmpty: "Bu bölümde henüz grup yok.",
    },
    ru: {
        orderGroups: "Порядок групп",
        orderGroupsSummary: "Измените порядок категорий Live TV, Фильмов и Сериалов",
        orderGroupsHint:
            "Закреплённые группы остаются впереди. Остальные упорядочьте здесь. Новые группы после обновления появляются в конце.",
        orderGroupsEmpty: "В этом разделе пока нет групп.",
    },
    pl: {
        orderGroups: "Kolejność grup",
        orderGroupsSummary: "Zmień kolejność kategorii TV na żywo, Filmów i Seriali",
        orderGroupsHint: "Przypięte grupy zostają na początku. Resztę uporządkuj tutaj. Nowe grupy po odświeżeniu pojawiają się na końcu.",
        orderGroupsEmpty: "W tej sekcji nie ma jeszcze grup.",
    },
    ar: {
        orderGroups: "ترتيب المجموعات",
        orderGroupsSummary: "أعد ترتيب فئات التلفاز المباشر والأفلام والمسلسلات",
        orderGroupsHint: "المجموعات المثبّتة تبقى في المقدمة. رتّب الباقي هنا. المجموعات الجديدة بعد التحديث تظهر في النهاية.",
        orderGroupsEmpty: "لا توجد مجموعات في هذا القسم بعد.",
    },
    hi: {
        orderGroups: "समूहों का क्रम",
        orderGroupsSummary: "लाइव टीवी, फ़िल्में और शो श्रेणी चिप्स का क्रम बदलें",
        orderGroupsHint: "पिन किए समूह आगे रहते हैं। बाकी यहाँ क्रमबद्ध करें। रीफ़्रेश के बाद नए समूह अंत में आते हैं।",
        orderGroupsEmpty: "इस अनुभाग में अभी कोई समूह नहीं है।",
    },
    zh: {
        orderGroups: "排序分组",
        orderGroupsSummary: "调整直播、电影和剧集分类芯片的顺序",
        orderGroupsHint: "置顶分组仍在最前。在此调整其余顺序。刷新后新增分组会出现在末尾。",
        orderGroupsEmpty: "此部分尚无分组。",
    },
};

function deviceLanguages(): string[] {
    if (typeof navigator === "undefined") return [];
    return navigator.languages?.length ? [...navigator.languages] : [navigator.language];
}

/** The TV's language, same pick as `strings.ts`. */
export const og: OrderGroupsCopy = ORDER_GROUPS_COPY[pickLanguage(deviceLanguages())];
