import com.github.benmanes.gradle.versions.VersionsPlugin
import com.github.benmanes.gradle.versions.updates.DependencyUpdatesTask

initscript {
    repositories {
        gradlePluginPortal()
        mavenCentral()
    }
    dependencies {
        classpath("io.github.ben-manes:gradle-versions-plugin:0.67.0")
    }
}

apply<VersionsPlugin>()

gradle.rootProject(
    Action<Project> {
        tasks.withType<DependencyUpdatesTask>().configureEach {
            rejectVersionIf {
                // kotlinx-datetime publie une variante pour les applications restées sur l’API 0.6.
                candidate.group == "org.jetbrains.kotlinx" &&
                    candidate.module.startsWith("kotlinx-datetime") &&
                    candidate.version.endsWith("-compat")
            }
        }

        // La version alpha d’A2UI vient du catalogue, même si le lecteur est désactivé.
        // Les mises à jour du lecteur se vérifient avec Material 3 et le profil de publication.
        afterEvaluate {
            val catalogues = extensions.findByType<VersionCatalogsExtension>()
            catalogues?.find("libs")?.ifPresent { catalogue ->
                // Sonder aussi les versions que la coque met à disposition des futurs écrans et essais.
                val modulesDeclares = configurations.flatMap { configuration ->
                    configuration.dependencies.withType<ExternalModuleDependency>().map {
                        it.module
                    }
                }.toSet()
                val declarations = configurations.dependencyScope("versionsCatalogueDeclarees")
                configurations.resolvable("versionsCatalogue") { extendsFrom(declarations.get()) }
                catalogue.libraryAliases.forEach { alias ->
                    val dependance = catalogue.findLibrary(alias).get().get()
                    if (dependance.versionConstraint.requiredVersion.isNotEmpty() &&
                        dependance.group != "atelier" && dependance.module !in modulesDeclares
                    ) {
                        declarations.configure { dependencies.add(dependance) }
                    }
                }
            }
        }
    }
)
