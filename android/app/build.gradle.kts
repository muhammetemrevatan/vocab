import com.android.ide.common.vectordrawable.Svg2Vector

plugins {
    id("com.android.application") version "8.9.2"
    id("org.jetbrains.kotlin.android") version "2.1.20"
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20"
}

android {
    namespace = "com.muhammetemrevatan.vocab"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.muhammetemrevatan.vocab"
        minSdk = 26
        targetSdk = 35
        versionCode = 13
        versionName = "0.4.8"
    }
    // Compress native libraries so all ABIs fit the signed updater's 64 MiB limit.
    packaging { jniLibs { useLegacyPackaging = true } }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildTypes {
        debug { applicationIdSuffix = ".debug" }
    }
}

// Convert the web artwork at build time so both clients share one source.
abstract class WebAvatars : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val artwork: DirectoryProperty
    @get:OutputDirectory abstract val outputDir: DirectoryProperty

    @TaskAction fun generate() {
        val dir = outputDir.dir("drawable").get().asFile
        dir.mkdirs()
        artwork.asFileTree.matching { include("*.svg") }.forEach { svg ->
            val xml = dir.resolve("avatar_${svg.nameWithoutExtension}.xml")
            val error = xml.outputStream().use { Svg2Vector.parseSvgToXml(svg.toPath(), it) }
            check(error.isNullOrBlank() && xml.length() > 0) { "Invalid avatar ${svg.name}: $error" }
        }
    }
}

val avatarResources = tasks.register<WebAvatars>("webAvatars") {
    artwork.set(rootProject.layout.projectDirectory.dir("../web/public/avatars"))
    outputDir.set(layout.buildDirectory.dir("generated/webAvatars"))
}
androidComponents.onVariants { variant ->
    variant.sources.res?.addGeneratedSourceDirectory(avatarResources, WebAvatars::outputDir)
}

// Unit tests run the same model with the host's native runtime.
configurations.matching { it.name.endsWith("UnitTestRuntimeClasspath") }.configureEach {
    exclude(group = "com.microsoft.onnxruntime", module = "onnxruntime-android")
}

dependencies {
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.22.0")
    testImplementation("com.microsoft.onnxruntime:onnxruntime:1.22.0")
    implementation(platform("androidx.compose:compose-bom:2025.04.01"))
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
