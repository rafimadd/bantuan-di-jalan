plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.bantuandijalan.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.bantuandijalan.app"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"

    }

    buildFeatures { buildConfig = true }

    // Folder web/ (di luar folder android) ikut masuk ke APK sebagai assets
    sourceSets { getByName("main") { assets.srcDirs("../../web") } }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")                          // WebViewAssetLoader: sajikan web app dari dalam APK
    implementation("com.google.android.gms:play-services-nearby:19.3.0")   // Bluetooth/WiFi dekat (mode tanpa internet)
}
