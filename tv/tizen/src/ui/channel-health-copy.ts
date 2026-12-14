// Channel health and Send to Tuned copy: imported only by Settings › Channel health / App log (lazy chunks) so the
// first-paint strings pack stays under the Chromium 69 budget (scripts/check-build.mjs).
import { pickLanguage, type Language } from "@tuned/shared/i18n";

const en = {
    logSend: "Send to Tuned",
    logSending: "Sending this log and this device's details…",
    logSent: "Sent to Tuned",
    logSendFailed: "Couldn't send to Tuned. Try again.",
    healthTitle: "Channel health",
    healthSummary: "Scan every channel and hide the ones that keep failing",
    healthHelp:
        "A scan tries every live channel, one at a time, the way an old TV scanned for stations. If the internet drops or the server stops answering, the scan waits or stops instead of blaming channels. A channel is hidden only after failing in two scans at least six hours apart, and comes back as soon as a scan finds it working.",
    healthScanNow: "Scan channels",
    healthStop: "Stop scan",
    healthStarting: "Starting the scan…",
    healthWhileScanning: "The scan pauses while you watch something, so only one stream is ever open.",
    healthLastScan: (when: string) => `Last scan ${when}`,
    healthProgress: (done: number, total: number) =>
        `${done.toLocaleString("en-CA")} of ${total.toLocaleString("en-CA")} ${total === 1 ? "channel" : "channels"}`,
    healthWorking: (n: number) => `${n.toLocaleString("en-CA")} working`,
    healthFailed: (n: number) => `${n.toLocaleString("en-CA")} failed`,
    healthUnsure: (n: number) => `${n.toLocaleString("en-CA")} not judged`,
    healthScanHidden: (n: number) => `${n.toLocaleString("en-CA")} hidden`,
    healthScanRestored: (n: number) => `${n.toLocaleString("en-CA")} restored`,
    healthStoppedInternet: "The scan stopped because the internet was down. No channels were blamed for it.",
    healthStoppedServer: "The scan stopped because the server wasn't sending any streams. No channels were blamed for it.",
    healthStoppedBusy: "The scan stopped because your account was using all its connections, probably on another device. Try again later.",
    healthHideDead: "Hide channels that keep failing",
    healthHideDeadSummary: "Turn off to show every channel, including the ones scans hid",
    healthHideFailedOnPlay: "Hide channels that won't play",
    healthHideFailedOnPlaySummary:
        "When a channel won't load while your internet and the service work (another channel plays fine), hide it at once. It comes back when a scan finds it working, or with Show again below.",
    healthHidePlaceholders: "Hide empty event channels",
    healthHidePlaceholdersSummary: 'Leaves out slots named like "No event streaming" until the provider names a real event',
    healthHidden: (n: number) => `${n.toLocaleString("en-CA")} hidden ${n === 1 ? "channel" : "channels"}`,
    healthOnce: (n: number) =>
        `${n.toLocaleString("en-CA")} ${n === 1 ? "channel" : "channels"} failed but ${n === 1 ? "is" : "are"} still shown`,
    healthShowAgain: "Show again",
    healthReasonHttp: "the server said it's not available",
    healthReasonNoData: "no picture arrived",
    healthReasonNotVideo: "an error page instead of video",
    healthReasonTimeout: "no answer in time",
    healthReasonConnection: "couldn't connect",
    healthReasonAccount: "refused by the account",
    healthReasonPlayback: "wouldn't play",
};

export type ChannelHealthCopy = {
    readonly logSend: string;
    readonly logSending: string;
    readonly logSent: string;
    readonly logSendFailed: string;
    readonly healthTitle: string;
    readonly healthSummary: string;
    readonly healthHelp: string;
    readonly healthScanNow: string;
    readonly healthStop: string;
    readonly healthStarting: string;
    readonly healthWhileScanning: string;
    readonly healthLastScan: (when: string) => string;
    readonly healthProgress: (done: number, total: number) => string;
    readonly healthWorking: (n: number) => string;
    readonly healthFailed: (n: number) => string;
    readonly healthUnsure: (n: number) => string;
    readonly healthScanHidden: (n: number) => string;
    readonly healthScanRestored: (n: number) => string;
    readonly healthStoppedInternet: string;
    readonly healthStoppedServer: string;
    readonly healthStoppedBusy: string;
    readonly healthHideDead: string;
    readonly healthHideDeadSummary: string;
    readonly healthHideFailedOnPlay: string;
    readonly healthHideFailedOnPlaySummary: string;
    readonly healthHidePlaceholders: string;
    readonly healthHidePlaceholdersSummary: string;
    readonly healthHidden: (n: number) => string;
    readonly healthOnce: (n: number) => string;
    readonly healthShowAgain: string;
    readonly healthReasonHttp: string;
    readonly healthReasonNoData: string;
    readonly healthReasonNotVideo: string;
    readonly healthReasonTimeout: string;
    readonly healthReasonConnection: string;
    readonly healthReasonAccount: string;
    readonly healthReasonPlayback: string;
};

