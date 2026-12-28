package com.upperroomdfw.app.data

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import com.upperroomdfw.app.BuildConfig
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import retrofit2.http.*
import java.util.concurrent.TimeUnit

interface UpperRoomApi {
    @GET("api/churches")
    suspend fun getChurches(
        @Query("q") q: String? = null,
        @Query("area") area: String? = null,
        @Query("category") category: String? = null,
        @Query("denomination") denomination: String? = null,
        @Query("limit") limit: Int = 60
    ): ChurchesResponse

    @GET("api/events")
    suspend fun getEvents(@Header("Authorization") auth: String? = null): EventsResponse

    @POST("api/events/{id}/rsvp")
    suspend fun toggleRsvp(@Path("id") id: Int, @Header("Authorization") auth: String): EventRsvpResponse

    @GET("api/prayers")
    suspend fun getPrayers(): PrayersResponse

    @POST("api/prayers")
    suspend fun createPrayer(
        @Body body: CreatePrayerBody,
        @Header("Authorization") auth: String? = null
    ): PrayerResponse

    @POST("api/prayers/{id}/pray")
    suspend fun prayFor(@Path("id") id: Int): PrayerResponse

    @GET("api/resources")
    suspend fun getResources(): ResourcesResponse

    @POST("api/auth/login")
    suspend fun login(@Body body: AuthRequest): AuthResponse

    @GET("api/favorites")
    suspend fun getFavorites(@Header("Authorization") auth: String): FavoritesResponse

    @POST("api/favorites/{id}")
    suspend fun addFavorite(@Path("id") id: Int, @Header("Authorization") auth: String): Map<String, Any>

    @DELETE("api/favorites/{id}")
    suspend fun removeFavorite(@Path("id") id: Int, @Header("Authorization") auth: String): Map<String, Any>

    @GET("api/visits")
    suspend fun getVisits(@Header("Authorization") auth: String): VisitsResponse

    @POST("api/visits")
    suspend fun createVisit(@Body body: CreateVisitBody, @Header("Authorization") auth: String): Map<String, Any>

    @POST("api/voice/command")
    suspend fun voiceCommand(
        @Body body: VoiceRequest,
        @Header("Authorization") auth: String? = null
    ): VoiceResponse
}

object ApiClient {
    fun normalizeBaseUrl(url: String): String =
        if (url.endsWith("/")) url else "$url/"

    private val moshi = Moshi.Builder()
        .add(KotlinJsonAdapterFactory())
        .build()

    private val client = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    val api: UpperRoomApi by lazy {
        Retrofit.Builder()
            .baseUrl(normalizeBaseUrl(BuildConfig.API_BASE_URL))
            .client(client)
            .addConverterFactory(MoshiConverterFactory.create(moshi))
            .build()
            .create(UpperRoomApi::class.java)
    }
}
