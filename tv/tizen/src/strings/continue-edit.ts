// Continue watching › Edit's words (tv-parity.md) in every language, Android's own wording (ContinueEdit.kt). They
// sit in this one table rather than each language's file because only the Edit dialog, loaded when it opens, reads
// them: the first-paint bundle stays inside its budget for 2020 TVs (scripts/check-build.mjs). The chip's "Edit" is
// `continueEdit` in each language's file. A new line here needs every language; the type and strings.test.ts check.
import type { Language } from "@tuned/shared/i18n";

export interface ContinueEditWords {
    continueRemoveNamed: (name: string) => string;
    continueClearAll: string;
    continueClearTitle: string;
    continueClearBody: string;
    continueClear: string;
}

export const CONTINUE_EDIT: Record<Language, ContinueEditWords> = {
    en: {
        continueRemoveNamed: (name: string) => `Remove ${name} from Continue watching`,
        continueClearAll: "Clear all",
        continueClearTitle: "Clear Continue watching?",
        continueClearBody: "Tuned forgets where you stopped in each of these. Anything you finished stays marked as watched.",
        continueClear: "Clear",
    },
    es: {
        continueRemoveNamed: (name: string) => `Quitar ${name} de Seguir viendo`,
        continueClearAll: "Borrar todo",
        continueClearTitle: "¿Vaciar Seguir viendo?",
        continueClearBody: "Tuned olvidará dónde te quedaste en cada uno. Lo que terminaste sigue marcado como visto.",
        continueClear: "Vaciar",
    },
    pt: {
        continueRemoveNamed: (name: string) => `Remover ${name} de Continuar assistindo`,
        continueClearAll: "Limpar tudo",
        continueClearTitle: "Limpar Continuar assistindo?",
        continueClearBody: "O Tuned esquece onde você parou em cada um. O que você terminou continua marcado como assistido.",
        continueClear: "Limpar",
    },
    fr: {
        continueRemoveNamed: (name: string) => `Retirer ${name} de Reprendre la lecture`,
        continueClearAll: "Tout effacer",
        continueClearTitle: "Vider Reprendre la lecture ?",
        continueClearBody: "Tuned oublie où vous vous êtes arrêté pour chacun. Ce que vous avez terminé reste marqué comme vu.",
        continueClear: "Vider",
    },
    de: {
        continueRemoveNamed: (name: string) => `${name} aus Weiterschauen entfernen`,
        continueClearAll: "Alle löschen",
        continueClearTitle: "Weiterschauen leeren?",
        continueClearBody:
            "Tuned vergisst, wo du bei diesen Titeln aufgehört hast. Was du zu Ende geschaut hast, bleibt als gesehen markiert.",
        continueClear: "Leeren",
    },
    it: {
        continueRemoveNamed: (name: string) => `Rimuovi ${name} da Continua a guardare`,
        continueClearAll: "Cancella tutto",
        continueClearTitle: "Svuotare Continua a guardare?",
        continueClearBody: "Tuned dimentica dove ti eri fermato in ciascuno. Ciò che hai finito resta segnato come visto.",
        continueClear: "Svuota",
    },
    tr: {
        continueRemoveNamed: (name: string) => `${name} öğesini İzlemeye devam et listesinden kaldır`,
        continueClearAll: "Tümünü temizle",
        continueClearTitle: "İzlemeye devam et temizlensin mi?",
        continueClearBody: "Tuned bunların her birinde nerede kaldığını unutur. Bitirdiklerin izlendi olarak işaretli kalır.",
        continueClear: "Temizle",
    },
    ru: {
        continueRemoveNamed: (name: string) => `Убрать «${name}» из «Продолжить просмотр»`,
        continueClearAll: "Очистить всё",
        continueClearTitle: "Очистить «Продолжить просмотр»?",
        continueClearBody: "Tuned забудет, где вы остановились в каждом из них. Досмотренное останется отмеченным как просмотренное.",
        continueClear: "Очистить",
    },
    pl: {
        continueRemoveNamed: (name: string) => `Usuń ${name} z Oglądaj dalej`,
        continueClearAll: "Wyczyść wszystko",
        continueClearTitle: "Wyczyścić Oglądaj dalej?",
        continueClearBody: "Tuned zapomni, gdzie skończyłeś w każdym z nich. To, co obejrzałeś do końca, zostaje oznaczone jako obejrzane.",
        continueClear: "Wyczyść",
    },
    ar: {
        continueRemoveNamed: (name: string) => `إزالة ${name} من متابعة المشاهدة`,
        continueClearAll: "مسح الكل",
        continueClearTitle: "مسح متابعة المشاهدة؟",
        continueClearBody: "سينسى Tuned أين توقفت في كل منها. ما أنهيته يبقى معلّمًا كمُشاهَد.",
        continueClear: "مسح",
    },
    hi: {
        continueRemoveNamed: (name: string) => `${name} को देखना जारी रखें से हटाएँ`,
        continueClearAll: "सब साफ़ करें",
        continueClearTitle: "देखना जारी रखें साफ़ करें?",
        continueClearBody: "Tuned भूल जाएगा कि आप इनमें से हर एक में कहाँ रुके थे। जो आपने पूरा देखा, वह देखा हुआ ही रहेगा।",
        continueClear: "साफ़ करें",
    },
    zh: {
        continueRemoveNamed: (name: string) => `从继续观看中移除 ${name}`,
        continueClearAll: "全部清除",
        continueClearTitle: "清空继续观看？",
        continueClearBody: "Tuned 会忘记你在这些内容中看到的位置。已看完的内容仍标记为已观看。",
        continueClear: "清空",
    },
};
