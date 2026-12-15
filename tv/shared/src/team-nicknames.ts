// IPTV Live events often name only the nickname ("Steelers vs. Jaguars").
// Maps nicknames → sport + full name (mirrors core/TeamNicknames.kt).

const ABBR_DASH = /^[A-Z]{2,4}\s*[-–—]\s*(.+)$/i;

export type NickSport = "americanFootball" | "basketball" | "hockey" | "baseball";

type Entry = { sport: NickSport; fullName: string };

const byNickname: Record<string, Entry[]> = (() => {
    const map: Record<string, Entry[]> = Object.create(null);
    const add = (sport: NickSport, full: string, ...names: string[]) => {
        const entry: Entry = { sport, fullName: full };
        for (const raw of names) {
            const n = raw.toLowerCase().replace(/[^a-z0-9]+/g, "");
            if (!n) continue;
            const list = map[n] ?? (map[n] = []);
            if (!list.some((e) => e.sport === entry.sport && e.fullName === entry.fullName)) list.push(entry);
        }
    };
    add("americanFootball", "Arizona Cardinals", "cardinals");
    add("americanFootball", "Atlanta Falcons", "falcons");
    add("americanFootball", "Baltimore Ravens", "ravens");
    add("americanFootball", "Buffalo Bills", "bills");
    add("americanFootball", "Carolina Panthers", "panthers");
    add("americanFootball", "Chicago Bears", "bears");
    add("americanFootball", "Cincinnati Bengals", "bengals");
    add("americanFootball", "Cleveland Browns", "browns");
    add("americanFootball", "Dallas Cowboys", "cowboys");
    add("americanFootball", "Denver Broncos", "broncos");
    add("americanFootball", "Detroit Lions", "lions");
    add("americanFootball", "Green Bay Packers", "packers");
    add("americanFootball", "Houston Texans", "texans");
    add("americanFootball", "Indianapolis Colts", "colts");
    add("americanFootball", "Jacksonville Jaguars", "jaguars", "jags");
    add("americanFootball", "Kansas City Chiefs", "chiefs");
    add("americanFootball", "Las Vegas Raiders", "raiders");
    add("americanFootball", "Los Angeles Chargers", "chargers");
    add("americanFootball", "Los Angeles Rams", "rams");
    add("americanFootball", "Miami Dolphins", "dolphins");
    add("americanFootball", "Minnesota Vikings", "vikings");
    add("americanFootball", "New England Patriots", "patriots", "pats");
    add("americanFootball", "New Orleans Saints", "saints");
    add("americanFootball", "New York Giants", "giants");
    add("americanFootball", "New York Jets", "jets");
    add("americanFootball", "Philadelphia Eagles", "eagles");
    add("americanFootball", "Pittsburgh Steelers", "steelers");
    add("americanFootball", "San Francisco 49ers", "49ers", "niners");
    add("americanFootball", "Seattle Seahawks", "seahawks");
    add("americanFootball", "Tampa Bay Buccaneers", "buccaneers", "bucs");
    add("americanFootball", "Tennessee Titans", "titans");
    add("americanFootball", "Washington Commanders", "commanders");
    add("basketball", "Atlanta Hawks", "hawks");
    add("basketball", "Boston Celtics", "celtics");
    add("basketball", "Brooklyn Nets", "nets");
    add("basketball", "Charlotte Hornets", "hornets");
    add("basketball", "Chicago Bulls", "bulls");
    add("basketball", "Cleveland Cavaliers", "cavaliers", "cavs");
    add("basketball", "Dallas Mavericks", "mavericks", "mavs");
    add("basketball", "Denver Nuggets", "nuggets");
    add("basketball", "Detroit Pistons", "pistons");
    add("basketball", "Golden State Warriors", "warriors");
    add("basketball", "Houston Rockets", "rockets");
    add("basketball", "Indiana Pacers", "pacers");
    add("basketball", "LA Clippers", "clippers");
    add("basketball", "Los Angeles Lakers", "lakers");
    add("basketball", "Memphis Grizzlies", "grizzlies");
    add("basketball", "Miami Heat", "heat");
    add("basketball", "Milwaukee Bucks", "bucks");
    add("basketball", "Minnesota Timberwolves", "timberwolves", "wolves");
    add("basketball", "New Orleans Pelicans", "pelicans");
    add("basketball", "New York Knicks", "knicks");
    add("basketball", "Oklahoma City Thunder", "thunder");
    add("basketball", "Orlando Magic", "magic");
    add("basketball", "Philadelphia 76ers", "76ers", "sixers");
    add("basketball", "Phoenix Suns", "suns");
    add("basketball", "Portland Trail Blazers", "blazers", "trailblazers");
    add("basketball", "Sacramento Kings", "kings");
    add("basketball", "San Antonio Spurs", "spurs");
    add("basketball", "Toronto Raptors", "raptors");
    add("basketball", "Utah Jazz", "jazz");
    add("basketball", "Washington Wizards", "wizards");
    add("hockey", "Anaheim Ducks", "ducks");
    add("hockey", "Boston Bruins", "bruins");
    add("hockey", "Buffalo Sabres", "sabres");
    add("hockey", "Calgary Flames", "flames");
    add("hockey", "Carolina Hurricanes", "hurricanes", "canes");
    add("hockey", "Chicago Blackhawks", "blackhawks");
    add("hockey", "Colorado Avalanche", "avalanche", "avs");
    add("hockey", "Columbus Blue Jackets", "bluejackets");
    add("hockey", "Dallas Stars", "stars");
    add("hockey", "Detroit Red Wings", "redwings");
    add("hockey", "Edmonton Oilers", "oilers");
    add("hockey", "Florida Panthers", "panthers");
    add("hockey", "Los Angeles Kings", "kings");
    add("hockey", "Minnesota Wild", "wild");
    add("hockey", "Montreal Canadiens", "canadiens", "habs");
    add("hockey", "Nashville Predators", "predators", "preds");
    add("hockey", "New Jersey Devils", "devils");
    add("hockey", "New York Islanders", "islanders", "isles");
    add("hockey", "New York Rangers", "rangers");
    add("hockey", "Ottawa Senators", "senators", "sens");
    add("hockey", "Philadelphia Flyers", "flyers");
    add("hockey", "Pittsburgh Penguins", "penguins", "pens");
    add("hockey", "San Jose Sharks", "sharks");
    add("hockey", "Seattle Kraken", "kraken");
    add("hockey", "St. Louis Blues", "blues");
    add("hockey", "Tampa Bay Lightning", "lightning", "bolts");
    add("hockey", "Toronto Maple Leafs", "leafs", "mapleleafs");
    add("hockey", "Vancouver Canucks", "canucks");
    add("hockey", "Vegas Golden Knights", "goldenknights", "knights");
    add("hockey", "Washington Capitals", "capitals", "caps");
    add("hockey", "Winnipeg Jets", "jets");
    add("baseball", "Arizona Diamondbacks", "diamondbacks", "dbacks");
    add("baseball", "Atlanta Braves", "braves");
    add("baseball", "Baltimore Orioles", "orioles");
    add("baseball", "Boston Red Sox", "redsox");
    add("baseball", "Chicago Cubs", "cubs");
    add("baseball", "Chicago White Sox", "whitesox");
    add("baseball", "Cincinnati Reds", "reds");
    add("baseball", "Cleveland Guardians", "guardians");
    add("baseball", "Colorado Rockies", "rockies");
    add("baseball", "Detroit Tigers", "tigers");
    add("baseball", "Houston Astros", "astros");
    add("baseball", "Kansas City Royals", "royals");
    add("baseball", "Los Angeles Angels", "angels");
    add("baseball", "Los Angeles Dodgers", "dodgers");
    add("baseball", "Miami Marlins", "marlins");
    add("baseball", "Milwaukee Brewers", "brewers");
    add("baseball", "Minnesota Twins", "twins");
    add("baseball", "New York Mets", "mets");
    add("baseball", "New York Yankees", "yankees", "yanks");
    add("baseball", "Oakland Athletics", "athletics");
    add("baseball", "Philadelphia Phillies", "phillies");
    add("baseball", "Pittsburgh Pirates", "pirates");
    add("baseball", "San Diego Padres", "padres");
    add("baseball", "San Francisco Giants", "giants");
    add("baseball", "Seattle Mariners", "mariners");
    add("baseball", "St. Louis Cardinals", "cardinals");
    add("baseball", "Tampa Bay Rays", "rays");
    add("baseball", "Texas Rangers", "rangers");
    add("baseball", "Toronto Blue Jays", "bluejays", "jays");
    add("baseball", "Washington Nationals", "nationals", "nats");
    return map;
})();

