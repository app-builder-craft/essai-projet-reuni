package atelier.mobile.essai

import android.app.Application
import android.content.res.Configuration
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import atelier.mobile.android.FournisseurService
import atelier.mobile.moteur.Service
import kotlinx.coroutines.runBlocking
import org.junit.rules.TestRule
import org.junit.runner.Description
import org.junit.runners.model.Statement

class ApplicationEssais :
    Application(),
    FournisseurService {
    @Volatile
    override var service: Service? = null
}

/** Relance chaque parcours à 200 %, dans les deux thèmes. */
class ParcoursAndroid<A : ComponentActivity>(private val activite: Class<A>) : TestRule {
    lateinit var faux: ServiceFactice
        private set
    lateinit var compose: ComposeTestRule
        private set
    private var scenario: ActivityScenario<A>? = null

    fun texte(id: Int): String = ApplicationProvider.getApplicationContext<Application>()
        .getString(id)

    fun ouvrir() {
        scenario?.close()
        scenario = ActivityScenario.launch(activite)
    }

    fun recreer() {
        requireNotNull(scenario).recreate()
        compose.waitForIdle()
    }

    fun relireSession() {
        runBlocking { faux.relireSession() }
        compose.waitForIdle()
    }

    override fun apply(base: Statement, description: Description): Statement =
        object : Statement() {
            override fun evaluate() {
                for (sombre in listOf(false, true)) jouer(base, description, sombre)
            }
        }

    private fun jouer(base: Statement, description: Description, sombre: Boolean) {
        val application = ApplicationProvider.getApplicationContext<ApplicationEssais>()
        configurationEssai(sombre) {
            ServiceFactice().use {
                faux = it
                application.service = faux.service
                compose = createEmptyComposeRule()
                val parcours = object : Statement() {
                    override fun evaluate() {
                        accessibiliteEssai(compose)
                        base.evaluate()
                        controler(sombre)
                        recreer()
                        controler(sombre)
                    }
                }
                try {
                    compose.apply(parcours, description).evaluate()
                } finally {
                    try {
                        scenario?.close()
                    } finally {
                        scenario = null
                        application.service = null
                    }
                }
            }
        }
    }

    private fun controler(sombre: Boolean) {
        requireNotNull(scenario).onActivity {
            val configuration = it.resources.configuration
            check(configuration.fontScale == 2f) { "La police à 200 % n’a pas été activée" }
            val nuit = configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
            val attendu = if (sombre) {
                Configuration.UI_MODE_NIGHT_YES
            } else {
                Configuration.UI_MODE_NIGHT_NO
            }
            check(nuit == attendu) { "Le thème demandé n’a pas été activé" }
        }
        compose.onRoot().fetchSemanticsNode()
        verifierAccessibilite(compose)
    }
}
