package com.upperroomdfw.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val SkyDeep = Color(0xFF0C4A6E)
val SkyPrimary = Color(0xFF0369A1)
val SkyMedium = Color(0xFF0284C7)
val SkyBaby = Color(0xFF38BDF8)
val SkyLight = Color(0xFFE0F2FE)
val GoldAccent = Color(0xFFF59E0B)
val SurfaceBg = Color(0xFFF8FAFC)
val SlateText = Color(0xFF0F172A)
val SlateMuted = Color(0xFF475569)

private val UpperRoomColorScheme = lightColorScheme(
    primary = SkyPrimary,
    onPrimary = Color.White,
    primaryContainer = SkyLight,
    onPrimaryContainer = SkyDeep,
    secondary = SkyMedium,
    onSecondary = Color.White,
    tertiary = GoldAccent,
    onTertiary = SlateText,
    background = SurfaceBg,
    onBackground = SlateText,
    surface = Color.White,
    onSurface = SlateText
)

@Composable
fun UpperRoomTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = UpperRoomColorScheme,
        content = content
    )
}
