pluginManagement {
    repositories {
        exclusiveContent {
            forRepository {
                ivy {
                    url = uri(
                        providers.environmentVariable("ATELIER_DEPOT").orElse(
                            "https://github.com/app-builder-craft/atelier-mobile/releases/download"
                        ).get()
                    )
                    isAllowInsecureProtocol = url.scheme == "http" && url.host == "127.0.0.1"
                    patternLayout {
                        artifact("v[revision]/[artifact]-[revision](-[classifier]).[ext]")
                        ivy("v[revision]/[module]-[revision].ivy.xml")
                    }
                    metadataSources {
                        gradleMetadata()
                        ivyDescriptor()
                    }
                }
            }
            filter { includeGroupByRegex("io[.]github[.]app-builder-craft([.].*)?") }
        }
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        exclusiveContent {
            forRepository {
                ivy {
                    url = uri(
                        providers.environmentVariable("ATELIER_DEPOT").orElse(
                            "https://github.com/app-builder-craft/atelier-mobile/releases/download"
                        ).get()
                    )
                    isAllowInsecureProtocol = url.scheme == "http" && url.host == "127.0.0.1"
                    patternLayout {
                        artifact("v[revision]/[artifact]-[revision](-[classifier]).[ext]")
                        ivy("v[revision]/[module]-[revision].ivy.xml")
                    }
                    metadataSources {
                        gradleMetadata()
                        ivyDescriptor()
                    }
                }
            }
            filter { includeGroup("io.github.app-builder-craft") }
        }
        google()
        mavenCentral()
    }
}

rootProject.name = "coque-mobile"
include(":interface", ":moteur-android", ":moteur")
require(
    providers.gradleProperty("pagesDivkit").orNull != "true" ||
        providers.gradleProperty("pagesA2ui").isPresent
) { "pagesDivkit exige pagesA2ui" }

require(file("gradle/verification-metadata.xml").isFile) {
    "Empreintes de l’atelier absentes : lancez ./actualiser-atelier."
}
