package atelier.mobile.interfaceui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.text.font.FontWeight

@Composable
internal fun IdentiteProvisoire(contenu: @Composable () -> Unit) {
    val fond = colorResource(R.color.fond_provisoire)
    val encre = colorResource(R.color.encre_provisoire)
    val relief = colorResource(R.color.relief_provisoire)
    val base = if (isSystemInDarkTheme()) darkColorScheme() else lightColorScheme()
    val typographie = Typography()
    MaterialTheme(
        colorScheme = base.copy(
            primary = encre,
            onPrimary = fond,
            primaryContainer = relief,
            onPrimaryContainer = encre,
            inversePrimary = fond,
            secondary = encre,
            onSecondary = fond,
            secondaryContainer = relief,
            onSecondaryContainer = encre,
            tertiary = encre,
            onTertiary = fond,
            tertiaryContainer = relief,
            onTertiaryContainer = encre,
            background = fond,
            onBackground = encre,
            surface = fond,
            onSurface = encre,
            surfaceVariant = relief,
            onSurfaceVariant = encre,
            surfaceTint = encre,
            inverseSurface = encre,
            inverseOnSurface = fond,
            outline = encre,
            outlineVariant = encre,
            surfaceBright = fond,
            surfaceDim = relief,
            surfaceContainer = relief,
            surfaceContainerHigh = relief,
            surfaceContainerHighest = relief,
            surfaceContainerLow = fond,
            surfaceContainerLowest = fond
        ),
        shapes = Shapes(),
        typography = typographie.copy(
            bodySmall = typographie.bodySmall.copy(fontWeight = FontWeight.SemiBold)
        ),
        content = contenu
    )
}