const packs: Record<Language, ChannelHealthCopy> = {
    en,
    es: {
        logSend: "Enviar a Tuned",
        logSending: "Enviando este registro y los detalles de este dispositivo…",
        logSent: "Enviado a Tuned",
        logSendFailed: "No se pudo enviar a Tuned. Inténtalo de nuevo.",
        healthTitle: "Estado de los canales",
        healthSummary: "Escanea cada canal y oculta los que fallan una y otra vez",
        healthHelp:
            "Un escaneo prueba cada canal en directo, uno a uno, como las televisiones antiguas buscaban emisoras. Si se cae internet o el servidor deja de responder, el escaneo espera o se detiene en lugar de culpar a los canales. Un canal solo se oculta tras fallar en dos escaneos separados al menos seis horas, y vuelve en cuanto un escaneo lo encuentra funcionando.",
        healthScanNow: "Escanear canales",
        healthStop: "Detener escaneo",
        healthStarting: "Iniciando el escaneo…",
        healthWhileScanning: "El escaneo se pausa mientras miras algo, para que solo haya un stream abierto.",
        healthLastScan: (when: string) => `Último escaneo ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("es")} de ${total.toLocaleString("es")} ${total === 1 ? "canal" : "canales"}`,
        healthWorking: (n: number) => `${n.toLocaleString("es")} funcionando`,
        healthFailed: (n: number) => `${n.toLocaleString("es")} fallaron`,
        healthUnsure: (n: number) => `${n.toLocaleString("es")} sin juzgar`,
        healthScanHidden: (n: number) => `${n.toLocaleString("es")} ocultos`,
        healthScanRestored: (n: number) => `${n.toLocaleString("es")} restaurados`,
        healthStoppedInternet: "El escaneo se detuvo porque no había internet. No se culpó a ningún canal.",
        healthStoppedServer: "El escaneo se detuvo porque el servidor no enviaba streams. No se culpó a ningún canal.",
        healthStoppedBusy:
            "El escaneo se detuvo porque tu cuenta usaba todas sus conexiones, probablemente en otro dispositivo. Inténtalo más tarde.",
        healthHideDead: "Ocultar canales que fallan siempre",
        healthHideDeadSummary: "Desactívalo para mostrar todos los canales, incluidos los que ocultaron los escaneos",
        healthHideFailedOnPlay: "Ocultar canales que no se reproducen",
        healthHideFailedOnPlaySummary:
            "Cuando un canal no carga mientras internet y el servicio funcionan (otro canal va bien), ocúltalo al momento. Vuelve cuando un escaneo lo encuentra funcionando, o con Mostrar de nuevo abajo.",
        healthHidePlaceholders: "Ocultar canales de eventos vacíos",
        healthHidePlaceholdersSummary:
            "Deja fuera las ranuras con nombres como “No event streaming” hasta que el proveedor nombre un evento real",
        healthHidden: (n: number) => `${n.toLocaleString("es")} ${n === 1 ? "canal oculto" : "canales ocultos"}`,
        healthOnce: (n: number) =>
            `${n.toLocaleString("es")} ${n === 1 ? "canal falló pero sigue visible" : "canales fallaron pero siguen visibles"}`,
        healthShowAgain: "Mostrar de nuevo",
        healthReasonHttp: "el servidor dijo que no está disponible",
        healthReasonNoData: "no llegó ninguna imagen",
        healthReasonNotVideo: "una página de error en lugar de vídeo",
        healthReasonTimeout: "sin respuesta a tiempo",
        healthReasonConnection: "no se pudo conectar",
        healthReasonAccount: "rechazado por la cuenta",
        healthReasonPlayback: "no se reprodujo",
    },
    pt: {
        logSend: "Enviar para o Tuned",
        logSending: "A enviar este registo e os detalhes deste dispositivo…",
        logSent: "Enviado para o Tuned",
        logSendFailed: "Não foi possível enviar para o Tuned. Tente de novo.",
        healthTitle: "Estado dos canais",
        healthSummary: "Analisar cada canal e ocultar os que falham sempre",
        healthHelp:
            "Uma análise testa cada canal em direto, um de cada vez, como as TVs antigas procuravam estações. Se a internet cair ou o servidor deixar de responder, a análise espera ou para em vez de culpar os canais. Um canal só é ocultado depois de falhar em duas análises com pelo menos seis horas de intervalo, e volta assim que uma análise o encontra a funcionar.",
        healthScanNow: "Analisar canais",
        healthStop: "Parar análise",
        healthStarting: "A iniciar a análise…",
        healthWhileScanning: "A análise pausa enquanto assiste a algo, para só haver um stream aberto.",
        healthLastScan: (when: string) => `Última análise ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("pt")} de ${total.toLocaleString("pt")} ${total === 1 ? "canal" : "canais"}`,
        healthWorking: (n: number) => `${n.toLocaleString("pt")} a funcionar`,
        healthFailed: (n: number) => `${n.toLocaleString("pt")} falharam`,
        healthUnsure: (n: number) => `${n.toLocaleString("pt")} sem julgamento`,
        healthScanHidden: (n: number) => `${n.toLocaleString("pt")} ocultos`,
        healthScanRestored: (n: number) => `${n.toLocaleString("pt")} restaurados`,
        healthStoppedInternet: "A análise parou porque a internet estava em baixo. Nenhum canal foi culpado.",
        healthStoppedServer: "A análise parou porque o servidor não enviava streams. Nenhum canal foi culpado.",
        healthStoppedBusy:
            "A análise parou porque a sua conta usava todas as ligações, provavelmente noutro dispositivo. Tente mais tarde.",
        healthHideDead: "Ocultar canais que falham sempre",
        healthHideDeadSummary: "Desative para mostrar todos os canais, incluindo os que as análises ocultaram",
        healthHideFailedOnPlay: "Ocultar canais que não reproduzem",
        healthHideFailedOnPlaySummary:
            "Quando um canal não carrega enquanto a internet e o serviço funcionam (outro canal reproduz bem), ocultá-lo de imediato. Volta quando uma análise o encontra a funcionar, ou com Mostrar de novo abaixo.",
        healthHidePlaceholders: "Ocultar canais de eventos vazios",
        healthHidePlaceholdersSummary: "Exclui slots com nomes como “No event streaming” até o fornecedor nomear um evento real",
        healthHidden: (n: number) => `${n.toLocaleString("pt")} ${n === 1 ? "canal oculto" : "canais ocultos"}`,
        healthOnce: (n: number) =>
            `${n.toLocaleString("pt")} ${n === 1 ? "canal falhou mas continua visível" : "canais falharam mas continuam visíveis"}`,
        healthShowAgain: "Mostrar de novo",
        healthReasonHttp: "o servidor disse que não está disponível",
        healthReasonNoData: "nenhuma imagem chegou",
        healthReasonNotVideo: "uma página de erro em vez de vídeo",
        healthReasonTimeout: "sem resposta a tempo",
        healthReasonConnection: "não foi possível ligar",
        healthReasonAccount: "recusado pela conta",
        healthReasonPlayback: "não reproduziu",
    },
    fr: {
        logSend: "Envoyer à Tuned",
        logSending: "Envoi de ce journal et des détails de cet appareil…",
        logSent: "Envoyé à Tuned",
        logSendFailed: "Impossible d'envoyer à Tuned. Réessayez.",
        healthTitle: "État des chaînes",
        healthSummary: "Analyser chaque chaîne et masquer celles qui échouent sans cesse",
        healthHelp:
            "Une analyse essaie chaque chaîne en direct, une à la fois, comme les vieilles TV cherchaient les stations. Si internet coupe ou si le serveur ne répond plus, l'analyse attend ou s'arrête au lieu d'accuser les chaînes. Une chaîne n'est masquée qu'après avoir échoué à deux analyses espacées d'au moins six heures, et revient dès qu'une analyse la trouve fonctionnelle.",
        healthScanNow: "Analyser les chaînes",
        healthStop: "Arrêter l'analyse",
        healthStarting: "Démarrage de l'analyse…",
        healthWhileScanning: "L'analyse se met en pause pendant que vous regardez, pour qu'un seul flux soit ouvert.",
        healthLastScan: (when: string) => `Dernière analyse ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("fr")} sur ${total.toLocaleString("fr")} ${total === 1 ? "chaîne" : "chaînes"}`,
        healthWorking: (n: number) => `${n.toLocaleString("fr")} fonctionnent`,
        healthFailed: (n: number) => `${n.toLocaleString("fr")} en échec`,
        healthUnsure: (n: number) => `${n.toLocaleString("fr")} non jugées`,
        healthScanHidden: (n: number) => `${n.toLocaleString("fr")} masquées`,
        healthScanRestored: (n: number) => `${n.toLocaleString("fr")} restaurées`,
        healthStoppedInternet: "L'analyse s'est arrêtée parce qu'internet était coupé. Aucune chaîne n'a été accusée.",
        healthStoppedServer: "L'analyse s'est arrêtée parce que le serveur n'envoyait aucun flux. Aucune chaîne n'a été accusée.",
        healthStoppedBusy:
            "L'analyse s'est arrêtée parce que votre compte utilisait toutes ses connexions, probablement sur un autre appareil. Réessayez plus tard.",
        healthHideDead: "Masquer les chaînes qui échouent sans cesse",
        healthHideDeadSummary: "Désactivez pour afficher toutes les chaînes, y compris celles masquées par les analyses",
        healthHideFailedOnPlay: "Masquer les chaînes qui ne se lisent pas",
        healthHideFailedOnPlaySummary:
            "Quand une chaîne ne charge pas alors qu'internet et le service fonctionnent (une autre chaîne lit bien), la masquer tout de suite. Elle revient quand une analyse la trouve fonctionnelle, ou avec Afficher à nouveau ci-dessous.",
        healthHidePlaceholders: "Masquer les chaînes d'événements vides",
        healthHidePlaceholdersSummary:
            "Exclut les créneaux nommés comme « No event streaming » jusqu'à ce que le fournisseur nomme un vrai événement",
        healthHidden: (n: number) => `${n.toLocaleString("fr")} ${n === 1 ? "chaîne masquée" : "chaînes masquées"}`,
        healthOnce: (n: number) =>
            `${n.toLocaleString("fr")} ${n === 1 ? "chaîne a échoué mais reste affichée" : "chaînes ont échoué mais restent affichées"}`,
        healthShowAgain: "Afficher à nouveau",
        healthReasonHttp: "le serveur a dit qu'elle n'est pas disponible",
        healthReasonNoData: "aucune image n'est arrivée",
        healthReasonNotVideo: "une page d'erreur au lieu de la vidéo",
        healthReasonTimeout: "pas de réponse à temps",
        healthReasonConnection: "connexion impossible",
        healthReasonAccount: "refusée par le compte",
        healthReasonPlayback: "ne s'est pas lue",
    },
    de: {
        logSend: "An Tuned senden",
        logSending: "Dieses Protokoll und die Gerätedetails werden gesendet…",
        logSent: "An Tuned gesendet",
        logSendFailed: "Konnte nicht an Tuned senden. Erneut versuchen.",
        healthTitle: "Senderzustand",
        healthSummary: "Jeden Sender prüfen und dauerhaft ausfallende ausblenden",
        healthHelp:
            "Ein Scan prüft jeden Live-Sender einzeln, wie früher Fernseher nach Stationen suchten. Wenn das Internet ausfällt oder der Server nicht antwortet, wartet oder stoppt der Scan, statt Sender zu beschuldigen. Ein Sender wird erst nach Fehlern in zwei Scans mit mindestens sechs Stunden Abstand ausgeblendet und kommt zurück, sobald ein Scan ihn wieder funktionsfähig findet.",
        healthScanNow: "Sender scannen",
        healthStop: "Scan stoppen",
        healthStarting: "Scan wird gestartet…",
        healthWhileScanning: "Der Scan pausiert, während du etwas schaust, damit nur ein Stream offen ist.",
        healthLastScan: (when: string) => `Letzter Scan ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("de")} von ${total.toLocaleString("de")} ${total === 1 ? "Sender" : "Sendern"}`,
        healthWorking: (n: number) => `${n.toLocaleString("de")} funktionieren`,
        healthFailed: (n: number) => `${n.toLocaleString("de")} fehlgeschlagen`,
        healthUnsure: (n: number) => `${n.toLocaleString("de")} nicht bewertet`,
        healthScanHidden: (n: number) => `${n.toLocaleString("de")} ausgeblendet`,
        healthScanRestored: (n: number) => `${n.toLocaleString("de")} wiederhergestellt`,
        healthStoppedInternet: "Der Scan stoppte, weil das Internet ausgefallen war. Kein Sender wurde dafür verantwortlich gemacht.",
        healthStoppedServer: "Der Scan stoppte, weil der Server keine Streams sendete. Kein Sender wurde dafür verantwortlich gemacht.",
        healthStoppedBusy:
            "Der Scan stoppte, weil dein Konto alle Verbindungen nutzte, vermutlich auf einem anderen Gerät. Später erneut versuchen.",
        healthHideDead: "Dauerhaft ausfallende Sender ausblenden",
        healthHideDeadSummary: "Ausschalten, um alle Sender zu zeigen, auch die vom Scan ausgeblendeten",
        healthHideFailedOnPlay: "Nicht spielbare Sender ausblenden",
        healthHideFailedOnPlaySummary:
            "Wenn ein Sender nicht lädt, während Internet und Dienst funktionieren (ein anderer Sender spielt), sofort ausblenden. Er kommt zurück, wenn ein Scan ihn findet, oder mit Erneut anzeigen unten.",
        healthHidePlaceholders: "Leere Event-Sender ausblenden",
        healthHidePlaceholdersSummary: "Lässt Slots mit Namen wie „No event streaming“ weg, bis der Anbieter ein echtes Event nennt",
        healthHidden: (n: number) => `${n.toLocaleString("de")} ausgeblendete ${n === 1 ? "Sender" : "Sender"}`,
        healthOnce: (n: number) =>
            `${n.toLocaleString("de")} ${n === 1 ? "Sender ist fehlgeschlagen, wird aber noch gezeigt" : "Sender sind fehlgeschlagen, werden aber noch gezeigt"}`,
        healthShowAgain: "Erneut anzeigen",
        healthReasonHttp: "der Server sagte, er sei nicht verfügbar",
        healthReasonNoData: "kein Bild angekommen",
        healthReasonNotVideo: "eine Fehlerseite statt Video",
        healthReasonTimeout: "keine Antwort rechtzeitig",
        healthReasonConnection: "Verbindung fehlgeschlagen",
        healthReasonAccount: "vom Konto abgelehnt",
        healthReasonPlayback: "ließ sich nicht abspielen",
    },
    it: {
        logSend: "Invia a Tuned",
        logSending: "Invio di questo registro e dei dettagli del dispositivo…",
        logSent: "Inviato a Tuned",
        logSendFailed: "Impossibile inviare a Tuned. Riprova.",
        healthTitle: "Stato dei canali",
        healthSummary: "Scansiona ogni canale e nascondi quelli che falliscono di continuo",
        healthHelp:
            "Una scansione prova ogni canale in diretta, uno alla volta, come le vecchie TV cercavano le stazioni. Se internet cade o il server smette di rispondere, la scansione attende o si ferma invece di dare la colpa ai canali. Un canale viene nascosto solo dopo aver fallito in due scansioni a distanza di almeno sei ore, e torna non appena una scansione lo trova funzionante.",
        healthScanNow: "Scansiona canali",
        healthStop: "Interrompi scansione",
        healthStarting: "Avvio della scansione…",
        healthWhileScanning: "La scansione si mette in pausa mentre guardi qualcosa, così c'è sempre un solo stream aperto.",
        healthLastScan: (when: string) => `Ultima scansione ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("it")} di ${total.toLocaleString("it")} ${total === 1 ? "canale" : "canali"}`,
        healthWorking: (n: number) => `${n.toLocaleString("it")} funzionanti`,
        healthFailed: (n: number) => `${n.toLocaleString("it")} non riusciti`,
        healthUnsure: (n: number) => `${n.toLocaleString("it")} non giudicati`,
        healthScanHidden: (n: number) => `${n.toLocaleString("it")} nascosti`,
        healthScanRestored: (n: number) => `${n.toLocaleString("it")} ripristinati`,
        healthStoppedInternet: "La scansione si è fermata perché internet non funzionava. Nessun canale è stato incolpato.",
        healthStoppedServer: "La scansione si è fermata perché il server non inviava stream. Nessun canale è stato incolpato.",
        healthStoppedBusy:
            "La scansione si è fermata perché il tuo account usava tutte le connessioni, probabilmente su un altro dispositivo. Riprova più tardi.",
        healthHideDead: "Nascondi i canali che falliscono di continuo",
        healthHideDeadSummary: "Disattiva per mostrare tutti i canali, inclusi quelli nascosti dalle scansioni",
        healthHideFailedOnPlay: "Nascondi i canali che non si riproducono",
        healthHideFailedOnPlaySummary:
            "Quando un canale non si carica mentre internet e il servizio funzionano (un altro canale va bene), viene nascosto subito. Torna quando una scansione lo trova funzionante, o con Mostra di nuovo qui sotto.",
        healthHidePlaceholders: "Nascondi i canali evento vuoti",
        healthHidePlaceholdersSummary: "Esclude gli slot con nomi come “No event streaming” finché il provider non indica un evento reale",
        healthHidden: (n: number) => `${n.toLocaleString("it")} ${n === 1 ? "canale nascosto" : "canali nascosti"}`,
        healthOnce: (n: number) =>
            `${n.toLocaleString("it")} ${n === 1 ? "canale non è riuscito ma è ancora mostrato" : "canali non sono riusciti ma sono ancora mostrati"}`,
        healthShowAgain: "Mostra di nuovo",
        healthReasonHttp: "il server ha detto che non è disponibile",
        healthReasonNoData: "nessuna immagine ricevuta",
        healthReasonNotVideo: "una pagina di errore invece del video",
        healthReasonTimeout: "nessuna risposta in tempo",
        healthReasonConnection: "connessione non riuscita",
        healthReasonAccount: "rifiutato dall'account",
        healthReasonPlayback: "non si è riprodotto",
    },
    tr: {
        logSend: "Tuned'a gönder",
        logSending: "Bu günlük ve cihaz ayrıntıları gönderiliyor…",
        logSent: "Tuned'a gönderildi",
        logSendFailed: "Tuned'a gönderilemedi. Yeniden dene.",
        healthTitle: "Kanal sağlığı",
        healthSummary: "Her kanalı tara ve sürekli başarısız olanları gizle",
        healthHelp:
            "Bir tarama, eski televizyonların istasyon araması gibi, her canlı kanalı sırayla dener. İnternet kesilirse veya sunucu yanıt vermeyi bırakırsa tarama kanalları suçlamak yerine bekler ya da durur. Bir kanal yalnızca en az altı saat arayla yapılan iki taramada başarısız olursa gizlenir ve bir tarama onu çalışır bulur bulmaz geri gelir.",
        healthScanNow: "Kanalları tara",
        healthStop: "Taramayı durdur",
        healthStarting: "Tarama başlatılıyor…",
        healthWhileScanning: "Bir şey izlerken tarama duraklar, böylece her zaman yalnızca bir yayın açık olur.",
        healthLastScan: (when: string) => `Son tarama ${when}`,
        healthProgress: (done: number, total: number) => `${done.toLocaleString("tr")} / ${total.toLocaleString("tr")} kanal`,
        healthWorking: (n: number) => `${n.toLocaleString("tr")} çalışıyor`,
        healthFailed: (n: number) => `${n.toLocaleString("tr")} başarısız`,
        healthUnsure: (n: number) => `${n.toLocaleString("tr")} değerlendirilmedi`,
        healthScanHidden: (n: number) => `${n.toLocaleString("tr")} gizlendi`,
        healthScanRestored: (n: number) => `${n.toLocaleString("tr")} geri geldi`,
        healthStoppedInternet: "İnternet kesildiği için tarama durdu. Bunun için hiçbir kanal suçlanmadı.",
        healthStoppedServer: "Sunucu hiç yayın göndermediği için tarama durdu. Bunun için hiçbir kanal suçlanmadı.",
        healthStoppedBusy:
            "Hesabın tüm bağlantılarını kullandığı için tarama durdu, büyük olasılıkla başka bir cihazda. Daha sonra tekrar dene.",
        healthHideDead: "Sürekli başarısız olan kanalları gizle",
        healthHideDeadSummary: "Taramaların gizledikleri dâhil tüm kanalları göstermek için kapat",
        healthHideFailedOnPlay: "Oynatılamayan kanalları gizle",
        healthHideFailedOnPlaySummary:
            "İnternetin ve hizmet çalışırken (başka bir kanal sorunsuz oynuyor) bir kanal yüklenmezse hemen gizlenir. Bir tarama onu çalışır bulduğunda veya aşağıdaki Tekrar göster ile geri gelir.",
        healthHidePlaceholders: "Boş etkinlik kanallarını gizle",
        healthHidePlaceholdersSummary: "Sağlayıcı gerçek bir etkinlik adı koyana kadar “No event streaming” gibi adlı yuvaları çıkarır",
        healthHidden: (n: number) => `${n.toLocaleString("tr")} gizli kanal`,
        healthOnce: (n: number) => `${n.toLocaleString("tr")} kanal başarısız oldu ama hâlâ gösteriliyor`,
        healthShowAgain: "Tekrar göster",
        healthReasonHttp: "sunucu kullanılamadığını söyledi",
        healthReasonNoData: "görüntü gelmedi",
        healthReasonNotVideo: "video yerine bir hata sayfası",
        healthReasonTimeout: "zamanında yanıt yok",
        healthReasonConnection: "bağlanılamadı",
        healthReasonAccount: "hesap tarafından reddedildi",
        healthReasonPlayback: "oynatılamadı",
    },
    ru: {
        logSend: "Отправить в Tuned",
        logSending: "Отправка этого журнала и сведений об устройстве…",
        logSent: "Отправлено в Tuned",
        logSendFailed: "Не удалось отправить в Tuned. Попробуйте снова.",
        healthTitle: "Состояние каналов",
        healthSummary: "Проверить каждый канал и скрыть постоянно сбойные",
        healthHelp:
            "Сканирование по очереди проверяет каждый прямой канал, как старые телевизоры искали станции. Если интернет пропал или сервер не отвечает, сканирование ждёт или останавливается, не обвиняя каналы. Канал скрывается только после сбоев в двух сканированиях с интервалом не меньше шести часов и возвращается, как только сканирование находит его рабочим.",
        healthScanNow: "Сканировать каналы",
        healthStop: "Остановить сканирование",
        healthStarting: "Запуск сканирования…",
        healthWhileScanning: "Сканирование ставится на паузу, пока вы что-то смотрите, чтобы был открыт только один поток.",
        healthLastScan: (when: string) => `Последнее сканирование ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("ru")} из ${total.toLocaleString("ru")} ${total === 1 ? "канала" : "каналов"}`,
        healthWorking: (n: number) => `${n.toLocaleString("ru")} работают`,
        healthFailed: (n: number) => `${n.toLocaleString("ru")} не удалось`,
        healthUnsure: (n: number) => `${n.toLocaleString("ru")} без оценки`,
        healthScanHidden: (n: number) => `${n.toLocaleString("ru")} скрыто`,
        healthScanRestored: (n: number) => `${n.toLocaleString("ru")} восстановлено`,
        healthStoppedInternet: "Сканирование остановилось, потому что не было интернета. Ни один канал не был обвинён.",
        healthStoppedServer: "Сканирование остановилось, потому что сервер не отдавал потоки. Ни один канал не был обвинён.",
        healthStoppedBusy:
            "Сканирование остановилось, потому что аккаунт использовал все соединения, вероятно на другом устройстве. Попробуйте позже.",
        healthHideDead: "Скрывать постоянно сбойные каналы",
        healthHideDeadSummary: "Выключите, чтобы показывать все каналы, включая скрытые сканированием",
        healthHideFailedOnPlay: "Скрывать каналы, которые не воспроизводятся",
        healthHideFailedOnPlaySummary:
            "Если канал не загружается, пока интернет и сервис работают (другой канал идёт нормально), сразу скрыть его. Он вернётся, когда сканирование найдёт его рабочим, или через «Показать снова» ниже.",
        healthHidePlaceholders: "Скрывать пустые каналы событий",
        healthHidePlaceholdersSummary: "Исключает слоты вроде «No event streaming», пока провайдер не назовёт реальное событие",
        healthHidden: (n: number) => `${n.toLocaleString("ru")} скрытых каналов`,
        healthOnce: (n: number) => `${n.toLocaleString("ru")} каналов не удалось, но они ещё показаны`,
        healthShowAgain: "Показать снова",
        healthReasonHttp: "сервер сообщил, что недоступен",
        healthReasonNoData: "картинка не пришла",
        healthReasonNotVideo: "страница ошибки вместо видео",
        healthReasonTimeout: "нет ответа вовремя",
        healthReasonConnection: "не удалось подключиться",
        healthReasonAccount: "отклонено аккаунтом",
        healthReasonPlayback: "не воспроизводился",
    },
    pl: {
        logSend: "Wyślij do Tuned",
        logSending: "Wysyłanie tego dziennika i szczegółów urządzenia…",
        logSent: "Wysłano do Tuned",
        logSendFailed: "Nie udało się wysłać do Tuned. Spróbuj ponownie.",
        healthTitle: "Stan kanałów",
        healthSummary: "Przeskanuj każdy kanał i ukryj te, które stale zawodzą",
        healthHelp:
            "Skanowanie sprawdza każdy kanał na żywo po kolei, jak dawne telewizory szukały stacji. Jeśli internet spadnie lub serwer przestanie odpowiadać, skanowanie czeka lub się zatrzymuje zamiast obwiniać kanały. Kanał jest ukrywany dopiero po awariach w dwóch skanowaniach w odstępie co najmniej sześciu godzin i wraca, gdy skanowanie uzna go za działający.",
        healthScanNow: "Skanuj kanały",
        healthStop: "Zatrzymaj skanowanie",
        healthStarting: "Uruchamianie skanowania…",
        healthWhileScanning: "Skanowanie wstrzymuje się, gdy coś oglądasz, więc otwarty jest tylko jeden strumień.",
        healthLastScan: (when: string) => `Ostatnie skanowanie ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("pl")} z ${total.toLocaleString("pl")} ${total === 1 ? "kanału" : "kanałów"}`,
        healthWorking: (n: number) => `${n.toLocaleString("pl")} działa`,
        healthFailed: (n: number) => `${n.toLocaleString("pl")} nie udało się`,
        healthUnsure: (n: number) => `${n.toLocaleString("pl")} bez oceny`,
        healthScanHidden: (n: number) => `${n.toLocaleString("pl")} ukrytych`,
        healthScanRestored: (n: number) => `${n.toLocaleString("pl")} przywróconych`,
        healthStoppedInternet: "Skanowanie zatrzymało się, bo nie było internetu. Żaden kanał nie został obwiniony.",
        healthStoppedServer: "Skanowanie zatrzymało się, bo serwer nie wysyłał strumieni. Żaden kanał nie został obwiniony.",
        healthStoppedBusy:
            "Skanowanie zatrzymało się, bo konto używało wszystkich połączeń, prawdopodobnie na innym urządzeniu. Spróbuj później.",
        healthHideDead: "Ukryj kanały, które stale zawodzą",
        healthHideDeadSummary: "Wyłącz, by pokazać wszystkie kanały, także ukryte przez skanowanie",
        healthHideFailedOnPlay: "Ukryj kanały, które się nie odtwarzają",
        healthHideFailedOnPlaySummary:
            "Gdy kanał się nie ładuje, a internet i usługa działają (inny kanał gra), ukryj go od razu. Wraca, gdy skanowanie uzna go za działający, lub przez Pokaż ponownie poniżej.",
        healthHidePlaceholders: "Ukryj puste kanały wydarzeń",
        healthHidePlaceholdersSummary: "Pomija sloty o nazwach jak „No event streaming”, dopóki dostawca nie nazwie prawdziwego wydarzenia",
        healthHidden: (n: number) => `${n.toLocaleString("pl")} ukrytych kanałów`,
        healthOnce: (n: number) => `${n.toLocaleString("pl")} kanałów nie udało się, ale nadal są widoczne`,
        healthShowAgain: "Pokaż ponownie",
        healthReasonHttp: "serwer powiedział, że jest niedostępny",
        healthReasonNoData: "nie nadeszły żadne dane obrazu",
        healthReasonNotVideo: "strona błędu zamiast wideo",
        healthReasonTimeout: "brak odpowiedzi na czas",
        healthReasonConnection: "nie udało się połączyć",
        healthReasonAccount: "odrzucone przez konto",
        healthReasonPlayback: "nie odtworzono",
    },
    ar: {
        logSend: "إرسال إلى Tuned",
        logSending: "جارٍ إرسال هذا السجل وتفاصيل هذا الجهاز…",
        logSent: "أُرسل إلى Tuned",
        logSendFailed: "تعذّر الإرسال إلى Tuned. حاول مجددًا.",
        healthTitle: "حالة القنوات",
        healthSummary: "افحص كل قناة وأخفِ التي تفشل باستمرار",
        healthHelp:
            "يجرّب الفحص كل قناة مباشرة، واحدة تلو الأخرى، كما كان التلفزيون القديم يبحث عن المحطات. إذا انقطع الإنترنت أو توقف الخادم عن الاستجابة، ينتظر الفحص أو يتوقف بدلًا من لوم القنوات. لا تُخفى القناة إلا بعد فشلها في فحصين بينهما ست ساعات على الأقل، وتعود فور أن يجدها الفحص تعمل.",
        healthScanNow: "فحص القنوات",
        healthStop: "إيقاف الفحص",
        healthStarting: "جارٍ بدء الفحص…",
        healthWhileScanning: "يتوقف الفحص مؤقتًا أثناء مشاهدتك شيئًا، فلا يُفتح إلا بث واحد في كل مرة.",
        healthLastScan: (when: string) => `آخر فحص ${when}`,
        healthProgress: (done: number, total: number) =>
            `${done.toLocaleString("ar")} من ${total.toLocaleString("ar")} ${total === 1 ? "قناة" : "قنوات"}`,
        healthWorking: (n: number) => `${n.toLocaleString("ar")} تعمل`,
        healthFailed: (n: number) => `${n.toLocaleString("ar")} فشلت`,
        healthUnsure: (n: number) => `${n.toLocaleString("ar")} لم تُحكم`,
        healthScanHidden: (n: number) => `${n.toLocaleString("ar")} مخفية`,
        healthScanRestored: (n: number) => `${n.toLocaleString("ar")} مُستعادة`,
        healthStoppedInternet: "توقف الفحص لأن الإنترنت كان مقطوعًا. لم تُلَم أي قناة على ذلك.",
        healthStoppedServer: "توقف الفحص لأن الخادم لم يكن يرسل أي بث. لم تُلَم أي قناة على ذلك.",
        healthStoppedBusy: "توقف الفحص لأن حسابك كان يستخدم كل اتصالاته، على الأرجح على جهاز آخر. حاول مرة أخرى لاحقًا.",
        healthHideDead: "إخفاء القنوات التي تفشل باستمرار",
        healthHideDeadSummary: "أوقفها لعرض كل القنوات، بما فيها التي أخفاها الفحص",
        healthHideFailedOnPlay: "إخفاء القنوات التي لا تعمل",
        healthHideFailedOnPlaySummary:
            "عندما لا تُحمَّل قناة بينما يعمل الإنترنت والخدمة (وقناة أخرى تعمل جيدًا)، أخفِها فورًا. تعود عندما يجدها الفحص تعمل، أو عبر «إظهار مجددًا» أدناه.",
        healthHidePlaceholders: "إخفاء قنوات الأحداث الفارغة",
        healthHidePlaceholdersSummary: "يستبعد الخانات المسماة مثل “No event streaming” حتى يسمّي المزوّد حدثًا حقيقيًا",
        healthHidden: (n: number) => `${n.toLocaleString("ar")} قناة مخفية`,
        healthOnce: (n: number) => `${n.toLocaleString("ar")} قنوات فشلت لكنها ما زالت ظاهرة`,
        healthShowAgain: "إظهار مجددًا",
        healthReasonHttp: "قال الخادم إنها غير متاحة",
        healthReasonNoData: "لم تصل أي صورة",
        healthReasonNotVideo: "صفحة خطأ بدلًا من الفيديو",
        healthReasonTimeout: "لا إجابة في الوقت المحدد",
        healthReasonConnection: "تعذّر الاتصال",
        healthReasonAccount: "رفضها الحساب",
        healthReasonPlayback: "لم تعمل",
    },
    hi: {
        logSend: "Tuned को भेजें",
        logSending: "यह लॉग और इस डिवाइस का विवरण भेजा जा रहा है…",
        logSent: "Tuned को भेज दिया गया",
        logSendFailed: "Tuned को नहीं भेजा जा सका। फिर कोशिश करें।",
        healthTitle: "चैनल की स्थिति",
        healthSummary: "हर चैनल स्कैन करें और बार-बार विफल होने वाले छिपाएँ",
        healthHelp:
            "स्कैन हर लाइव चैनल को एक-एक करके आज़माता है, जैसे पुराना टीवी स्टेशन खोजता था। अगर इंटरनेट टूटे या सर्वर जवाब देना बंद करे, तो स्कैन चैनलों को दोष देने के बजाय रुकता या थम जाता है। कोई चैनल तभी छिपता है जब वह कम से कम छह घंटे के अंतर पर दो स्कैन में विफल हो, और स्कैन में काम करता मिलते ही लौट आता है।",
        healthScanNow: "चैनल स्कैन करें",
        healthStop: "स्कैन रोकें",
        healthStarting: "स्कैन शुरू हो रहा है…",
        healthWhileScanning: "जब आप कुछ देखते हैं तो स्कैन रुक जाता है, ताकि हमेशा एक ही स्ट्रीम खुली रहे।",
        healthLastScan: (when: string) => `पिछला स्कैन ${when}`,
        healthProgress: (done: number, total: number) => `${done.toLocaleString("hi")} / ${total.toLocaleString("hi")} चैनल`,
        healthWorking: (n: number) => `${n.toLocaleString("hi")} काम कर रहे`,
        healthFailed: (n: number) => `${n.toLocaleString("hi")} विफल`,
        healthUnsure: (n: number) => `${n.toLocaleString("hi")} बिना निर्णय`,
        healthScanHidden: (n: number) => `${n.toLocaleString("hi")} छिपाए`,
        healthScanRestored: (n: number) => `${n.toLocaleString("hi")} बहाल`,
        healthStoppedInternet: "स्कैन रुक गया क्योंकि इंटरनेट बंद था। इसके लिए किसी चैनल को दोष नहीं दिया गया।",
        healthStoppedServer: "स्कैन रुक गया क्योंकि सर्वर कोई स्ट्रीम नहीं भेज रहा था। इसके लिए किसी चैनल को दोष नहीं दिया गया।",
        healthStoppedBusy: "स्कैन रुक गया क्योंकि आपका खाता अपने सभी कनेक्शन इस्तेमाल कर रहा था, शायद किसी दूसरे डिवाइस पर। बाद में फिर कोशिश करें।",
        healthHideDead: "बार-बार विफल होने वाले चैनल छिपाएं",
        healthHideDeadSummary: "हर चैनल दिखाने के लिए बंद करें, उनके साथ जो स्कैन ने छिपाए",
        healthHideFailedOnPlay: "न चलने वाले चैनल छिपाएं",
        healthHideFailedOnPlaySummary:
            "जब आपका इंटरनेट और सेवा काम कर रहे हों (दूसरा चैनल ठीक चलता है) और कोई चैनल लोड न हो, तो उसे तुरंत छिपा दें। स्कैन में काम करता मिलने पर, या नीचे फिर दिखाएं से, यह लौट आता है।",
        healthHidePlaceholders: "खाली इवेंट चैनल छिपाएं",
        healthHidePlaceholdersSummary: "“No event streaming” जैसे नाम वाले स्लॉट तब तक हटाता है जब तक प्रदाता कोई असली इवेंट न बताए",
        healthHidden: (n: number) => `${n.toLocaleString("hi")} छिपे चैनल`,
        healthOnce: (n: number) => `${n.toLocaleString("hi")} चैनल विफल हुए लेकिन अभी भी दिख रहे हैं`,
        healthShowAgain: "फिर दिखाएं",
        healthReasonHttp: "सर्वर ने कहा कि यह उपलब्ध नहीं है",
        healthReasonNoData: "कोई तस्वीर नहीं आई",
        healthReasonNotVideo: "वीडियो के बजाय एक त्रुटि पेज",
        healthReasonTimeout: "समय पर कोई जवाब नहीं",
        healthReasonConnection: "कनेक्ट नहीं हो सका",
        healthReasonAccount: "खाते ने मना कर दिया",
        healthReasonPlayback: "नहीं चला",
    },
    zh: {
        logSend: "发送到 Tuned",
        logSending: "正在发送此日志和本设备详情…",
        logSent: "已发送到 Tuned",
        logSendFailed: "无法发送到 Tuned。请重试。",
        healthTitle: "频道状态",
        healthSummary: "扫描每个频道并隐藏持续失败的频道",
        healthHelp:
            "扫描会逐个尝试每个直播频道，就像老式电视搜台一样。如果网络中断或服务器停止响应，扫描会等待或停止，而不会归咎于频道。只有在相隔至少六小时的两次扫描中都失败，频道才会被隐藏；一旦扫描发现它恢复正常，就会立即回来。",
        healthScanNow: "扫描频道",
        healthStop: "停止扫描",
        healthStarting: "正在开始扫描…",
        healthWhileScanning: "你观看内容时扫描会暂停，因此始终只打开一个直播流。",
        healthLastScan: (when: string) => `上次扫描 ${when}`,
        healthProgress: (done: number, total: number) => `${done.toLocaleString("zh")} / ${total.toLocaleString("zh")} 个频道`,
        healthWorking: (n: number) => `${n.toLocaleString("zh")} 个正常`,
        healthFailed: (n: number) => `${n.toLocaleString("zh")} 个失败`,
        healthUnsure: (n: number) => `${n.toLocaleString("zh")} 个未判定`,
        healthScanHidden: (n: number) => `${n.toLocaleString("zh")} 个已隐藏`,
        healthScanRestored: (n: number) => `${n.toLocaleString("zh")} 个已恢复`,
        healthStoppedInternet: "由于网络中断，扫描已停止。没有频道因此被判定失败。",
        healthStoppedServer: "由于服务器没有发送任何直播流，扫描已停止。没有频道因此被判定失败。",
        healthStoppedBusy: "由于你的账号占用了所有连接（可能在另一台设备上），扫描已停止。请稍后重试。",
        healthHideDead: "隐藏持续失败的频道",
        healthHideDeadSummary: "关闭后显示所有频道，包括被扫描隐藏的频道",
        healthHideFailedOnPlay: "隐藏无法播放的频道",
        healthHideFailedOnPlaySummary:
            "当你的网络和服务都正常（其他频道能正常播放）而某个频道无法加载时，立即隐藏它。扫描发现它恢复正常后，或通过下方的“重新显示”，它会回来。",
        healthHidePlaceholders: "隐藏空的赛事频道",
        healthHidePlaceholdersSummary: "排除名称类似“No event streaming”的占位频道，直到服务商给出真实赛事名称",
        healthHidden: (n: number) => `${n.toLocaleString("zh")} 个已隐藏频道`,
        healthOnce: (n: number) => `${n.toLocaleString("zh")} 个频道失败但仍显示`,
        healthShowAgain: "重新显示",
        healthReasonHttp: "服务器表示不可用",
        healthReasonNoData: "没有收到画面",
        healthReasonNotVideo: "返回了错误页面而不是视频",
        healthReasonTimeout: "响应超时",
        healthReasonConnection: "无法连接",
        healthReasonAccount: "被账号拒绝",
        healthReasonPlayback: "无法播放",
    },
};

function deviceLanguages(): string[] {
    if (typeof navigator === "undefined") return [];
    return navigator.languages?.length ? [...navigator.languages] : [navigator.language];
}

/** The TV's language, same pick as `strings.ts`. */
export const h: ChannelHealthCopy = packs[pickLanguage(deviceLanguages())];
