package com.tunedplayer.app.ui.common

import android.speech.SpeechRecognizer
import com.tunedplayer.app.R
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Voice failures on Android TV must point the person at Tuned's mic or the D-pad keyboard (#596). */
class VoiceErrorMessageTest {
    @Test
    fun clientErrorsStayQuiet() {
        assertNull(voiceErrorMessage(SpeechRecognizer.ERROR_CLIENT))
    }

    @Test
    fun noMatchAndTimeoutSuggestRetryOrKeyboard() {
        assertEquals(R.string.voice_error_no_match, voiceErrorMessage(SpeechRecognizer.ERROR_NO_MATCH))
        assertEquals(R.string.voice_error_no_match, voiceErrorMessage(SpeechRecognizer.ERROR_SPEECH_TIMEOUT))
    }

    @Test
    fun permissionDenialIsExplicit() {
        assertEquals(R.string.voice_error_no_permission, voiceErrorMessage(SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS))
    }

    @Test
    fun otherErrorsUseTheGenericLine() {
        assertEquals(R.string.voice_error_failed, voiceErrorMessage(SpeechRecognizer.ERROR_NETWORK))
        assertEquals(R.string.voice_error_failed, voiceErrorMessage(SpeechRecognizer.ERROR_AUDIO))
    }
}
