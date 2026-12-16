package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ProviderFieldsTest {
    @Test
    fun wholeNumbersIncludeATrailingZeroAndTruncateAFraction() {
        assertEquals(2, ProviderFields.whole("2"))
        assertEquals(2, ProviderFields.whole("2.0"))
        assertEquals(7, ProviderFields.whole("7.5"))
        assertEquals(0, ProviderFields.whole("0.0"))
        assertNull(ProviderFields.whole(null))
        assertNull(ProviderFields.whole(""))
        assertNull(ProviderFields.whole("soon"))
        assertNull(ProviderFields.whole("NaN"))
    }

    @Test
    fun seasonKeepsSpecialsAndTheObjectKey() {
        assertEquals(0, ProviderFields.season("0", "1"))
        assertEquals(0, ProviderFields.season("0.0"))
        assertEquals(2, ProviderFields.season(null, "2"))
        assertEquals(2, ProviderFields.season("", "2.0"))
        assertEquals(3, ProviderFields.season("3.0", "1"))
        assertEquals(1, ProviderFields.season(null, "specials"))
        assertEquals(1, ProviderFields.season(null, null))
    }

    @Test
    fun oneIsTheXtreamFlagIncludingADecimalOne() {
        assertTrue(ProviderFields.one("1"))
        assertTrue(ProviderFields.one("1.0"))
        assertTrue(ProviderFields.one(" 1.0 "))
        assertFalse(ProviderFields.one("0"))
        assertFalse(ProviderFields.one("0.0"))
        assertFalse(ProviderFields.one("1.5"))
        assertFalse(ProviderFields.one(null))
        assertFalse(ProviderFields.one("true"))
    }
}
