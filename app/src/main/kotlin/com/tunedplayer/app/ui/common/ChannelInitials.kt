package com.tunedplayer.app.ui.common

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import com.tunedplayer.app.core.ChannelNames
import kotlin.math.min

private const val SATURATION = 0.45f
private const val LIGHTNESS = 0.36f
private const val TEXT_FRACTION = 0.4f

/** The colour behind a channel's initials: the same for the same name, on the app's screens and the player's card. */
fun initialsColour(name: String): Color = Color.hsl(ChannelNames.hue(name).toFloat(), SATURATION, LIGHTNESS)

/**
 * A channel with no logo, or one whose logo won't load, shows its initials on a colour from its name ("TO" for
 * "|UK| Thames One"), like the Samsung app and the website, rather than an empty grey box (docs/decisions/branding.md).
 * It's decoration beside the name, so a screen reader skips it. Drawn in one pass with no extra layout, so a long list
 * of logo-less channels stays as fast as one with logos.
 */
@Composable
fun ChannelInitials(
    name: String,
    modifier: Modifier = Modifier,
) {
    val initials = remember(name) { ChannelNames.initials(name) }
    val fill = remember(name) { initialsColour(name) }
    val measurer = rememberTextMeasurer(cacheSize = 0)
    Spacer(
        modifier.drawWithCache {
            val text =
                measurer.measure(
                    initials,
                    TextStyle(
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = (min(size.width, size.height) * TEXT_FRACTION).toSp(),
                    ),
                    maxLines = 1,
                )
            val at = Offset((size.width - text.size.width) / 2f, (size.height - text.size.height) / 2f)
            onDrawBehind {
                drawRect(fill)
                drawText(text, topLeft = at)
            }
        },
    )
}

/** [ChannelInitials] for a View, such as the player's channel card ([com.tunedplayer.app.player.ChannelZap]). */
class InitialsDrawable(
    name: String,
    private val radius: Float,
) : Drawable() {
    private val initials = ChannelNames.initials(name)
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = initialsColour(name).toArgb() }
    private val ink =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            typeface = Typeface.DEFAULT_BOLD
            textAlign = Paint.Align.CENTER
        }
    private val box = RectF()

    override fun draw(canvas: Canvas) {
        box.set(bounds)
        canvas.drawRoundRect(box, radius, radius, fill)
        ink.textSize = min(box.width(), box.height()) * TEXT_FRACTION
        canvas.drawText(initials, box.centerX(), box.centerY() - (ink.descent() + ink.ascent()) / 2f, ink)
    }

    override fun setAlpha(alpha: Int) {
        fill.alpha = alpha
        ink.alpha = alpha
    }

    override fun setColorFilter(colorFilter: ColorFilter?) {
        fill.colorFilter = colorFilter
        ink.colorFilter = colorFilter
    }

    @Deprecated("Deprecated in Java")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}
