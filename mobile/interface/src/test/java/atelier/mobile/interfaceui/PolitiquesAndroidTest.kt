package atelier.mobile.interfaceui

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

class PolitiquesAndroidTest {
    private val avecContrats = System.getProperty("avecContrats").toBoolean()
    private val reseauLocal = System.getProperty("reseauLocal").toBoolean()

    @Test
    fun manifesteFusionneControleLeReseauEtLesPermissions() {
        val manifeste = manifesteFusionne()
        val application = manifeste.enfants().single { it.tagName == "application" }
        assertEquals(
            "Politique réseau obligatoire.",
            if (reseauLocal) "@xml/securite_reseau_locale" else "@xml/securite_reseau",
            application.android("networkSecurityConfig")
        )
        val identifiant = manifeste.getAttribute("package")
        val permissionInterne = "$identifiant.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"
        val internet = "android.permission.INTERNET"
        val permissions = manifeste.enfants()
            .filter { it.tagName.startsWith("uses-permission") }
            .map { it.android("name") }.toSet()
        val attendues = if (avecContrats) {
            setOf(
                permissionInterne,
                internet,
                "android.permission.ACCESS_NETWORK_STATE"
            )
        } else {
            setOf(permissionInterne)
        }
        assertEquals("Liste explicite des permissions", attendues, permissions)
    }

    @Test
    fun seulLeDebugConfigureAccepteLeTraficLocal() {
        val fichiers = ressources("securite_reseau")
        for (fichier in fichiers) verifierReseau(fichier, emptySet())
        val locale = File("src/local/res/xml/securite_reseau_locale.xml")
        assertEquals(listOf(locale), ressources("securite_reseau_locale", locale))
        verifierReseau(locale, setOf("127.0.0.1"))
    }

    private fun verifierReseau(fichier: File, hotesLocaux: Set<String>) {
        val reseau = racine(fichier)
        val regles = reseau.enfants()
        val base = regles.single { it.tagName == "base-config" }
        assertEquals("false", base.getAttribute("cleartextTrafficPermitted"))
        val boucle = regles.single { regle ->
            regle.tagName == "domain-config" && regle.enfants().any {
                it.tagName == "domain" && it.textContent.trim() == "127.0.0.1"
            }
        }
        assertEquals(
            "Règle explicite pour la boucle locale dans $fichier.",
            ("127.0.0.1" in hotesLocaux).toString(),
            boucle.getAttribute("cleartextTrafficPermitted")
        )
        val clairs = regles.filter {
            it != base &&
                it.getAttribute("cleartextTrafficPermitted") == "true"
        }
        assertEquals(if (hotesLocaux.isEmpty()) 0 else 1, clairs.size)
        assertEquals(
            hotesLocaux,
            clairs.flatMap { regle ->
                assertEquals("domain-config", regle.tagName)
                regle.enfants().map {
                    assertEquals("domain", it.tagName)
                    assertEquals("false", it.getAttribute("includeSubdomains"))
                    it.textContent.trim()
                }
            }.toSet()
        )
        val tous = reseau.getElementsByTagName("*")
        for (i in 0 until tous.length) {
            val regle = tous.item(i) as Element
            if (regle.hasAttribute("cleartextTrafficPermitted") && regle !in clairs) {
                assertEquals("false", regle.getAttribute("cleartextTrafficPermitted"))
            }
        }
    }

    @Test
    fun sauvegardesEtTransfertsExcluentLesDonnees() {
        val manifeste = manifesteFusionne()
        val application = manifeste.enfants().single { it.tagName == "application" }
        assertEquals(
            "Sauvegarde automatique interdite.",
            "false",
            application.android("allowBackup")
        )
        assertEquals(
            "Sauvegarde Android 11 et antérieur interdite.",
            "false",
            application.android("fullBackupContent")
        )
        assertEquals(
            "Exclusions de transfert obligatoires.",
            "@xml/exclusions_sauvegarde",
            application.android("dataExtractionRules")
        )
        val domaines = setOf(
            "root", "file", "database", "sharedpref", "external",
            "device_root", "device_file", "device_database", "device_sharedpref"
        )
        for (fichier in ressources("exclusions_sauvegarde")) {
            val regles = racine(fichier)
            for (mode in listOf("cloud-backup", "device-transfer")) {
                val exclusions = regles.enfants().single { it.tagName == mode }.enfants()
                val exclus = exclusions.filter {
                    it.tagName == "exclude" &&
                        it.getAttribute("path") == "."
                }
                    .map { it.getAttribute("domain") }.toSet()
                assertEquals(
                    "Exclure toutes les données pour $mode dans $fichier.",
                    domaines,
                    exclus
                )
            }
        }
    }

    private fun ressources(
        nom: String,
        principale: File = File("src/main/res/xml/$nom.xml")
    ): List<File> {
        assertTrue("Ressource obligatoire : $nom.", principale.isFile)
        return File("src").walkTopDown().filter {
            val dossier = it.parentFile
            it.name == "$nom.xml" && dossier?.name?.startsWith("xml") == true &&
                dossier.parentFile?.name == "res"
        }.toList()
    }

    private fun manifesteFusionne(): Element =
        racine(File(requireNotNull(System.getProperty("manifeste"))))

    private fun racine(fichier: File): Element = DocumentBuilderFactory.newInstance().apply {
        isNamespaceAware = true
        setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
    }.newDocumentBuilder().parse(fichier).documentElement

    private fun Element.android(nom: String): String =
        getAttributeNS("http://schemas.android.com/apk/res/android", nom)

    private fun Element.enfants(): List<Element> =
        (0 until childNodes.length).mapNotNull { childNodes.item(it) as? Element }
}
