package atelier.mobile.essai

import atelier.mobile.moteur.Service
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import io.ktor.util.AttributeKey
import java.io.File
import java.io.IOException
import kotlinx.coroutines.delay
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

sealed interface ReponseFactice {
    data class Refus(
        val message: String,
        val champs: Map<String, String> = emptyMap(),
        val statut: Int = 422,
        val motif: String? = null
    ) : ReponseFactice {
        init {
            require(statut in 400..499)
        }
    }
    data object DroitManquant : ReponseFactice
    data object Coupure : ReponseFactice
    data object SessionFermee : ReponseFactice
    class Http internal constructor(val statut: Int, val media: String?, val corps: ByteArray) :
        ReponseFactice
}

data class Appel(
    val operation: String,
    val chemin: String,
    val parametres: Map<String, List<String>>,
    val corps: String?
)

class ServiceFactice : AutoCloseable {
    private data class Attente(val reponse: ReponseFactice, val millisecondes: Long)

    private val journalJvm = System.getProperty("atelier.journaux")?.let {
        File.createTempFile("transport-", ".tsv", File(it))
    }
    private val verrou = Any()
    private val reponses = mutableMapOf<String, ArrayDeque<Attente>>()
    private val parDefaut = mutableMapOf<String, Attente>()
    private val journal = mutableListOf<Appel>()
    private val imprevus = mutableListOf<Appel>()
    val appels: List<Appel> get() = synchronized(verrou) { journal.toList() }

    private val moteur = MockEngine { requete ->
        val appel = Appel(
            requete.attributes[AttributeKey<String>("atelier.operation")],
            requete.url.encodedPath,
            requete.url.parameters.entries().associate { it.key to it.value },
            (requete.body as? OutgoingContent.ByteArrayContent)?.bytes()?.decodeToString()
        )
        val attente = synchronized(verrou) {
            journal += appel
            (reponses[appel.operation]?.removeFirstOrNull() ?: parDefaut[appel.operation])
                .also { if (it == null) imprevus += appel }
        }
        val resultat = attente?.reponse
        val http = when (resultat) {
            is ReponseFactice.Http -> resultat

            is ReponseFactice.Refus -> refus(resultat)

            ReponseFactice.DroitManquant -> refus(
                ReponseFactice.Refus("Droit manquant", statut = 403)
            )

            ReponseFactice.SessionFermee -> refus(
                ReponseFactice.Refus("Session fermée", statut = 401)
            )

            ReponseFactice.Coupure, null -> null
        }
        synchronized(verrou) {
            journalJvm?.appendText("${appel.operation}\tvu\n")
        }
        delay(attente?.millisecondes ?: 0)
        if (http == null) throw IOException("Transport factice interrompu")
        val reponse = respond(
            http.corps,
            HttpStatusCode.fromValue(http.statut),
            http.media?.let { headersOf(HttpHeaders.ContentType, it) } ?: headersOf()
        )
        synchronized(verrou) {
            val issue = if (http.statut in 200..299) "accepté" else "refusé"
            journalJvm?.appendText("${appel.operation}\t$issue\n")
        }
        reponse
    }

    val service = Service.raccorder(moteur, emptyMap(), null)

    suspend fun relireSession() = service.reprendreSession()

    internal fun repondre(operation: String, reponse: ReponseFactice, attendre: Long) {
        synchronized(verrou) {
            reponses.getOrPut(operation, ::ArrayDeque).addLast(Attente(reponse, attendre))
        }
    }

    /** Réutilise les réponses configurées dans ce bloc après épuisement de la file. */
    fun parDefaut(configurer: ServiceFactice.() -> Unit) {
        synchronized(verrou) {
            val avant = reponses.mapValues { it.value.size }
            configurer()
            for ((operation, file) in reponses) {
                if (file.size > (avant[operation] ?: 0)) {
                    parDefaut[operation] = file.removeLast()
                }
            }
        }
    }

    override fun close() {
        moteur.close()
        synchronized(verrou) {
            check(imprevus.isEmpty()) { "Appels sans réponse programmée : $imprevus" }
        }
    }
}

private fun refus(reponse: ReponseFactice.Refus): ReponseFactice.Http {
    val json = buildJsonObject {
        reponse.motif?.let { put("type", it) }
        put("detail", reponse.message)
        putJsonObject("errors") {
            reponse.champs.forEach { (champ, texte) -> put(champ, texte) }
        }
    }
    return ReponseFactice.Http(
        reponse.statut,
        "application/problem+json",
        json.toString().encodeToByteArray()
    )
}
