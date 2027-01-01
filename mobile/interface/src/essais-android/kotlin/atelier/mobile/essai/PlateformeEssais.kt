package atelier.mobile.essai

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.util.Log
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.junit4.accessibility.enableAccessibilityChecks
import androidx.compose.ui.test.tryPerformAccessibilityChecks
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.AndroidJUnitRunner
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckResultUtils.matchesCheck
import com.google.android.apps.common.testing.accessibility.framework.checks.SpeakableTextPresentCheck
import com.google.android.apps.common.testing.accessibility.framework.checks.TouchTargetSizeCheck
import com.google.android.apps.common.testing.accessibility.framework.integrations.espresso.AccessibilityValidator
import org.hamcrest.CoreMatchers.anyOf
import org.hamcrest.CoreMatchers.not

class LanceurEssais : AndroidJUnitRunner() {
    @Volatile
    internal var configuration: Configuration? = null

    override fun newApplication(cl: ClassLoader, className: String, context: Context): Application =
        super.newApplication(cl, ApplicationEssais::class.java.name, context)

    override fun newActivity(cl: ClassLoader, className: String, intent: Intent): Activity =
        super.newActivity(cl, className, intent).also { activite ->
            configuration?.let(activite::applyOverrideConfiguration)
        }
}

internal fun configurationEssai(sombre: Boolean, bloc: () -> Unit) {
    val lanceur = InstrumentationRegistry.getInstrumentation() as LanceurEssais
    lanceur.configuration = Configuration().apply {
        fontScale = 2f
        uiMode = if (sombre) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    }
    try {
        bloc()
    } finally {
        lanceur.configuration = null
    }
}

internal fun accessibiliteEssai(compose: ComposeTestRule) {
    val api = Build.VERSION.SDK_INT
    if (api < 34) {
        Log.i("AtelierEssais", "API $api : accessibilité AndroidX sautée (API 34 requise).")
        return
    }
    compose.enableAccessibilityChecks(
        AccessibilityValidator().setRunChecksFromRootView(true).setCaptureScreenshots(false)
            .setSuppressingResultMatcher(
                not(
                    anyOf(
                        matchesCheck(SpeakableTextPresentCheck::class.java),
                        matchesCheck(TouchTargetSizeCheck::class.java)
                    )
                )
            )
    )
}

internal fun verifierAccessibilite(compose: ComposeTestRule) {
    if (Build.VERSION.SDK_INT >= 34) {
        compose.onAllNodes(isRoot()).tryPerformAccessibilityChecks()
    }
}
