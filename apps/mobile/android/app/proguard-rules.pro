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

# Kotlin Metadata & Reflection (required by Expo Modules RecordTypeConverter in R8 release builds)
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations,AnnotationDefault
-keep class kotlin.Metadata { *; }
-keep class kotlin.reflect.** { *; }

# Expo Modules Kotlin Records & TypeConverters (prevents RecordCastException / NPE on LocationOptions, etc.)
-keep class expo.modules.kotlin.records.** { *; }
-keep class expo.modules.kotlin.types.** { *; }
-keep class expo.modules.kotlin.allocators.** { *; }
-keep class * implements expo.modules.kotlin.records.Record { *; }
-keepclassmembers class * implements expo.modules.kotlin.records.Record {
    <fields>;
    <methods>;
}

# Expo Location, TaskManager & Headless AppLoader (prevents R8 stripping RNHeadlessAppLoader)
-keep class expo.modules.location.** { *; }
-keep class expo.modules.taskManager.** { *; }
-keep class expo.modules.taskmanager.** { *; }
-keep class expo.modules.interfaces.taskManager.** { *; }
-keep class org.unimodules.interfaces.taskManager.** { *; }
-keep class expo.modules.apploader.** { *; }
-keep class expo.modules.adapters.react.apploader.** { *; }
-keep class * implements expo.modules.apploader.HeadlessAppLoader { *; }
-keep class com.guardiannet.app.sos.** { *; }
-keep class com.guardiannet.app.widgets.** { *; }