const MATCH = /\S.*\s(vs?\.?|@|at)\s.*\S/i;

export function cleanSide(side: string): string {
    const t = side.trim();
    const m = t.match(ABBR_DASH);
    if (!m) return t;
    return m[1].trim() || t;
}

export function entriesFor(side: string): Entry[] {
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
        if (byNickname[words[words.length - 1]!]) return byNickname[words[words.length - 1]!];
    } else if (words.length === 1 && byNickname[words[0]!]) {
        return byNickname[words[0]!];
    }
    return [];
}

export function expandSide(side: string, preferSport: NickSport | null = null): string {
    const entries = entriesFor(side);
    if (!entries.length) return cleanSide(side);
    if (preferSport) {
        const hit = entries.find((e) => e.sport === preferSport);
        if (hit) return hit.fullName;
    }
    return entries.length === 1 ? entries[0]!.fullName : cleanSide(side);
}

export function sportFromSides(left: string, right: string): NickSport | null {
    const a = entriesFor(left);
    const b = entriesFor(right);
    if (!a.length && !b.length) return null;
    if (a.length && b.length) {
        const setB = new Set(b.map((e) => e.sport));
        const shared = [...new Set(a.map((e) => e.sport))].filter((s) => setB.has(s));
        return shared.length === 1 ? shared[0]! : null;
    }
    const one = a.length ? a : b;
    return one.length === 1 ? one[0]!.sport : null;
}

export function sportFromTitle(title: string): NickSport | null {
    const t = title.trim();
    if (!t || !MATCH.test(t)) return null;
    const m = t.match(/\s(vs?\.?|@|at)\s/i);
    if (!m || m.index == null) return null;
    const left = t.slice(0, m.index).trim();
    const right = t.slice(m.index + m[0].length).trim();
    if (!left || !right) return null;
    return sportFromSides(left, right);
}

/**
 * Keyword [sportKind] first, then nickname maps. Kept out of `events.ts` so Tizen's first-paint index stays under
 * the Chromium 69 budget; import this from lazy Live events / SportsDB paths when TV enrichment lands.
 */
export function sportKindWithNicknames(title: string, baseSportKind: (title: string) => string): string {
    const kind = baseSportKind(title);
    if (kind !== "other") return kind;
    return sportFromTitle(title) ?? "other";
}
