// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import {
  detectAutofillFields,
  detectLoginFirstStepFields,
  fillDetectedLogin,
} from './detect'

beforeAll(() => {
  Element.prototype.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      width: 120,
      height: 24,
      top: 0,
      left: 0,
      right: 120,
      bottom: 24,
      toJSON: () => ({}),
    }) as DOMRect
})

function mount(html: string): Document {
  document.head.innerHTML = ''
  document.body.innerHTML = html
  return document
}

describe('première étape de connexion (A09)', () => {
  it('accepte autocomplete username seul, comme le hint fort Android', () => {
    const document = mount(`
      <h1>Connexion</h1>
      <form action="/login/step-1" method="post">
        <label for="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autocomplete="username" />
        <button>Suivant</button>
      </form>`)
    const fields = detectLoginFirstStepFields(document)
    expect(fields?.firstStep).toBe(true)
    expect(fields?.username?.id).toBe('email')
    expect(fields?.password).toBeNull()
    expect(detectAutofillFields(document)?.kind).toBe('login')
    expect(detectAutofillFields(document)?.anchor).toBe(fields?.username)
  })

  it('accepte plusieurs indices concordants sans autocomplete', () => {
    const document = mount(`
      <h1>Connexion — étape 1 de 2</h1>
      <form action="/login/etape-1" method="post">
        <label for="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" />
        <button>Continuer</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)?.username?.id).toBe('email')
  })

  it('remplissage de l’identifiant seul, sans aucun champ de mot de passe', () => {
    const document = mount(`
      <h1>Connexion</h1>
      <form>
        <label for="u">Identifiant</label>
        <input id="u" name="username" autocomplete="username" />
        <button>Suivant</button>
      </form>`)
    const fields = detectLoginFirstStepFields(document)!
    const filled = fillDetectedLogin(fields, {
      username: 'ada@example.com',
      password: 'ne-jamais-ecrire-ici',
    })
    expect(filled).toBe(1)
    expect((document.getElementById('u') as HTMLInputElement).value).toBe(
      'ada@example.com',
    )
    expect(document.body.innerHTML).not.toContain('ne-jamais-ecrire-ici')
  })

  it('ne propose rien pour un champ e-mail de newsletter', () => {
    const document = mount(`
      <h1>Nos nouveautés</h1>
      <form action="/newsletter" method="post">
        <label for="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autocomplete="email" />
        <button>S’abonner</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
    expect(detectAutofillFields(document)).toBeNull()
  })

  it('ne propose rien pour un formulaire de commentaire', () => {
    const document = mount(`
      <h1>Laisser un commentaire</h1>
      <form>
        <label for="n">Nom</label><input id="n" name="nom" type="text" />
        <label for="e">E-mail</label>
        <input id="e" name="email" type="email" autocomplete="email" />
        <button>Publier</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
  })

  it('ne propose rien pour une réinitialisation de mot de passe', () => {
    const document = mount(`
      <h1>Mot de passe oublié</h1>
      <p>Entrez l’adresse e-mail associée à votre compte.</p>
      <form action="/password/reset" method="post">
        <label for="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autocomplete="email" />
        <button>Envoyer le lien</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
    expect(detectAutofillFields(document)).toBeNull()
  })

  it('ne propose rien pour une recherche', () => {
    const document = mount(`
      <h1>Rechercher un utilisateur</h1>
      <form role="search" action="/search">
        <input name="q" type="text" placeholder="Recherche" />
        <button>Rechercher</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
  })

  it('refuse une réinitialisation même avec autocomplete=username', () => {
    const document = mount(`
      <h1>Mot de passe oublié</h1>
      <p>Entrez l’adresse e-mail associée à votre compte.</p>
      <form action="/password/reset" method="post">
        <label for="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autocomplete="username" />
        <button>Envoyer le lien</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
    expect(detectAutofillFields(document)).toBeNull()
  })

  it('refuse une recherche même avec autocomplete=username', () => {
    const document = mount(`
      <h1>Rechercher un utilisateur</h1>
      <form role="search" action="/search">
        <input name="q" type="text" placeholder="Nom d'utilisateur ou e-mail" autocomplete="username" />
        <button>Rechercher</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
    expect(detectAutofillFields(document)).toBeNull()
  })

  it('refuse une commande invitée (e-mail + Continuer générique, sans autocomplete)', () => {
    const document = mount(`
      <h1>Paiement</h1>
      <p>Commande en invité : indiquez votre adresse e-mail pour continuer.</p>
      <form action="/checkout/invite" method="post">
        <label for="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" />
        <button>Continuer</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
    expect(detectAutofillFields(document)).toBeNull()
  })

  it('un bouton Continuer générique seul ne suffit pas sans autocomplete', () => {
    const document = mount(`
      <h1>Bienvenue</h1>
      <form action="/invitation" method="post">
        <label for="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" />
        <button>Continuer</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
  })

  it('laisse la seconde étape à la détection de connexion complète', () => {
    const document = mount(`
      <form>
        <input name="username" autocomplete="username" />
        <input name="password" type="password" autocomplete="current-password" />
        <button>Se connecter</button>
      </form>`)
    expect(detectLoginFirstStepFields(document)).toBeNull()
    const detected = detectAutofillFields(document)
    expect(detected?.kind).toBe('login')
    if (detected?.kind === 'login') {
      expect(detected.login.password).not.toBeNull()
      expect(detected.login.firstStep).toBeUndefined()
    }
  })
})
