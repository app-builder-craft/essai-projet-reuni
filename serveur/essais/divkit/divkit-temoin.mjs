const surface = 'reservation'
const taille = { type: 'wrap_content' }
const texte = (text, autre) => ({ type: 'text', text, font_size: '@{atelierCorps}', text_color: '@{atelierEncre}',
  height: taille, ...autre })
const champ = (nom, titre, autre) => ({ type: 'input', text_variable: nom, hint_text: titre,
  keyboard_type: 'number', max_length: 24, font_size: '@{atelierCorps}', text_color: '@{atelierEncre}',
  height: taille, accessibility: { description: titre, type: 'edit_text' }, ...autre })
export const masque = { type: 'fixed_length', pattern: '999 999 9999',
  pattern_elements: [{ key: '9', regex: '[0-9]' }], raw_text_variable: 'creneau' }

export function temoin(besoin) {
  const controles = {
    'masque-de-saisie': [champ('numero', 'Numéro du créneau', { mask: masque })],
    'montrer-cacher': [
      champ('creneau', 'Numéro du créneau'),
      champ('precision', 'Précision', { visibility: "@{creneau == '1' ? 'visible' : 'gone'}" }),
    ],
    'calculer-comparer': [
      champ('creneau', 'Numéro du créneau'), champ('precision', 'Quantité'),
      texte('@{toString((toInteger(creneau) !: 0) + (toInteger(precision) !: 0))}'),
    ],
  }
  return {
    log_id: surface,
    states: [{ state_id: 0, div: {
      type: 'container', orientation: 'vertical', paddings: { left: 16, right: 16, top: 8 },
      items: [
        texte('Réservation DivKit', { font_size: '@{atelierTitre}' }),
        texte('@{etat}', { accessibility: { description: 'État de la réservation' } }),
        ...controles[besoin],
        texte('@{creneauErreur}', { text_color: '@{atelierErreur}' }),
        texte('Réserver', {
          id: 'envoyer', accessibility: { type: 'button', description: 'Réserver' },
          actions: [{ log_id: 'envoyer', typed: { type: 'custom' },
            payload: { name: 'reserver', context: { creneau: '@{creneau}' } } }],
        }),
      ],
    } }],
    variables: ['creneau', 'etat', ...(besoin === 'masque-de-saisie' ? ['numero'] : ['precision'])]
      .map(name => ({ type: 'string', name, value: '' })),
  }
}
