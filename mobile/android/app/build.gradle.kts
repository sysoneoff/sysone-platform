plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "top.sysone.store"
    compileSdk = 35
    defaultConfig { applicationId = "top.sysone.store"; minSdk = 28; targetSdk = 35; versionCode = 1; versionName = "0.1.0" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    buildTypes { release { isMinifyEnabled = false } }
}
