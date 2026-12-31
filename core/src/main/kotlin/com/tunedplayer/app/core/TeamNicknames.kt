package com.tunedplayer.app.core

/**
 * IPTV Live events often name only the nickname ("Steelers vs. Jaguars", "BULLS VS MIA - HEAT"). ESPN lists full
 * names on a league scoreboard, so these maps turn nicknames into a sport + searchable name (docs/decisions/events.md).
 */
object TeamNicknames {
    /** "MIA - HEAT", "GSW - WARRIORS", "TOR - RAPTORS" → the nickname after the dash. */
    private val abbrDash = Regex("""^[A-Z]{2,4}\s*[-–—]\s*(.+)$""", RegexOption.IGNORE_CASE)

    // Built once: these run for every title on Live events. Above [byNickname], which uses them.
    private val notKey = Regex("""[^a-z0-9]+""")
    private val notWord = Regex("""[^a-z0-9\s]""")
    private val spaces = Regex("""\s+""")

    data class Entry(
        val sport: Events.Sport,
        val fullName: String,
    )

    /**
     * Nickname (letters/digits only, lowercase) → one or more league entries. Shared nicknames (Panthers, Jets, …)
     * keep every league so [sportFromSides] can pick when the opponent agrees.
     */
    private val byNickname: Map<String, List<Entry>> =
        buildMap<String, MutableList<Entry>> {
            fun add(
                sport: Events.Sport,
                full: String,
                vararg names: String,
            ) {
                val entry = Entry(sport, full)
                for (raw in names) {
                    val n = raw.lowercase().replace(notKey, "")
                    if (n.isEmpty()) continue
                    getOrPut(n) { mutableListOf() }.let { list ->
                        if (list.none { it.sport == entry.sport && it.fullName == entry.fullName }) list += entry
                    }
                }
            }
            // NFL
            add(Events.Sport.AMERICAN_FOOTBALL, "Arizona Cardinals", "cardinals")
            add(Events.Sport.AMERICAN_FOOTBALL, "Atlanta Falcons", "falcons")
            add(Events.Sport.AMERICAN_FOOTBALL, "Baltimore Ravens", "ravens")
            add(Events.Sport.AMERICAN_FOOTBALL, "Buffalo Bills", "bills")
            add(Events.Sport.AMERICAN_FOOTBALL, "Carolina Panthers", "panthers")
            add(Events.Sport.AMERICAN_FOOTBALL, "Chicago Bears", "bears")
            add(Events.Sport.AMERICAN_FOOTBALL, "Cincinnati Bengals", "bengals")
            add(Events.Sport.AMERICAN_FOOTBALL, "Cleveland Browns", "browns")
            add(Events.Sport.AMERICAN_FOOTBALL, "Dallas Cowboys", "cowboys")
            add(Events.Sport.AMERICAN_FOOTBALL, "Denver Broncos", "broncos")
            add(Events.Sport.AMERICAN_FOOTBALL, "Detroit Lions", "lions")
            add(Events.Sport.AMERICAN_FOOTBALL, "Green Bay Packers", "packers")
            add(Events.Sport.AMERICAN_FOOTBALL, "Houston Texans", "texans")
            add(Events.Sport.AMERICAN_FOOTBALL, "Indianapolis Colts", "colts")
            add(Events.Sport.AMERICAN_FOOTBALL, "Jacksonville Jaguars", "jaguars", "jags")
            add(Events.Sport.AMERICAN_FOOTBALL, "Kansas City Chiefs", "chiefs")
            add(Events.Sport.AMERICAN_FOOTBALL, "Las Vegas Raiders", "raiders")
            add(Events.Sport.AMERICAN_FOOTBALL, "Los Angeles Chargers", "chargers")
            add(Events.Sport.AMERICAN_FOOTBALL, "Los Angeles Rams", "rams")
            add(Events.Sport.AMERICAN_FOOTBALL, "Miami Dolphins", "dolphins")
            add(Events.Sport.AMERICAN_FOOTBALL, "Minnesota Vikings", "vikings")
            add(Events.Sport.AMERICAN_FOOTBALL, "New England Patriots", "patriots", "pats")
            add(Events.Sport.AMERICAN_FOOTBALL, "New Orleans Saints", "saints")
            add(Events.Sport.AMERICAN_FOOTBALL, "New York Giants", "giants")
            add(Events.Sport.AMERICAN_FOOTBALL, "New York Jets", "jets")
            add(Events.Sport.AMERICAN_FOOTBALL, "Philadelphia Eagles", "eagles")
            add(Events.Sport.AMERICAN_FOOTBALL, "Pittsburgh Steelers", "steelers")
            add(Events.Sport.AMERICAN_FOOTBALL, "San Francisco 49ers", "49ers", "niners")
            add(Events.Sport.AMERICAN_FOOTBALL, "Seattle Seahawks", "seahawks")
            add(Events.Sport.AMERICAN_FOOTBALL, "Tampa Bay Buccaneers", "buccaneers", "bucs")
            add(Events.Sport.AMERICAN_FOOTBALL, "Tennessee Titans", "titans")
            add(Events.Sport.AMERICAN_FOOTBALL, "Washington Commanders", "commanders")
            // NBA
            add(Events.Sport.BASKETBALL, "Atlanta Hawks", "hawks")
            add(Events.Sport.BASKETBALL, "Boston Celtics", "celtics")
            add(Events.Sport.BASKETBALL, "Brooklyn Nets", "nets")
            add(Events.Sport.BASKETBALL, "Charlotte Hornets", "hornets")
            add(Events.Sport.BASKETBALL, "Chicago Bulls", "bulls")
            add(Events.Sport.BASKETBALL, "Cleveland Cavaliers", "cavaliers", "cavs")
            add(Events.Sport.BASKETBALL, "Dallas Mavericks", "mavericks", "mavs")
            add(Events.Sport.BASKETBALL, "Denver Nuggets", "nuggets")
            add(Events.Sport.BASKETBALL, "Detroit Pistons", "pistons")
            add(Events.Sport.BASKETBALL, "Golden State Warriors", "warriors")
            add(Events.Sport.BASKETBALL, "Houston Rockets", "rockets")
            add(Events.Sport.BASKETBALL, "Indiana Pacers", "pacers")
            add(Events.Sport.BASKETBALL, "LA Clippers", "clippers")
            add(Events.Sport.BASKETBALL, "Los Angeles Lakers", "lakers")
            add(Events.Sport.BASKETBALL, "Memphis Grizzlies", "grizzlies")
            add(Events.Sport.BASKETBALL, "Miami Heat", "heat")
            add(Events.Sport.BASKETBALL, "Milwaukee Bucks", "bucks")
            add(Events.Sport.BASKETBALL, "Minnesota Timberwolves", "timberwolves", "wolves")
            add(Events.Sport.BASKETBALL, "New Orleans Pelicans", "pelicans")
            add(Events.Sport.BASKETBALL, "New York Knicks", "knicks")
            add(Events.Sport.BASKETBALL, "Oklahoma City Thunder", "thunder")
            add(Events.Sport.BASKETBALL, "Orlando Magic", "magic")
            add(Events.Sport.BASKETBALL, "Philadelphia 76ers", "76ers", "sixers")
            add(Events.Sport.BASKETBALL, "Phoenix Suns", "suns")
            add(Events.Sport.BASKETBALL, "Portland Trail Blazers", "blazers", "trailblazers")
            add(Events.Sport.BASKETBALL, "Sacramento Kings", "kings")
            add(Events.Sport.BASKETBALL, "San Antonio Spurs", "spurs")
            add(Events.Sport.BASKETBALL, "Toronto Raptors", "raptors")
            add(Events.Sport.BASKETBALL, "Utah Jazz", "jazz")
            add(Events.Sport.BASKETBALL, "Washington Wizards", "wizards")
            // NHL
            add(Events.Sport.HOCKEY, "Anaheim Ducks", "ducks")
            add(Events.Sport.HOCKEY, "Boston Bruins", "bruins")
            add(Events.Sport.HOCKEY, "Buffalo Sabres", "sabres")
            add(Events.Sport.HOCKEY, "Calgary Flames", "flames")
            add(Events.Sport.HOCKEY, "Carolina Hurricanes", "hurricanes", "canes")
            add(Events.Sport.HOCKEY, "Chicago Blackhawks", "blackhawks")
            add(Events.Sport.HOCKEY, "Colorado Avalanche", "avalanche", "avs")
            add(Events.Sport.HOCKEY, "Columbus Blue Jackets", "bluejackets")
            add(Events.Sport.HOCKEY, "Dallas Stars", "stars")
            add(Events.Sport.HOCKEY, "Detroit Red Wings", "redwings")
            add(Events.Sport.HOCKEY, "Edmonton Oilers", "oilers")
            add(Events.Sport.HOCKEY, "Florida Panthers", "panthers")
            add(Events.Sport.HOCKEY, "Los Angeles Kings", "kings")
            add(Events.Sport.HOCKEY, "Minnesota Wild", "wild")
            add(Events.Sport.HOCKEY, "Montreal Canadiens", "canadiens", "habs")
            add(Events.Sport.HOCKEY, "Nashville Predators", "predators", "preds")
            add(Events.Sport.HOCKEY, "New Jersey Devils", "devils")
            add(Events.Sport.HOCKEY, "New York Islanders", "islanders", "isles")
            add(Events.Sport.HOCKEY, "New York Rangers", "rangers")
            add(Events.Sport.HOCKEY, "Ottawa Senators", "senators", "sens")
            add(Events.Sport.HOCKEY, "Philadelphia Flyers", "flyers")
            add(Events.Sport.HOCKEY, "Pittsburgh Penguins", "penguins", "pens")
            add(Events.Sport.HOCKEY, "San Jose Sharks", "sharks")
            add(Events.Sport.HOCKEY, "Seattle Kraken", "kraken")
            add(Events.Sport.HOCKEY, "St. Louis Blues", "blues")
            add(Events.Sport.HOCKEY, "Tampa Bay Lightning", "lightning", "bolts")
            add(Events.Sport.HOCKEY, "Toronto Maple Leafs", "leafs", "mapleleafs")
            add(Events.Sport.HOCKEY, "Vancouver Canucks", "canucks")
            add(Events.Sport.HOCKEY, "Vegas Golden Knights", "goldenknights", "knights")
            add(Events.Sport.HOCKEY, "Washington Capitals", "capitals", "caps")
            add(Events.Sport.HOCKEY, "Winnipeg Jets", "jets")
            // MLB
            add(Events.Sport.BASEBALL, "Arizona Diamondbacks", "diamondbacks", "dbacks")
            add(Events.Sport.BASEBALL, "Atlanta Braves", "braves")
            add(Events.Sport.BASEBALL, "Baltimore Orioles", "orioles")
            add(Events.Sport.BASEBALL, "Boston Red Sox", "redsox")
            add(Events.Sport.BASEBALL, "Chicago Cubs", "cubs")
            add(Events.Sport.BASEBALL, "Chicago White Sox", "whitesox")
            add(Events.Sport.BASEBALL, "Cincinnati Reds", "reds")
            add(Events.Sport.BASEBALL, "Cleveland Guardians", "guardians")
            add(Events.Sport.BASEBALL, "Colorado Rockies", "rockies")
            add(Events.Sport.BASEBALL, "Detroit Tigers", "tigers")
            add(Events.Sport.BASEBALL, "Houston Astros", "astros")
            add(Events.Sport.BASEBALL, "Kansas City Royals", "royals")
            add(Events.Sport.BASEBALL, "Los Angeles Angels", "angels")
            add(Events.Sport.BASEBALL, "Los Angeles Dodgers", "dodgers")
            add(Events.Sport.BASEBALL, "Miami Marlins", "marlins")
            add(Events.Sport.BASEBALL, "Milwaukee Brewers", "brewers")
            add(Events.Sport.BASEBALL, "Minnesota Twins", "twins")
            add(Events.Sport.BASEBALL, "New York Mets", "mets")
            add(Events.Sport.BASEBALL, "New York Yankees", "yankees", "yanks")
            add(Events.Sport.BASEBALL, "Oakland Athletics", "athletics")
            add(Events.Sport.BASEBALL, "Philadelphia Phillies", "phillies")
            add(Events.Sport.BASEBALL, "Pittsburgh Pirates", "pirates")
            add(Events.Sport.BASEBALL, "San Diego Padres", "padres")
            add(Events.Sport.BASEBALL, "San Francisco Giants", "giants")
            add(Events.Sport.BASEBALL, "Seattle Mariners", "mariners")
            add(Events.Sport.BASEBALL, "St. Louis Cardinals", "cardinals")
            add(Events.Sport.BASEBALL, "Tampa Bay Rays", "rays")
            add(Events.Sport.BASEBALL, "Texas Rangers", "rangers")
            add(Events.Sport.BASEBALL, "Toronto Blue Jays", "bluejays", "jays")
            add(Events.Sport.BASEBALL, "Washington Nationals", "nationals", "nats")
        }

