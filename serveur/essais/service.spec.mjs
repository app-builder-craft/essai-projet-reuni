import './studio.spec.mjs'
import './attentes-instantane.mjs'
import { attendrePages } from './attentes-pages.mjs'
import { personnes } from './preuves.mjs'

attendrePages({
  agent: 'LuciolesAndroid', membre: 'nora', lecteur: 'nina', autre: 'sami', profilLecture: 'lecteur',
  motDePasse: personnes.nora.mot_de_passe, natif: ['/studio'],
  annonce: 'annonce', formulaire: 'reservation', etrangere: 'ardoise',
  nouveau: 'Bienvenue au studio', ancien: 'Ouverture à 9 h', variante: 'annonce-18', ancienneVariante: 'annonce-17',
  varianteAvecGeste: 'reservation-18',
  action: 'reserver', champ: 'creneau', valeur: 'nord-proche', autreValeur: 'sud-proche', confirmation: 'réservé par moi',
  membreDuMemeClient: 'noe',
  valeurInconnue: 'nord-inconnu', valeurCommencee: 'nord-passe',
  lectureSeule: 'Tu peux ouvrir Studio depuis le menu.', lecturePossible: '/studio',
  tables: ['reservations', 'traces'],
})
