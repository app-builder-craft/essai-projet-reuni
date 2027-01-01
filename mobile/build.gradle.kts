plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.atelier.fabrication) apply false
}

val ktlint = configurations.create("ktlint") {
    isCanBeConsumed = false
    attributes {
        attribute(Bundling.BUNDLING_ATTRIBUTE, objects.named(Bundling.SHADOWED))
    }
}

dependencies {
    ktlint(libs.ktlint)
}

tasks.register<JavaExec>("verifierFormat") {
    classpath = ktlint
    mainClass = "com.pinterest.ktlint.Main"
    args("**/*.kt", "**/*.kts", "!**/.gradle/**", "!**/build/**")
}

tasks.register<JavaExec>("formater") {
    classpath = ktlint
    mainClass = "com.pinterest.ktlint.Main"
    args("--format", "**/*.kt", "**/*.kts", "!**/.gradle/**", "!**/build/**")
}
