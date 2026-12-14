package com.tunedplayer.app.player

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import com.tunedplayer.app.R
import com.tunedplayer.app.data.OwnLists
import com.tunedplayer.app.data.Picks
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.premium.Premium
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first

/**
 * Auto-tune chrome: **Next stream** (Melvin, 2026-11-17) plus **Save channel** / **Add to list** after a channel lands
 * (GridStreamr "for the next game", 2026-12-13). One stream only — these only bookmark or move the queue.
 */
internal class TuneChrome(
    private val activity: ComponentActivity,
    private val picks: Picks,
    private val lists: OwnLists,
    private val premiumUnlocked: () -> Boolean,
    private val hasNext: () -> Boolean,
    private val onNext: () -> Unit,
    private val currentId: () -> Long?,
) {
    private val density = activity.resources.displayMetrics.density
    private var controls = false
    private var nextFlash: Job? = null
    private var saveFlash: Job? = null
    private var activeId: Long? = null

    private val nextButton =
        actionButton(activity.getString(R.string.tune_next)) {
            onNext()
            refreshNext()
        }

    private val favourite =
        actionButton(activity.getString(R.string.tune_save)) {
            val id = activeId ?: currentId() ?: return@actionButton
            picks.setFavourite(id, true)
            Toast.makeText(activity, activity.getString(R.string.tune_saved), Toast.LENGTH_SHORT).show()
            hideSave()
        }

    private val addToList =
        actionButton(activity.getString(R.string.tune_save_list)) {
            val id = activeId ?: currentId() ?: return@actionButton
            if (!premiumUnlocked()) {
                Premium.open(activity)
                return@actionButton
            }
            activity.lifecycleScope.launchSafely("TuneChrome") { pickList(id) }
        }

    private val saveRow =
        LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            visibility = View.GONE
            addView(favourite)
            addView(
                addToList,
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    marginStart = (8 * density).toInt()
                },
            )
        }

    fun attach(root: FrameLayout) {
        root.addView(
            nextButton,
            FrameLayout
                .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.END)
                .apply {
                    marginEnd = (24 * density).toInt()
                    bottomMargin = (BOTTOM_DP * density).toInt()
                },
        )
        root.addView(
            saveRow,
            FrameLayout
                .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.START)
                .apply {
                    marginStart = (24 * density).toInt()
                    bottomMargin = (BOTTOM_DP * density).toInt()
                },
        )
    }

    fun onControls(visibility: Int) {
        controls = visibility == View.VISIBLE
        refreshNext()
        refreshSave()
    }

    /** A channel was found: show Next stream for a moment. */
    fun flashNext() {
        nextFlash?.cancel()
        nextFlash =
            activity.lifecycleScope.launchSafely("TuneChrome") {
                nextButton.visibility = if (hasNext()) View.VISIBLE else View.GONE
                delay(FLASH_MS)
                nextFlash = null
                refreshNext()
            }
    }

    /** Auto-tune settled on [itemId]: show Save beside Next stream. */
    fun flashSave(itemId: Long) {
        activeId = itemId
        saveFlash?.cancel()
        saveFlash =
            activity.lifecycleScope.launchSafely("TuneChrome") {
                saveRow.visibility = View.VISIBLE
                delay(FLASH_MS)
                saveFlash = null
                refreshSave()
            }
    }

    /** Settled: flash Next and Save together. */
    fun flashSettled(itemId: Long?) {
        flashNext()
        itemId?.let(::flashSave)
    }

    private fun hideSave() {
        saveFlash?.cancel()
        saveFlash = null
        activeId = null
        refreshSave()
    }

    private fun refreshNext() {
        if (nextFlash != null && !controls) return
        nextButton.visibility = if (controls && hasNext()) View.VISIBLE else View.GONE
    }

    private fun refreshSave() {
        if (saveFlash != null && !controls) return
        saveRow.visibility = if (controls && activeId != null) View.VISIBLE else View.GONE
        if (saveRow.visibility != View.VISIBLE && saveFlash == null) activeId = null
    }

    private suspend fun pickList(itemId: Long) {
        val all = lists.all.first()
        if (all.isEmpty()) {
            lists.create(activity.getString(R.string.tune_save_list_default), itemId)
            Toast.makeText(activity, activity.getString(R.string.tune_save_list_done), Toast.LENGTH_SHORT).show()
            hideSave()
            return
        }
        val names = all.map { it.name }.toTypedArray()
        activity.runOnUiThread {
            android.app.AlertDialog
                .Builder(activity)
                .setTitle(R.string.list_add_title)
                .setItems(names) { _, which ->
                    val list = all.getOrNull(which) ?: return@setItems
                    activity.lifecycleScope.launchSafely("TuneChrome") {
                        lists.set(list.id, itemId, true)
                        Toast.makeText(activity, activity.getString(R.string.tune_save_list_done), Toast.LENGTH_SHORT).show()
                        hideSave()
                    }
                }.setNegativeButton(android.R.string.cancel, null)
                .show()
        }
    }

    private fun actionButton(
        label: String,
        onClick: () -> Unit,
    ): TextView = TextView(activity).apply {
        text = label
        setTextColor(Color.WHITE)
        textSize = 15f
        val padH = (20 * density).toInt()
        val padV = (10 * density).toInt()
        setPadding(padH, padV, padH, padV)
        background =
            GradientDrawable().apply {
                cornerRadius = 6 * density
                setColor(BACKGROUND)
                setStroke((1 * density).toInt(), Color.WHITE)
            }
        isFocusable = true
        isClickable = true
        setOnClickListener { onClick() }
    }

    private companion object {
        const val FLASH_MS = 5_000L
        const val BOTTOM_DP = 112
        const val BACKGROUND = 0x99000000.toInt()
    }
}
