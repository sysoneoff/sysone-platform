plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "top.sysone.store"
    compileSdk = 35
    defaultConfig { applicationId = "top.sysone.store"; minSdk = 28; targetSdk = 35; versionCode = 5; versionName = "0.4.1" }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    buildTypes { release { isMinifyEnabled = false } }
}
