package com.tunedplayer.app.data

/**
 * Ready-made caption looks for Settings › Captions. Picking one writes the existing `cc_*` style fields (which sync
 * with the Tuned account); [Id.CUSTOM] is when the current look matches none of the named presets nor a saved My style.
 * Language, Show captions and Replay with captions are left alone.
 */
object CaptionPresets {
    enum class Id {
        DEFAULT,
        LARGE_YELLOW,
        OUTLINE_WHITE,
        SEMI_BOX,
        MY_STYLE,
        CUSTOM,
    }

    /** The visual fields a preset sets. */
    data class Look(
        val textScale: Float,
        val textColor: Int,
        val backgroundColor: Int,
        val backgroundOpacity: Float,
        val windowColor: Int,
        val edge: CaptionEdge,
        val edgeColor: Int,
        val font: CaptionFont,
        val bold: Boolean,
        val overrideStreamStyle: Boolean,
        val bottomPadding: Float,
    )

    val DEFAULT =
        Look(
            textScale = 1f,
            textColor = 0xFFFFFFFF.toInt(),
            backgroundColor = 0xFF000000.toInt(),
            backgroundOpacity = 0.6f,
            windowColor = 0x00000000,
            edge = CaptionEdge.OUTLINE,
            edgeColor = 0xFF000000.toInt(),
            font = CaptionFont.DEFAULT,
            bold = false,
            overrideStreamStyle = true,
            bottomPadding = 0.08f,
        )

    val LARGE_YELLOW =
        Look(
            textScale = 1.75f,
            textColor = 0xFFFFFF00.toInt(),
            backgroundColor = 0xFF000000.toInt(),
            backgroundOpacity = 0.35f,
            windowColor = 0x00000000,
            edge = CaptionEdge.OUTLINE,
            edgeColor = 0xFF000000.toInt(),
            font = CaptionFont.SANS,
            bold = true,
            overrideStreamStyle = true,
            bottomPadding = 0.08f,
        )

    val OUTLINE_WHITE =
        Look(
            textScale = 1.25f,
            textColor = 0xFFFFFFFF.toInt(),
            backgroundColor = 0xFF000000.toInt(),
            backgroundOpacity = 0f,
            windowColor = 0x00000000,
            edge = CaptionEdge.OUTLINE,
            edgeColor = 0xFF000000.toInt(),
            font = CaptionFont.SANS,
            bold = false,
            overrideStreamStyle = true,
            bottomPadding = 0.08f,
        )

    val SEMI_BOX =
        Look(
            textScale = 1.1f,
            textColor = 0xFFFFFFFF.toInt(),
            backgroundColor = 0xFF000000.toInt(),
            backgroundOpacity = 0.5f,
            windowColor = 0x00000000,
            edge = CaptionEdge.NONE,
            edgeColor = 0xFF000000.toInt(),
            font = CaptionFont.DEFAULT,
            bold = false,
            overrideStreamStyle = true,
            bottomPadding = 0.1f,
        )

    /** Named presets in picker order (My style is offered separately when saved). */
    val named: List<Pair<Id, Look>> =
        listOf(
            Id.DEFAULT to DEFAULT,
            Id.LARGE_YELLOW to LARGE_YELLOW,
            Id.OUTLINE_WHITE to OUTLINE_WHITE,
            Id.SEMI_BOX to SEMI_BOX,
        )

    fun lookOf(c: CaptionStyle) = Look(
        textScale = c.textScale,
        textColor = c.textColor,
        backgroundColor = c.backgroundColor,
        backgroundOpacity = c.backgroundOpacity,
        windowColor = c.windowColor,
        edge = c.edge,
        edgeColor = c.edgeColor,
        font = c.font,
        bold = c.bold,
        overrideStreamStyle = c.overrideStreamStyle,
        bottomPadding = c.bottomPadding,
    )

    fun apply(
        c: CaptionStyle,
        look: Look,
    ): CaptionStyle = c.copy(
        textScale = look.textScale,
        textColor = look.textColor,
        backgroundColor = look.backgroundColor,
        backgroundOpacity = look.backgroundOpacity,
        windowColor = look.windowColor,
        edge = look.edge,
        edgeColor = look.edgeColor,
        font = look.font,
        bold = look.bold,
        overrideStreamStyle = look.overrideStreamStyle,
        bottomPadding = look.bottomPadding,
    )

    fun matches(
        a: Look,
        b: Look,
    ): Boolean = a.textScale == b.textScale &&
        a.textColor == b.textColor &&
        a.backgroundColor == b.backgroundColor &&
        a.backgroundOpacity == b.backgroundOpacity &&
        a.windowColor == b.windowColor &&
        a.edge == b.edge &&
        a.edgeColor == b.edgeColor &&
        a.font == b.font &&
        a.bold == b.bold &&
        a.overrideStreamStyle == b.overrideStreamStyle &&
        a.bottomPadding == b.bottomPadding

    /** Which preset the current captions match; named presets win over My style when both fit. */
    fun match(
        c: CaptionStyle,
        myEncoded: String,
    ): Id {
        val look = lookOf(c)
        named.firstOrNull { matches(look, it.second) }?.let { return it.first }
        val my = decode(myEncoded)
        if (my != null && matches(look, my)) return Id.MY_STYLE
        return Id.CUSTOM
    }

    fun lookFor(
        id: Id,
        myEncoded: String,
    ): Look? = when (id) {
        Id.DEFAULT -> DEFAULT
        Id.LARGE_YELLOW -> LARGE_YELLOW
        Id.OUTLINE_WHITE -> OUTLINE_WHITE
        Id.SEMI_BOX -> SEMI_BOX
        Id.MY_STYLE -> decode(myEncoded)
        Id.CUSTOM -> null
    }

    fun encode(look: Look): String = listOf(
        look.textScale,
        look.textColor,
        look.backgroundColor,
        look.backgroundOpacity,
        look.windowColor,
        look.edge.name,
        look.edgeColor,
        look.font.name,
        if (look.bold) 1 else 0,
        if (look.overrideStreamStyle) 1 else 0,
        look.bottomPadding,
    ).joinToString("|")

    fun decode(encoded: String): Look? {
        if (encoded.isBlank()) return null
        val p = encoded.split('|')
        if (p.size != 11) return null
        return try {
            Look(
                textScale = p[0].toFloat(),
                textColor = p[1].toInt(),
                backgroundColor = p[2].toInt(),
                backgroundOpacity = p[3].toFloat(),
                windowColor = p[4].toInt(),
                edge = CaptionEdge.valueOf(p[5]),
                edgeColor = p[6].toInt(),
                font = CaptionFont.valueOf(p[7]),
                bold = p[8] == "1",
                overrideStreamStyle = p[9] == "1",
                bottomPadding = p[10].toFloat(),
            )
        } catch (_: RuntimeException) {
            null
        }
    }
}
