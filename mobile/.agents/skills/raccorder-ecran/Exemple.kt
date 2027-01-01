package atelier.exemple

import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import atelier.mobile.moteur.ResultatAppel
import atelier.mobile.moteur.SessionActive
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

// À l'écran, créer la saisie avec rememberTextFieldState et passer Exemple::chercher.
@Composable
fun ChampRecherche(
    saisie: TextFieldState,
    libelle: String,
    modifier: Modifier = Modifier,
    chercher: (String) -> Unit
) {
    OutlinedTextField(
        state = saisie,
        modifier = modifier,
        label = { Text(libelle) },
        lineLimits = TextFieldLineLimits.SingleLine,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        onKeyboardAction = { chercher(saisie.text.toString()) }
    )
}

data class Ligne(val id: String, val libelle: String)

data class Page(val lignes: List<Ligne>, val suivante: Int?)

data class Lecture(
    val lignes: List<Ligne> = emptyList(),
    val suivante: Int? = null,
    val attente: Boolean = false,
    val lue: Boolean = false,
    val echec: ResultatAppel<Nothing, *>? = null
)

sealed interface Ecriture {
    data object Repos : Ecriture
    data object EnCours : Ecriture
    data object Incertaine : Ecriture
    data class Confirmee(val relecture: ResultatAppel<Ligne, *>) : Ecriture
    data class Refusee(val resultat: ResultatAppel<Nothing, *>) : Ecriture
}

data class Etat(
    val sessionOuverte: Boolean,
    val requete: String,
    val lecture: Lecture = Lecture(),
    val ecriture: Ecriture = Ecriture.Repos
)

// Ce ViewModel appartient à la destination protégée. Les fonctions d'appel
// viennent du Service et renvoient ses résultats, sans lever sur un refus.
class Exemple(
    private val reprise: SavedStateHandle,
    private val session: StateFlow<SessionActive<*, *>?>,
    private val lirePage: suspend (String, Int) -> ResultatAppel<Page, *>,
    private val envoyer: suspend (String) -> ResultatAppel<Ligne, *>,
    private val relireFiche: suspend (String) -> ResultatAppel<Ligne, *>,
    private val peutEcrire: () -> Boolean
) : ViewModel() {
    private var lecture: Job? = null
    private var ecriture: Job? = null
    private var sessionCourante = session.value
    private val vue = MutableStateFlow(etatInitial())
    val etat = vue.asStateFlow()

    init {
        viewModelScope.launch {
            session.collect { nouvelle ->
                if (nouvelle !== sessionCourante) {
                    lecture?.cancel()
                    ecriture?.cancel()
                    if (nouvelle == null) reprise.remove<String>("requete")
                    sessionCourante = nouvelle
                    vue.value = etatInitial()
                    if (nouvelle != null) chercher(vue.value.requete)
                }
            }
        }
        if (sessionCourante != null) chercher(vue.value.requete)
    }

    private fun etatInitial() = Etat(
        sessionCourante != null,
        if (sessionCourante == null) "" else reprise["requete"] ?: "",
        ecriture = if (aVerifier()) Ecriture.Incertaine else Ecriture.Repos
    )

    // La requête est une saisie non sensible dans cet exemple.
    fun chercher(requete: String) {
        if (!sessionValide()) return
        reprise["requete"] = requete
        vue.update { it.copy(requete = requete, lecture = Lecture()) }
        lire(1)
    }

    fun pageSuivante() {
        val page = vue.value.lecture
        if (sessionValide() && !page.attente) page.suivante?.let(::lire)
    }

    private fun lire(page: Int) {
        lecture?.cancel()
        val requete = vue.value.requete
        val sessionAuDepart = sessionCourante
        vue.update { it.copy(lecture = it.lecture.copy(attente = true, echec = null)) }
        lecture = viewModelScope.launch {
            val retour = lirePage(requete, page)
            ensureActive()
            if (session.value !== sessionAuDepart) return@launch
            when (retour) {
                is ResultatAppel.Succes -> vue.update {
                    val lignes = it.lecture.lignes + retour.valeur.lignes
                    it.copy(
                        lecture = Lecture(
                            lignes.distinctBy(Ligne::id),
                            retour.valeur.suivante,
                            lue = true
                        )
                    )
                }

                ResultatAppel.SessionFermee -> fermerVue()

                else -> vue.update {
                    it.copy(lecture = it.lecture.copy(attente = false, echec = retour.sansSucces()))
                }
            }
        }
    }

    fun enregistrer(saisie: String) {
        if (!sessionValide() || !peutEcrire() || aVerifier() ||
            vue.value.ecriture == Ecriture.EnCours
        ) {
            return
        }
        val sessionAuDepart = sessionCourante
        reprise["aVerifier"] = true
        vue.update { it.copy(ecriture = Ecriture.EnCours) }
        ecriture = viewModelScope.launch {
            val retour = envoyer(saisie)
            ensureActive()
            if (session.value !== sessionAuDepart) return@launch
            when (retour) {
                is ResultatAppel.Succes -> {
                    reprise["aVerifier"] = false
                    val relue = relireFiche(retour.valeur.id)
                    ensureActive()
                    if (session.value !== sessionAuDepart) return@launch
                    if (relue == ResultatAppel.SessionFermee) {
                        fermerVue()
                    } else {
                        vue.update { it.copy(ecriture = Ecriture.Confirmee(relue)) }
                    }
                }

                ResultatAppel.Injoignable, is ResultatAppel.HorsContrat ->
                    vue.update { it.copy(ecriture = Ecriture.Incertaine) }

                ResultatAppel.SessionFermee -> fermerVue()

                else -> {
                    reprise["aVerifier"] = false
                    vue.update { it.copy(ecriture = Ecriture.Refusee(retour.sansSucces())) }
                }
            }
        }
    }

    // À appeler après une vérification concluante de l'effet par l'application.
    fun effetVerifie() {
        if (sessionValide() && vue.value.ecriture == Ecriture.Incertaine) {
            reprise["aVerifier"] = false
            vue.update { it.copy(ecriture = Ecriture.Repos) }
        }
    }

    private fun aVerifier() = reprise.get<Boolean>("aVerifier") == true

    private fun sessionValide() = vue.value.sessionOuverte && sessionCourante === session.value

    private fun fermerVue() {
        lecture?.cancel()
        ecriture?.cancel()
        reprise.remove<String>("requete")
        vue.value = Etat(sessionOuverte = false, requete = "")
    }
}

private fun ResultatAppel<*, *>.sansSucces(): ResultatAppel<Nothing, *> = when (this) {
    is ResultatAppel.Refus -> this
    ResultatAppel.DroitManquant -> ResultatAppel.DroitManquant
    ResultatAppel.SessionFermee -> ResultatAppel.SessionFermee
    ResultatAppel.RequeteInvalide -> ResultatAppel.RequeteInvalide
    ResultatAppel.Injoignable -> ResultatAppel.Injoignable
    is ResultatAppel.HorsContrat -> this
    is ResultatAppel.Succes -> error("Résultat d’échec attendu")
}
