# The Upper Room DFW release keep rules

# Moshi uses reflection (KotlinJsonAdapterFactory), so keep every data model and its members.
-keep class com.upperroomdfw.app.data.** { *; }
-keepclassmembers class com.upperroomdfw.app.data.** { *; }
-keep class com.squareup.moshi.** { *; }
-keep interface com.squareup.moshi.** { *; }
-keepclasseswithmembers class * {
    @com.squareup.moshi.* <methods>;
}
-keep @com.squareup.moshi.JsonQualifier interface *
-keepclassmembers @com.squareup.moshi.JsonClass class * extends java.lang.Enum {
    <fields>;
}
-keepnames @com.squareup.moshi.JsonClass class *
-dontwarn com.squareup.moshi.**
-keep class kotlin.reflect.** { *; }
-keep class kotlin.Metadata { *; }
-keepattributes Signature, InnerClasses, EnclosingMethod, RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations, AnnotationDefault, *Annotation*

# Retrofit / OkHttp
-keepattributes Exceptions
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class retrofit2.Response
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation
-if interface * { @retrofit2.http.* <methods>; }
-keep,allowobfuscation interface <1>
-keepclasseswithmembers class * {
    @retrofit2.http.* <methods>;
}
-dontwarn retrofit2.**
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.codehaus.mojo.animal_sniffer.*

# Kotlin coroutines
-dontwarn kotlinx.coroutines.**

# Keep the generated BuildConfig (API_BASE_URL is read at runtime)
-keep class com.upperroomdfw.app.BuildConfig { *; }
