// AGP 9 compiles Kotlin itself (built-in Kotlin), so there is no org.jetbrains.kotlin.android plugin.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.androidx.baselineprofile)
}

android {
    namespace = "com.tunedplayer.app"
    // Compose 1.13 needs Android 37.1's APIs to compile against (minSdk and targetSdk are unchanged).
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }

    defaultConfig {
        applicationId = "com.tunedplayer.app"
        minSdk = 26
        targetSdk = 36
        // Release builds take these from the workflow (run number and package.json), like Liftsmith.
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "0.1.0"
        // Subtitle search's OpenSubtitles.com key, from the OPENSUBTITLES_API_KEY secret; builds without it hide the search.
        val openSubtitlesKey = System.getenv("OPENSUBTITLES_API_KEY").orEmpty().trim()
        buildConfigField("String", "OPENSUBTITLES_API_KEY", "\"$openSubtitlesKey\"")
        // The app's TMDB key (a v4 read token or v3 key) from the release secret, never committed; without it TMDB is off.
        buildConfigField("String", "TMDB_API_KEY", "\"${System.getenv("TMDB_API_KEY").orEmpty()}\"")
        // MDBList key for Tomatometer, Popcornmeter and IMDb on film/show pages (docs/decisions/player.md); without it
        // those badges stay off. From the MDBLIST_API_KEY release secret, never committed.
        buildConfigField("String", "MDBLIST_API_KEY", "\"${System.getenv("MDBLIST_API_KEY").orEmpty().trim()}\"")
        // Trakt's app keys (docs/decisions/trakt.md): from the release workflow's secrets, never committed. Without
        // them the Trakt settings stay hidden.
        // Signing in on a TV with a phone (docs/decisions/onboarding.md): the relay and phone page, in both builds.
        val tvSignIn = System.getenv("TV_SIGNIN_URL")?.trim()?.takeIf { it.isNotEmpty() } ?: "https://www.tunedplayer.com"
        buildConfigField("String", "TV_SIGNIN_URL", "\"$tvSignIn\"")
        buildConfigField("String", "TRAKT_CLIENT_ID", "\"${System.getenv("TRAKT_CLIENT_ID").orEmpty()}\"")
        // Simkl's app key (docs/decisions/simkl.md): from the release workflow's secret, never committed. Without it
        // the Simkl settings stay hidden.
        buildConfigField("String", "SIMKL_CLIENT_ID", "\"${System.getenv("SIMKL_CLIENT_ID").orEmpty()}\"")
        // Ties a release's error reports to the R8 mapping the Release workflow uploads to Sentry under the same id
        // (docs/decisions/diagnostics.md#sentry-melvin-2026-12-11). Empty in other builds.
        val proguardUuid = System.getenv("SENTRY_PROGUARD_UUID").orEmpty().trim()
        buildConfigField("String", "SENTRY_PROGUARD_UUID", "\"$proguardUuid\"")
        // The commit this build came from, shown as plain text at the bottom of Settings (Melvin, 2026-11-18). CI and Release
        // pass GIT_COMMIT (a pull request's own head, not GitHub's merge commit); local builds ask git. Empty hides the line.
        val gitCommit =
            System.getenv("GIT_COMMIT")?.takeIf { it.isNotBlank() }
                ?: runCatching {
                    providers
                        .exec {
                            commandLine("git", "rev-parse", "HEAD")
                            isIgnoreExitValue = true
                        }.standardOutput.asText
                        .get()
                }.getOrNull()
        buildConfigField("String", "GIT_COMMIT", "\"${gitCommit.orEmpty().trim().take(7)}\"")
    }

    // Three builds of the same app (docs/decisions/premium.md). `github` is the sideload GitHub Releases still ship for
    // the Play migration: it no longer fetches later GitHub APKs. `play` is for Google Play: no self-updater (stores
    // don't allow REQUEST_INSTALL_PACKAGES). `amazon` is
    // for the Amazon Appstore on Fire TV (docs/decisions/tv.md#fire-tv): no Google Play services, so no Play Billing
    // and no Play updates; Premium comes from the Tuned account. None fills in a server (Melvin, 2026-11-19).
    // STORE names the build to the server and the usage stats.
    flavorDimensions += "store"
    productFlavors {
        create("github") {
            dimension = "store"
            buildConfigField("String", "STORE", "\"github\"")
            buildConfigField("boolean", "GITHUB_UPDATES", "true")
            buildConfigField("boolean", "PREMIUM_ALWAYS", "true")
            buildConfigField("String", "DEVICES_URL", "\"\"")
        }
        create("play") {
            dimension = "store"
            buildConfigField("String", "STORE", "\"play\"")
            buildConfigField("boolean", "GITHUB_UPDATES", "false")
            buildConfigField("boolean", "PREMIUM_ALWAYS", "false")
            // The Premium device list (docs/decisions/premium.md); without it a store build has no device limit.
            buildConfigField("String", "DEVICES_URL", "\"${System.getenv("PREMIUM_DEVICES_URL").orEmpty()}\"")
        }
        create("amazon") {
            dimension = "store"
            buildConfigField("String", "STORE", "\"amazon\"")
            buildConfigField("boolean", "GITHUB_UPDATES", "false")
            buildConfigField("boolean", "PREMIUM_ALWAYS", "false")
            buildConfigField("String", "DEVICES_URL", "\"${System.getenv("PREMIUM_DEVICES_URL").orEmpty()}\"")
        }
    }

    signingConfigs {
        create("release") {
            val keystore = System.getenv("ANDROID_KEYSTORE_PATH")
            if (keystore != null) {
                storeFile = file(keystore)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "upload"
                keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        getByName("release") {
            if (System.getenv("ANDROID_KEYSTORE_PATH") != null) signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        getByName("debug") {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        // Any warning fails CI, like Liftsmith's ESLint --max-warnings 0.
        warningsAsErrors = true
        abortOnError = true
        checkDependencies = true
        // A plain-text report as well, which CI prints to the job log when lint fails.
        textReport = true
        // Versions are Dependabot's job (weekly, grouped); a newer release on Maven must not fail an unrelated change.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi")
        // IPTV servers stream over plain HTTP (docs/decisions/security.md).
        disable += "InsecureBaseConfiguration"
    }

    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "/META-INF/versions/9/OSGI-INF/MANIFEST.MF")
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = true
        unitTests.all { test ->
            // The whole failure in the log, not just its class and line, since the test report is only an artifact.
            test.testLogging.exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
            // The tests start the real app: keep its crash reports, usage stats and flag checks off tunedplayer.com
            // (AppContainer.SERVER_URL_PROPERTY). Port 9 on the loopback refuses at once.
            test.systemProperty("tuned.serverUrl", "http://127.0.0.1:9")
            // Screenshots (docs/decisions/screenshots.md): `./gradlew :app:testGithubDebugUnitTest -Pscreenshots` draws every
            // screen with sample data into build/outputs/roborazzi, and runs nothing else. Ordinary runs compile them (so a
            // broken one fails CI) but skip them, since drawing takes longer than the other tests.
            if (project.hasProperty("screenshots")) {
                test.filter.includeTestsMatching("com.tunedplayer.app.screenshots.*")
                test.systemProperty("roborazzi.test.record", "true")
                test.systemProperty("roborazzi.record.filePathStrategy", "relativePathFromRoborazziContextOutputDirectory")
                // Each test class draws on its own; four at a time on CI's four cores.
                test.maxParallelForks = Runtime.getRuntime().availableProcessors().coerceIn(1, 4)
            } else {
                test.exclude("com/tunedplayer/app/screenshots/**")
            }
        }
    }
}

/**
 * Bundles the installed version's release notes into `assets/whats_new.json` at build time from the repo's single
 * source of truth (`devices/site/posts/whats-new/tuned-<version>.md`, Melvin, 2026-12-03). All flavours (`github`,
 * `play`, `amazon`) get the same offline-first asset, with GitHub mentions filtered out so store builds stay store-safe.
 * An unreleased dev version without a post emits an empty list cleanly.
 */
abstract class GenerateWhatsNewTask : org.gradle.api.DefaultTask() {
    @get:org.gradle.api.tasks.Input
    abstract val versionName: org.gradle.api.provider.Property<String>

    @get:org.gradle.api.tasks.InputDirectory
    @get:org.gradle.api.tasks.PathSensitive(org.gradle.api.tasks.PathSensitivity.RELATIVE)
    @get:org.gradle.api.tasks.Optional
    abstract val postsDir: org.gradle.api.file.DirectoryProperty

    @get:org.gradle.api.tasks.OutputDirectory
    abstract val outputDir: org.gradle.api.file.DirectoryProperty

    @org.gradle.api.tasks.TaskAction
    fun generate() {
        val version = versionName.get().trim()
        val post =
            postsDir.orNull
                ?.asFile
                ?.resolve("tuned-${version.replace('.', '-')}.md")
                ?.takeIf { it.isFile }
        val raw = post?.readText(Charsets.UTF_8).orEmpty()
        val normalized = raw.replace("\r\n", "\n")
        val date =
            Regex("""(?m)^date:\s*(\d{4}-\d{2}-\d{2})\s*$""")
                .find(normalized)
                ?.groupValues
                ?.get(1)
                .orEmpty()
        val body = normalized.replaceFirst(Regex("""^---\n[\s\S]*?\n---\n?"""), "")
        val heading = Regex("""^##\s+(.+?)\s*$""")
        val bullet = Regex("""^\s*[*-]\s+(.+)$""")
        val inlineCode = Regex("""`([^`]+)`""")
        val inlineLink = Regex("""\[([^\]]+)\]\([^)\s]+\)""")
        val inlineBold = Regex("""\*\*([^*]+)\*\*""")
        val inlineItalic = Regex("""(^|[^*\w])\*([^*\s][^*]*)\*""")
        val github = Regex("""\bgithub\b""", RegexOption.IGNORE_CASE)
        val order = mapOf("new" to 0, "improved" to 1, "fixed" to 2)
        var current: String? = null
        val changes = mutableListOf<Pair<String, String>>()
        for (line in body.lineSequence()) {
            val h = heading.find(line)
            if (h != null) {
                current =
                    when (h.groupValues[1].trim().lowercase()) {
                        "new" -> "new"
                        "improved", "changed", "faster" -> "improved"
                        "fixed" -> "fixed"
                        else -> null
                    }
                continue
            }
            val kind = current ?: continue
            val item = bullet.find(line)?.groupValues?.get(1) ?: continue
            val text =
                item
                    .replace(inlineCode, "$1")
                    .replace(inlineLink, "$1")
                    .replace(inlineBold, "$1")
                    .replace(inlineItalic, "$1$2")
                    .trim()
            if (text.isNotEmpty() && !github.containsMatchIn(text)) {
                changes += kind to text
            }
        }
        val sorted = changes.distinct().sortedBy { order[it.first] ?: Int.MAX_VALUE }
        val esc: (String) -> String = { s ->
            buildString(s.length) {
                for (ch in s) {
                    when (ch) {
                        '"' -> append("\\\"")
                        '\\' -> append("\\\\")
                        '\n' -> append("\\n")
                        '\r' -> append("\\r")
                        '\t' -> append("\\t")
                        else -> append(ch)
                    }
                }
            }
        }
        val entries = sorted.joinToString(",") { (k, t) -> """{"kind":"${esc(k)}","text":"${esc(t)}"}""" }
        val dateField = if (date.isNotEmpty()) ""","date":"${esc(date)}"""" else ""
        val out = outputDir.get().asFile
        out.mkdirs()
        out.resolve("whats_new.json").writeText("""{"version":"${esc(version)}"$dateField,"changes":[$entries]}""", Charsets.UTF_8)
    }
}

val whatsNewVersionName = System.getenv("VERSION_NAME") ?: "0.1.0"
val whatsNewPostsDir = rootProject.layout.projectDirectory.dir("devices/site/posts/whats-new")
androidComponents.onVariants { variant ->
    val taskName = "generate${variant.name.replaceFirstChar { it.uppercaseChar() }}WhatsNew"
    val task =
        tasks.register<GenerateWhatsNewTask>(taskName) {
            versionName.set(whatsNewVersionName)
            if (whatsNewPostsDir.asFile.isDirectory) postsDir.set(whatsNewPostsDir)
        }
    variant.sources.assets?.addGeneratedSourceDirectory(task, GenerateWhatsNewTask::outputDir)
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        optIn.addAll("androidx.media3.common.util.UnstableApi", "androidx.compose.material3.ExperimentalMaterial3Api")
    }
}

