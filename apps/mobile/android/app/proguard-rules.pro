# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Hermes Engine
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }

# React Native WebView (Leaflet Map support)
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-dontwarn com.reactnativecommunity.webview.**
-keep class com.reactnativecommunity.webview.** { *; }

# React Native SVG
-keep class com.horcrux.svg.** { *; }

# React Native AsyncStorage
-keep class com.reactnativecommunity.asyncstorage.** { *; }

# Google Play Services & Firebase
-keepattributes *Annotation*
-dontwarn com.google.android.gms.**
-dontwarn com.google.firebase.**
-keep class com.google.android.gms.** { *; }

# OkHttp3 / Networking
-dontwarn okhttp3.**
-dontwarn okio.**
-keepnames class okhttp3.internal.publicsuffix.PublicSuffixDatabase

# Expo Location & TaskManager (reflective TaskConsumer instantiation)
-keep class expo.modules.location.** { *; }
-keep class expo.modules.taskManager.** { *; }
-keep class expo.modules.taskmanager.** { *; }
-keep class expo.modules.interfaces.taskManager.** { *; }
-keep class org.unimodules.interfaces.taskManager.** { *; }
-keep class com.guardiannet.app.blocker.** { *; }
-keep class com.guardiannet.app.sos.** { *; }
-keep class com.guardiannet.app.widgets.** { *; }