    /** Strip "MIA - HEAT" / "GSW - WARRIORS" down to the nickname. */
    fun cleanSide(side: String): String {
        val t = side.trim()
        val m = abbrDash.matchEntire(t) ?: return t
        return m.groupValues[1].trim().ifEmpty { t }
    }

    fun entriesFor(side: String): List<Entry> {
        val cleaned = cleanSide(side)
        val key = cleaned.lowercase().replace(notKey, "")
        if (key.isEmpty()) return emptyList()
        byNickname[key]?.let { return it }
        val words =
            cleaned
                .lowercase()
                .replace(notWord, " ")
                .split(spaces)
                .filter { it.isNotEmpty() }
        if (words.size >= 2) {
            byNickname[words.takeLast(2).joinToString("")]?.let { return it }
            byNickname[words.last()]?.let { return it }
        } else if (words.size == 1) {
            byNickname[words[0]]?.let { return it }
        }
        return emptyList()
    }

    /**
     * Full TheSportsDB-ish name when [side] is a known nickname. Prefer the entry matching [preferSport] when the
     * nickname is shared across leagues.
     */
    fun expandSide(
        side: String,
        preferSport: Events.Sport? = null,
    ): String {
        val entries = entriesFor(side)
        if (entries.isEmpty()) return cleanSide(side)
        if (preferSport != null) entries.firstOrNull { it.sport == preferSport }?.let { return it.fullName }
        return entries.singleOrNull()?.fullName ?: cleanSide(side)
    }

    /**
     * Sport implied by both sides' nicknames. Shared nicknames (Panthers, Jets, …) only resolve when the opponent
     * points at the same league.
     */
    fun sportFromSides(
        left: String,
        right: String,
    ): Events.Sport? {
        val a = entriesFor(left)
        val b = entriesFor(right)
        if (a.isEmpty() && b.isEmpty()) return null
        if (a.isNotEmpty() && b.isNotEmpty()) {
            val shared = a.map { it.sport }.toSet().intersect(b.map { it.sport }.toSet())
            return shared.singleOrNull()
        }
        val one = (a.ifEmpty { b })
        return one.singleOrNull()?.sport
    }

    fun sportFromTitle(title: String): Events.Sport? {
        val sides = SportsDb.parseSides(title) ?: return null
        return sportFromSides(sides.left, sides.right)
    }
}
