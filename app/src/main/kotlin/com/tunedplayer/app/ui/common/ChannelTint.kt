package com.tunedplayer.app.ui.common

import android.content.Context
import android.graphics.Bitmap
import android.util.LruCache
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.palette.graphics.Palette
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.toBitmap
import com.tunedplayer.app.core.ChannelColour
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.Lighter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext

/**
 * Live TV list and guide colours from each channel's logo when one is cached, else from its name
 * ([ChannelColour]). Extraction runs off the screen thread and is remembered by logo URL so scrolling a long list
 * does not redo Palette work. At most [EXTRACT_PARALLEL] logos are decoded for colour at once, so a fast fling
 * cannot pile Palette work onto a weak box.
 */
object ChannelTint {
    private val cache = LruCache<String, ChannelColour.Swatch>(512)
    private val lock = Any()
    private val extractSlots = Semaphore(EXTRACT_PARALLEL)

    fun cached(logoUrl: String?): ChannelColour.Swatch? {
        if (logoUrl.isNullOrBlank()) return null
        synchronized(lock) { return cache.get(logoUrl) }
    }

    fun rememberName(name: String): ChannelColour.Swatch = ChannelColour.fromName(name)

    suspend fun swatch(
        context: Context,
        logoUrl: String?,
        name: String,
    ): ChannelColour.Swatch {
        val fallback = ChannelColour.fromName(name)
        if (logoUrl.isNullOrBlank()) return fallback
        synchronized(lock) { cache.get(logoUrl) }?.let { return it }
        if (Lighter.on.value) return fallback
        return extractSlots.withPermit {
            // Another row may have finished this URL while we waited for a slot.
            synchronized(lock) { cache.get(logoUrl) }?.let { return@withPermit it }
            if (Lighter.on.value) return@withPermit fallback
            val fromLogo = withContext(Dispatchers.IO) { extract(context, logoUrl) }
            val swatch = fromLogo ?: fallback
            synchronized(lock) { cache.put(logoUrl, swatch) }
            swatch
        }
    }

    @Suppress("TooGenericExceptionCaught") // Coil and Palette can fail many ways; a list scroll must never crash for a tint.
    private suspend fun extract(
        context: Context,
        logoUrl: String,
    ): ChannelColour.Swatch? {
        val request =
            ImageRequest
                .Builder(context)
                .data(logoUrl)
                .size(LOGO_SAMPLE)
                .allowHardware(false)
                .build()
        return try {
            val result = SingletonImageLoader.get(context).execute(request) as? SuccessResult ?: return null
            fromBitmap(result.image.toBitmap())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            AppLog.w(TAG, "Couldn't read a channel logo colour", e)
            null
        }
    }

    /** Picks a muted brand-like colour from [bitmap], skipping white/black plate logos when a chroma exists. */
    internal fun fromBitmap(bitmap: Bitmap): ChannelColour.Swatch? {
        val palette =
            Palette
                .from(bitmap)
                .clearFilters()
                .maximumColorCount(16)
                .generate()
        val candidates =
            listOfNotNull(
                palette.darkVibrantSwatch,
                palette.vibrantSwatch,
                palette.darkMutedSwatch,
                palette.mutedSwatch,
                palette.dominantSwatch,
            )
        for (swatch in candidates) {
            val rgb = swatch.rgb
            ChannelColour
                .fromRgb(
                    (rgb shr 16) and 0xFF,
                    (rgb shr 8) and 0xFF,
                    rgb and 0xFF,
                )?.let { return it }
        }
        return null
    }

    private const val TAG = "ChannelTint"
    private const val LOGO_SAMPLE = 64

    /** Same idea as BrowseWarm's art slots: a couple at a time is enough; the rest wait on the name colour. */
    private const val EXTRACT_PARALLEL = 2
}

/** Soft fill for a Live TV row or guide cell; updates when the logo's colour is ready. Null when colouring is off. */
@Composable
fun rememberChannelSwatch(
    logoUrl: String?,
    name: String,
    enabled: Boolean,
): ChannelColour.Swatch? {
    if (!enabled) return null
    val fallback = remember(name) { ChannelTint.rememberName(name) }
    var swatch by remember(logoUrl, name) { mutableStateOf(ChannelTint.cached(logoUrl) ?: fallback) }
    val context = LocalContext.current
    LaunchedEffect(logoUrl, name) {
        swatch = ChannelTint.swatch(context, logoUrl, name)
    }
    return swatch
}

fun ChannelColour.Swatch.composeFill(
    dark: Boolean,
    role: ChannelColour.Role,
): Color = Color(fill(dark, role))

fun ChannelColour.Swatch.composeTitle(
    dark: Boolean,
    role: ChannelColour.Role,
): Color = Color(title(dark, role))