// The baseline profile (docs/decisions/speed.md) is generated on an emulator by .github/workflows/baseline-profile.yml
// and committed under src/main/generated/, so release builds of both stores compile the first minute's code at install. It
// is recorded on the github build, whose code is the same as play's apart from the updater and billing. Normal
// builds only read it; they never start an emulator.
baselineProfile {
    automaticGenerationDuringBuild = false
    saveInSrc = true
    mergeIntoMain = true
    // Puts the startup code together at the front of the dex file too, so less of it is read from storage.
    dexLayoutOptimization = true
    // Only the github build is driven on the emulator; mergeIntoMain gives the play build the same profile.
    variants {
        create("github") { from(project(":baselineprofile")) }
    }
}

dependencies {
    implementation(project(":core"))
    implementation(project(":data"))

    // Media3's FFmpeg decoder for Dolby and DTS sound, which Google doesn't publish: CI builds it from the matching
    // androidx/media tag (.github/actions/ffmpeg-decoder). Media3 finds it by name, so a build without it (a local
    // one) still builds and plays as before, just without those decoders.
    val ffmpeg = file("libs/media3-decoder-ffmpeg.aar")
    if (ffmpeg.exists()) {
        implementation(files(ffmpeg))
        implementation(libs.androidx.media3.decoder)
    }

    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.okhttp)
    implementation(libs.zxing.core)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons)
    implementation(libs.androidx.compose.ui.tooling.preview)
    debugImplementation(libs.androidx.compose.ui.tooling)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.core.splashscreen)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.process)
    implementation(libs.androidx.navigation.compose)

    // Room itself is in :data, which generates the database code; the screens use its paging sources and DAOs.
    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    implementation(libs.androidx.room.paging)
    implementation(libs.androidx.paging.compose)

    implementation(libs.androidx.work.runtime)
    implementation(libs.androidx.tvprovider)
    implementation(libs.androidx.datastore.preferences)

    implementation(libs.androidx.media3.exoplayer)
    implementation(libs.androidx.media3.exoplayer.hls)
    implementation(libs.androidx.media3.datasource.okhttp)
    implementation(libs.androidx.media3.ui)
    implementation(libs.androidx.media3.session)
    implementation(libs.androidx.glance.appwidget)
    implementation(libs.androidx.glance.material3) // the widgets in the app's own colours
    implementation(libs.androidx.media3.cast)

    implementation(libs.coil.compose)
    implementation(libs.coil.network.okhttp)
    implementation(libs.coil.gif)
    implementation(libs.androidx.palette)
    implementation(libs.androidx.profileinstaller)
    implementation(libs.play.app.update)
    // Premium is sold through Play Billing in the store build only (docs/decisions/premium.md).
    "playImplementation"(libs.play.billing)
    // Play's update library pulls in an old Fragment; 1.3+ is needed for the activity result API it uses.
    implementation(libs.androidx.fragment)

    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.junit)
    testImplementation(kotlin("test-junit"))
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.androidx.work.testing)
    // Screenshots on the JVM (docs/decisions/screenshots.md); test-only, so nothing of it reaches an APK.
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.coil.test)
    // Screen-reader semantics are checked on Robolectric (docs/decisions/accessibility.md); the manifest gives the test an activity.
    testImplementation(libs.androidx.compose.ui.test.junit4)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
