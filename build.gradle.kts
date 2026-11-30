plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.android.test) apply false
    alias(libs.plugins.androidx.baselineprofile) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.multiplatform) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.room) apply false
    alias(libs.plugins.spotless)
    alias(libs.plugins.detekt)
}

// Formatting is ktlint's job (through Spotless), so reviews never argue about it. `./gradlew spotlessApply` fixes,
// CI runs `spotlessCheck`. Prettier does the same for YAML, JSON and Markdown (package.json).
spotless {
    val ktlintVersion = libs.versions.ktlint.get()
    kotlin {
        target("**/*.kt")
        // Vega/Tizen install Kotlin under node_modules; never format vendor trees.
        targetExclude("**/build/**", "**/node_modules/**")
        ktlint(ktlintVersion)
    }
    kotlinGradle {
        target("**/*.gradle.kts")
        targetExclude("**/build/**", "**/node_modules/**")
        ktlint(ktlintVersion)
    }
}

// Static analysis on every Kotlin file; any finding fails CI (no baseline).
detekt {
    buildUponDefaultConfig = true
    allRules = false
    parallel = true
    config.setFrom(files("config/detekt/detekt.yml"))
    source.setFrom(files("core/src", "data/src", "app/src", "baselineprofile/src", "smoketest/src", "fakeprovider/src", "tv/core/src"))
}

tasks.withType<io.gitlab.arturbosch.detekt.Detekt>().configureEach {
    jvmTarget = "21"
    reports {
        html.required.set(true)
        sarif.required.set(false)
        txt.required.set(false)
        xml.required.set(false)
        md.required.set(false)
    }
}

// Kotlin/JS (tv/core) fetches Node and Yarn from repositories it would add to the project, which settings.gradle.kts's
// FAIL_ON_PROJECT_REPOS refuses. settings.gradle.kts declares those two repositories, so the plugin adds none of its own.
plugins.withType<org.jetbrains.kotlin.gradle.targets.js.nodejs.NodeJsPlugin> {
    the<org.jetbrains.kotlin.gradle.targets.js.nodejs.NodeJsEnvSpec>().downloadBaseUrl.set(null as String?)
}
plugins.withType<org.jetbrains.kotlin.gradle.targets.js.yarn.YarnPlugin> {
    the<org.jetbrains.kotlin.gradle.targets.js.yarn.YarnRootEnvSpec>().downloadBaseUrl.set(null as String?)
}
