import atelier.fabrication.ProduireRaccord
import java.net.URI

plugins {
    alias(libs.plugins.android.library)
}

val contrats = rootProject.fileTree("moteur/contrats") { include("*.json") }.files
val avecPages = providers.gradleProperty("pagesA2ui").isPresent
val divkit = providers.gradleProperty("pagesDivkit").orNull == "true"
val groupe = "io.github.app-builder-craft"
val versionAtelier = libs.versions.atelier.get()
val adressesLocales = providers.gradlePropertiesPrefixedBy("adresseLocale.").get()
    .mapKeys { (cle, _) -> cle.removePrefix("adresseLocale.") }
require(adressesLocales.keys.all { nom -> contrats.any { it.nameWithoutExtension == nom } }) {
    "adresseLocale : contrat inconnu"
}
val adressesValidees = adressesLocales.mapValues { (nom, adresse) ->
    val uri = URI(adresse)
    require(
        uri.scheme == "http" && uri.host == "127.0.0.1" &&
            uri.port in 1..65535 && uri.rawUserInfo == null &&
            uri.rawQuery == null && uri.rawFragment == null &&
            uri.rawPath.matches(Regex("(/[A-Za-z0-9._~-]+)*/?")) &&
            uri.normalize().rawPath == uri.rawPath &&
            uri.rawPath.split('/').none { it in setOf(".", "..") }
    ) {
        "adresseLocale.$nom : HTTP local (127.0.0.1), port et chemin canonique"
    }
    uri.toASCIIString().trimEnd('/')
}

android {
    namespace = "atelier.mobile.android.client"
    compileSdk {
        version = release(libs.versions.compileSdk.get().toInt()) {
            minorApiLevel = libs.versions.compileSdkMinor.get().toInt()
        }
    }
    buildToolsVersion = libs.versions.buildTools.get()
    defaultConfig {
        minSdk = libs.versions.minSdk.get().toInt()
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

androidComponents.finalizeDsl {
    it.sourceSets.configureEach {
        java.setSrcDirs(emptyList<String>())
        kotlin.setSrcDirs(emptyList<String>())
    }
}

androidComponents.onVariants { variante ->
    if (contrats.isNotEmpty()) {
        val suffixe = variante.name.replaceFirstChar { it.uppercaseChar() }
        val pont = tasks.register<ProduireRaccord>("fabriquerRaccord$suffixe") {
            this.pages.set(avecPages)
            this.adresses.set(if (variante.buildType == "debug") adressesValidees else emptyMap())
            sortie.set(layout.buildDirectory.dir("generated/raccord/${variante.name}"))
        }
        variante.sources.kotlin?.addGeneratedSourceDirectory(pont, ProduireRaccord::sortie)
    }
}

dependencies {
    api(project(":moteur"))
    if (contrats.isNotEmpty()) api("$groupe:android:$versionAtelier")
    if (avecPages) {
        val lecteur = if (divkit) "pages-divkit" else "pages-a2ui"
        api("$groupe:$lecteur:$versionAtelier")
    }
}
