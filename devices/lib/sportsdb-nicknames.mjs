// IPTV Live events often name only the nickname ("Steelers vs. Jaguars").
// Maps nicknames → sport + TheSportsDB-ish full name (mirrors core/TeamNicknames.kt).

const ABBR_DASH = /^[A-Z]{2,4}\s*[-–—]\s*(.+)$/i;

/** @typedef {"AMERICAN_FOOTBALL" | "BASKETBALL" | "HOCKEY" | "BASEBALL"} NickSport */

/** @type {Record<string, Array<{ sport: NickSport, fullName: string }>>} */
const byNickname = (() => {
    /** @type {Record<string, Array<{ sport: NickSport, fullName: string }>>} */
    const map = Object.create(null);
    /**
     * @param {NickSport} sport
     * @param {string} full
     * @param {...string} names
     */
    function add(sport, full, ...names) {
        const entry = { sport, fullName: full };
        for (const raw of names) {
            const n = String(raw)
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "");
            if (!n) continue;
            const list = map[n] ?? (map[n] = []);
            if (!list.some((e) => e.sport === entry.sport && e.fullName === entry.fullName)) list.push(entry);
        }
    }
    // NFL
    add("AMERICAN_FOOTBALL", "Arizona Cardinals", "cardinals");
    add("AMERICAN_FOOTBALL", "Atlanta Falcons", "falcons");
    add("AMERICAN_FOOTBALL", "Baltimore Ravens", "ravens");
    add("AMERICAN_FOOTBALL", "Buffalo Bills", "bills");
    add("AMERICAN_FOOTBALL", "Carolina Panthers", "panthers");
    add("AMERICAN_FOOTBALL", "Chicago Bears", "bears");
    add("AMERICAN_FOOTBALL", "Cincinnati Bengals", "bengals");
    add("AMERICAN_FOOTBALL", "Cleveland Browns", "browns");
    add("AMERICAN_FOOTBALL", "Dallas Cowboys", "cowboys");
    add("AMERICAN_FOOTBALL", "Denver Broncos", "broncos");
    add("AMERICAN_FOOTBALL", "Detroit Lions", "lions");
    add("AMERICAN_FOOTBALL", "Green Bay Packers", "packers");
    add("AMERICAN_FOOTBALL", "Houston Texans", "texans");
    add("AMERICAN_FOOTBALL", "Indianapolis Colts", "colts");
    add("AMERICAN_FOOTBALL", "Jacksonville Jaguars", "jaguars", "jags");
    add("AMERICAN_FOOTBALL", "Kansas City Chiefs", "chiefs");
    add("AMERICAN_FOOTBALL", "Las Vegas Raiders", "raiders");
    add("AMERICAN_FOOTBALL", "Los Angeles Chargers", "chargers");
    add("AMERICAN_FOOTBALL", "Los Angeles Rams", "rams");
    add("AMERICAN_FOOTBALL", "Miami Dolphins", "dolphins");
    add("AMERICAN_FOOTBALL", "Minnesota Vikings", "vikings");
    add("AMERICAN_FOOTBALL", "New England Patriots", "patriots", "pats");
    add("AMERICAN_FOOTBALL", "New Orleans Saints", "saints");
    add("AMERICAN_FOOTBALL", "New York Giants", "giants");
    add("AMERICAN_FOOTBALL", "New York Jets", "jets");
    add("AMERICAN_FOOTBALL", "Philadelphia Eagles", "eagles");
    add("AMERICAN_FOOTBALL", "Pittsburgh Steelers", "steelers");
    add("AMERICAN_FOOTBALL", "San Francisco 49ers", "49ers", "niners");
    add("AMERICAN_FOOTBALL", "Seattle Seahawks", "seahawks");
    add("AMERICAN_FOOTBALL", "Tampa Bay Buccaneers", "buccaneers", "bucs");
    add("AMERICAN_FOOTBALL", "Tennessee Titans", "titans");
    add("AMERICAN_FOOTBALL", "Washington Commanders", "commanders");
    // NBA
    add("BASKETBALL", "Atlanta Hawks", "hawks");
    add("BASKETBALL", "Boston Celtics", "celtics");
    add("BASKETBALL", "Brooklyn Nets", "nets");
    add("BASKETBALL", "Charlotte Hornets", "hornets");
    add("BASKETBALL", "Chicago Bulls", "bulls");
    add("BASKETBALL", "Cleveland Cavaliers", "cavaliers", "cavs");
    add("BASKETBALL", "Dallas Mavericks", "mavericks", "mavs");
    add("BASKETBALL", "Denver Nuggets", "nuggets");
    add("BASKETBALL", "Detroit Pistons", "pistons");
    add("BASKETBALL", "Golden State Warriors", "warriors");
    add("BASKETBALL", "Houston Rockets", "rockets");
    add("BASKETBALL", "Indiana Pacers", "pacers");
    add("BASKETBALL", "LA Clippers", "clippers");
    add("BASKETBALL", "Los Angeles Lakers", "lakers");
    add("BASKETBALL", "Memphis Grizzlies", "grizzlies");
    add("BASKETBALL", "Miami Heat", "heat");
    add("BASKETBALL", "Milwaukee Bucks", "bucks");
    add("BASKETBALL", "Minnesota Timberwolves", "timberwolves", "wolves");
    add("BASKETBALL", "New Orleans Pelicans", "pelicans");
    add("BASKETBALL", "New York Knicks", "knicks");
    add("BASKETBALL", "Oklahoma City Thunder", "thunder");
    add("BASKETBALL", "Orlando Magic", "magic");
    add("BASKETBALL", "Philadelphia 76ers", "76ers", "sixers");
    add("BASKETBALL", "Phoenix Suns", "suns");
    add("BASKETBALL", "Portland Trail Blazers", "blazers", "trailblazers");
    add("BASKETBALL", "Sacramento Kings", "kings");
    add("BASKETBALL", "San Antonio Spurs", "spurs");
    add("BASKETBALL", "Toronto Raptors", "raptors");
    add("BASKETBALL", "Utah Jazz", "jazz");
    add("BASKETBALL", "Washington Wizards", "wizards");
    // NHL
    add("HOCKEY", "Anaheim Ducks", "ducks");
    add("HOCKEY", "Boston Bruins", "bruins");
    add("HOCKEY", "Buffalo Sabres", "sabres");
    add("HOCKEY", "Calgary Flames", "flames");
    add("HOCKEY", "Carolina Hurricanes", "hurricanes", "canes");
    add("HOCKEY", "Chicago Blackhawks", "blackhawks");
    add("HOCKEY", "Colorado Avalanche", "avalanche", "avs");
    add("HOCKEY", "Columbus Blue Jackets", "bluejackets");
    add("HOCKEY", "Dallas Stars", "stars");
    add("HOCKEY", "Detroit Red Wings", "redwings");
    add("HOCKEY", "Edmonton Oilers", "oilers");
    add("HOCKEY", "Florida Panthers", "panthers");
    add("HOCKEY", "Los Angeles Kings", "kings");
    add("HOCKEY", "Minnesota Wild", "wild");
    add("HOCKEY", "Montreal Canadiens", "canadiens", "habs");
    add("HOCKEY", "Nashville Predators", "predators", "preds");
    add("HOCKEY", "New Jersey Devils", "devils");
    add("HOCKEY", "New York Islanders", "islanders", "isles");
    add("HOCKEY", "New York Rangers", "rangers");
    add("HOCKEY", "Ottawa Senators", "senators", "sens");
    add("HOCKEY", "Philadelphia Flyers", "flyers");
    add("HOCKEY", "Pittsburgh Penguins", "penguins", "pens");
    add("HOCKEY", "San Jose Sharks", "sharks");
    add("HOCKEY", "Seattle Kraken", "kraken");
    add("HOCKEY", "St. Louis Blues", "blues");
    add("HOCKEY", "Tampa Bay Lightning", "lightning", "bolts");
    add("HOCKEY", "Toronto Maple Leafs", "leafs", "mapleleafs");
    add("HOCKEY", "Vancouver Canucks", "canucks");
    add("HOCKEY", "Vegas Golden Knights", "goldenknights", "knights");
    add("HOCKEY", "Washington Capitals", "capitals", "caps");
    add("HOCKEY", "Winnipeg Jets", "jets");
    // MLB
    add("BASEBALL", "Arizona Diamondbacks", "diamondbacks", "dbacks");
    add("BASEBALL", "Atlanta Braves", "braves");
    add("BASEBALL", "Baltimore Orioles", "orioles");
    add("BASEBALL", "Boston Red Sox", "redsox");
    add("BASEBALL", "Chicago Cubs", "cubs");
    add("BASEBALL", "Chicago White Sox", "whitesox");
    add("BASEBALL", "Cincinnati Reds", "reds");
    add("BASEBALL", "Cleveland Guardians", "guardians");
    add("BASEBALL", "Colorado Rockies", "rockies");
    add("BASEBALL", "Detroit Tigers", "tigers");
    add("BASEBALL", "Houston Astros", "astros");
    add("BASEBALL", "Kansas City Royals", "royals");
    add("BASEBALL", "Los Angeles Angels", "angels");
    add("BASEBALL", "Los Angeles Dodgers", "dodgers");
    add("BASEBALL", "Miami Marlins", "marlins");
    add("BASEBALL", "Milwaukee Brewers", "brewers");
    add("BASEBALL", "Minnesota Twins", "twins");
    add("BASEBALL", "New York Mets", "mets");
    add("BASEBALL", "New York Yankees", "yankees", "yanks");
    add("BASEBALL", "Oakland Athletics", "athletics");
    add("BASEBALL", "Philadelphia Phillies", "phillies");
    add("BASEBALL", "Pittsburgh Pirates", "pirates");
    add("BASEBALL", "San Diego Padres", "padres");
    add("BASEBALL", "San Francisco Giants", "giants");
    add("BASEBALL", "Seattle Mariners", "mariners");
    add("BASEBALL", "St. Louis Cardinals", "cardinals");
    add("BASEBALL", "Tampa Bay Rays", "rays");
    add("BASEBALL", "Texas Rangers", "rangers");
    add("BASEBALL", "Toronto Blue Jays", "bluejays", "jays");
    add("BASEBALL", "Washington Nationals", "nationals", "nats");
    return map;
})();

