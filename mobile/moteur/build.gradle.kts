import atelier.fabrication.Produire
import org.gradle.api.artifacts.component.ModuleComponentIdentifier
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    `java-library`
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.atelier.fabrication)
}

val avecContrats = fileTree("contrats") { include("*.json") }.files.isNotEmpty()
val groupe = "io.github.app-builder-craft"
val versionAtelier = libs.versions.atelier.get()

kotlin {
    jvmToolchain(21)
    sourceSets.main {
        kotlin.setSrcDirs(emptyList<String>())
        kotlin.srcDir(tasks.named<Produire>("fabriquerMoteur").flatMap { it.sortie })
    }
}

java {
    sourceCompatibility = JavaVersion.VERSION_11
    targetCompatibility = JavaVersion.VERSION_11
    sourceSets.main { java.setSrcDirs(emptyList<String>()) }
}

tasks.compileJava { options.release = 11 }
tasks.compileKotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_11
        freeCompilerArgs.add("-Xjdk-release=11")
    }
    if (avecContrats) {
        val socle = configurations.compileClasspath.get().incoming.artifactView {
            componentFilter {
                it is ModuleComponentIdentifier && it.group == groupe && it.module == "socle"
            }
        }.files
        inputs.files(socle).withPropertyName("socle")
        compilerOptions.freeCompilerArgs.add(
            socle.elements.map { "-Xfriend-paths=${it.single().asFile.absolutePath}" }
        )
    }
}

dependencies {
    if (avecContrats) {
        api("$groupe:socle:$versionAtelier")
    } else {
        api(libs.coroutines)
        api(libs.datetime)
    }
    testImplementation(libs.junit)
}

tasks.compileTestKotlin {
    compilerOptions.jvmTarget.set(JvmTarget.JVM_11)
}