/** @param {string} side */
export function cleanSide(side) {
    const t = String(side ?? "").trim();
    const m = t.match(ABBR_DASH);
    if (!m) return t;
    return m[1].trim() || t;
}

/** @param {string} side */
export function entriesFor(side) {
    const cleaned = cleanSide(side);
    const key = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (!key) return [];
    if (byNickname[key]) return byNickname[key];
    const words = cleaned
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean);
    if (words.length >= 2) {
        const two = words.slice(-2).join("");
        if (byNickname[two]) return byNickname[two];
        if (byNickname[words[words.length - 1]]) return byNickname[words[words.length - 1]];
    } else if (words.length === 1 && byNickname[words[0]]) {
        return byNickname[words[0]];
    }
    return [];
}

/**
 * @param {string} side
 * @param {NickSport | null} [preferSport]
 */
export function expandSide(side, preferSport = null) {
    const entries = entriesFor(side);
    if (!entries.length) return cleanSide(side);
    if (preferSport) {
        const hit = entries.find((e) => e.sport === preferSport);
        if (hit) return hit.fullName;
    }
    return entries.length === 1 ? entries[0].fullName : cleanSide(side);
}

/**
 * @param {string} left
 * @param {string} right
 * @returns {NickSport | null}
 */
export function sportFromSides(left, right) {
    const a = entriesFor(left);
    const b = entriesFor(right);
    if (!a.length && !b.length) return null;
    if (a.length && b.length) {
        const setB = new Set(b.map((e) => e.sport));
        const shared = [...new Set(a.map((e) => e.sport))].filter((s) => setB.has(s));
        return shared.length === 1 ? shared[0] : null;
    }
    const one = a.length ? a : b;
    return one.length === 1 ? one[0].sport : null;
}

/**
 * @param {string} title
 * @param {{ left: string, right: string } | null} sides
 * @returns {NickSport | null}
 */
export function sportFromTitle(title, sides) {
    if (!sides) return null;
    return sportFromSides(sides.left, sides.right);
}

/**
 * @param {{ left: string, right: string }} sides
 */
export function expandSides(sides) {
    const kind = sportFromSides(sides.left, sides.right);
    return {
        left: expandSide(sides.left, kind),
        right: expandSide(sides.right, kind),
    };
}
