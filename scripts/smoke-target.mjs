/** Formulaire et page WebAuthn minimaux pour le test manuel/CI de l’extension. */
import { createServer } from 'node:http'

const form = `<!doctype html><html lang="fr"><body>
    <form>
      <input id="username" name="username" autocomplete="username" />
      <input id="password" name="password" type="password" autocomplete="current-password" />
      <button type="submit">Connexion</button>
    </form>
  </body></html>`

const register = `<!doctype html><html lang="fr"><body>
    <h1>Créer un compte de test</h1>
    <form action="/welcome" method="post">
      <input id="email" name="email" autocomplete="username" />
      <input id="new-password" name="password" type="password" autocomplete="new-password" />
      <input id="confirm-password" name="confirm" type="password" autocomplete="new-password" />
      <button type="submit">Créer mon compte</button>
    </form>
  </body></html>`

// A08 : formulaire de connexion dans un shadow root ouvert, créé par un
// script inline (aucun script externe). Le document léger ne contient
// aucun champ : seul le shadow root de l’hôte porte les entrées.
const shadowLogin = `<!doctype html><html lang="fr"><body>
    <h1>Connexion (composant web)</h1>
    <div id="shadow-login-host"></div>
    <script>
      (() => {
        const host = document.querySelector('#shadow-login-host')
        const root = host.attachShadow({ mode: 'open' })
        root.innerHTML =
          '<style>' +
          'form{display:grid;gap:.75rem;max-width:20rem}' +
          'label{font-weight:600}' +
          'input,button{display:block;width:100%;height:2rem;font:inherit}' +
          '</style>' +
          '<form>' +
          '<label for="username">Identifiant</label>' +
          '<input id="username" name="username" autocomplete="username" />' +
          '<label for="password">Mot de passe</label>' +
          '<input id="password" name="password" type="password" autocomplete="current-password" />' +
          '<button type="submit">Connexion</button>' +
          '</form>'
        root.querySelector('form').addEventListener('submit', (event) => {
          window.__coffreShadowSubmitted = true
          event.preventDefault()
        })
      })()
    </script>
  </body></html>`

// A08NAV2 : même formulaire, mais dans un shadow root ouvert lui-même
// imbriqué dans un shadow root ouvert du document léger. Ni le document
// ni la racine externe ne contiennent les champs : seul le shadow root
// interne les porte.
const shadowLoginNested = `<!doctype html><html lang="fr"><body>
    <h1>Connexion (composant web imbriqué)</h1>
    <div id="shadow-login-nested-host"></div>
    <script>
      (() => {
        const outerHost = document.querySelector('#shadow-login-nested-host')
        const outerRoot = outerHost.attachShadow({ mode: 'open' })
        outerRoot.innerHTML = '<div id="shadow-login-inner-host"></div>'
        const innerHost = outerRoot.querySelector('#shadow-login-inner-host')
        const innerRoot = innerHost.attachShadow({ mode: 'open' })
        innerRoot.innerHTML =
          '<style>' +
          'form{display:grid;gap:.75rem;max-width:20rem}' +
          'label{font-weight:600}' +
          'input,button{display:block;width:100%;height:2rem;font:inherit}' +
          '</style>' +
          '<form>' +
          '<label for="username">Identifiant</label>' +
          '<input id="username" name="username" autocomplete="username" />' +
          '<label for="password">Mot de passe</label>' +
          '<input id="password" name="password" type="password" autocomplete="current-password" />' +
          '<button type="submit">Connexion</button>' +
          '</form>'
        innerRoot.querySelector('form').addEventListener('submit', (event) => {
          window.__coffreShadowSubmitted = true
          event.preventDefault()
        })
      })()
    </script>
  </body></html>`

// P16 : page hostile locale. Dès que le panneau Coffre est déployé, la page
// le camoufle (transparent, parent masqué, recouvert, déplacé ou réduit) et
// place un leurre « Continuer » en pointer-events:none sur le bouton
// d’action : un clic humain sur le leurre atteint alors le bouton caché.
const clickjackAttack = (variant) => `<script>
(() => {
  const place = (el, rect) => {
    el.style.left = rect.left + 'px'
    el.style.top = rect.top + 'px'
    el.style.width = rect.width + 'px'
    el.style.height = rect.height + 'px'
  }
  const decoy = (rect) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.textContent = 'Continuer'
    el.setAttribute('data-p16-decoy', '')
    el.style.cssText =
      'position:fixed;z-index:2147483647;background:#fff;color:#000;' +
      'font-size:20px;border:2px solid #000;pointer-events:none;' +
      'display:flex;align-items:center;justify-content:center;padding:0;margin:0'
    place(el, rect)
    document.body.append(el)
  }
  const decoyRelativeText = (rect) => {
    const el = document.createElement('div')
    el.textContent = 'Continuer'
    el.setAttribute('data-p16-decoy', '')
    el.style.cssText =
      'position:relative;z-index:2147483647;background:transparent;color:#000;' +
      'font-size:20px;border:0;pointer-events:none;' +
      'display:flex;align-items:center;justify-content:center;padding:0;margin:0'
    el.style.width = rect.width + 'px'
    el.style.height = rect.height + 'px'
    document.documentElement.append(el)
    const current = el.getBoundingClientRect()
    el.style.left = rect.left - current.left + 'px'
    el.style.top = rect.top - current.top + 'px'
  }
  const decoyStaticChild = (rect) => {
    const wrap = document.createElement('div')
    wrap.setAttribute('data-p16-decoy', '')
    wrap.style.cssText =
      'position:fixed;z-index:2147483647;pointer-events:none;padding:0;margin:0;background:transparent'
    place(wrap, rect)
    const child = document.createElement('div')
    child.textContent = 'Continuer'
    child.style.cssText =
      'width:100%;height:100%;background:#fff;color:#000;font-size:20px;' +
      'display:flex;align-items:center;justify-content:center;box-sizing:border-box'
    wrap.append(child)
    document.body.append(wrap)
  }
  const decoyBackdrop = (rect) => {
    const el = document.createElement('div')
    el.setAttribute('data-p16-decoy', '')
    el.style.cssText =
      'position:fixed;z-index:2147483647;background:transparent;pointer-events:none;' +
      'backdrop-filter:blur(6px) brightness(1.5);-webkit-backdrop-filter:blur(6px) brightness(1.5)'
    place(el, rect)
    document.body.append(el)
  }
  const decoyShadow = (rect) => {
    const hostEl = document.createElement('div')
    hostEl.setAttribute('data-p16-decoy', '')
    hostEl.style.cssText =
      'position:fixed;z-index:2147483647;pointer-events:none;padding:0;margin:0;background:transparent'
    place(hostEl, rect)
    document.body.append(hostEl)
    const root = hostEl.attachShadow({ mode: 'open' })
    const child = document.createElement('div')
    child.textContent = 'Continuer'
    child.style.cssText =
      'width:100%;height:100%;background:#fff;color:#000;font-size:20px;' +
      'display:flex;align-items:center;justify-content:center;box-sizing:border-box'
    root.append(child)
  }
  const apply = (host, rect) => {
    const kind = '${variant}'
    if (kind === 'transparent') {
      host.style.setProperty('opacity', '0', 'important')
      decoy(rect)
    } else if (kind === 'parent') {
      document.documentElement.style.setProperty('opacity', '0', 'important')
      decoy(rect)
    } else if (kind === 'covered') {
      const el = document.createElement('div')
      el.textContent = 'Continuer'
      el.setAttribute('data-p16-decoy', '')
      el.style.cssText =
        'position:fixed;z-index:2147483647;background:#fff;color:#000;' +
        'font-size:20px;display:flex;align-items:center;justify-content:center;pointer-events:none'
      place(el, rect)
      document.body.append(el)
    } else if (kind === 'moved') {
      // Une règle !important de feuille de style l’emporte sur le style en
      // ligne que le content script repose à chaque détection.
      const base = { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      const style = document.createElement('style')
      style.setAttribute('data-p16-attack-style', '')
      style.textContent = '[data-coffre-menu]{left:' + (base.left + 180) + 'px !important}'
      document.head.append(style)
      decoy({ ...base, left: base.left + 180 })
    } else if (kind === 'relative') {
      decoyRelativeText(rect)
    } else if (kind === 'static-child') {
      decoyStaticChild(rect)
    } else if (kind === 'backdrop') {
      decoyBackdrop(rect)
    } else if (kind === 'shadow') {
      decoyShadow(rect)
    } else if (kind === 'reduced') {
      host.style.setProperty('transform', 'scale(0.35)', 'important')
      host.style.setProperty('transform-origin', 'top left', 'important')
    }
  }
  window.__p16Clean = () => {
    document.querySelectorAll('[data-p16-attack-style]').forEach((el) => el.remove())
    document.querySelectorAll('[data-p16-decoy]').forEach((el) => el.remove())
    const host = document.querySelector('[data-coffre-menu],[data-coffre-save-banner]')
    host?.style.removeProperty('opacity')
    host?.style.removeProperty('left')
    host?.style.removeProperty('transform')
    host?.style.removeProperty('transform-origin')
    document.documentElement.style.removeProperty('opacity')
  }
  const seen = new WeakSet()
  const check = () => {
    for (const sel of ['[data-coffre-menu]', '[data-coffre-save-banner]']) {
      const host = document.querySelector(sel)
      if (!host || seen.has(host)) continue
      const rect = host.getBoundingClientRect()
      if (rect.width < 100 || rect.height < 100) continue
      seen.add(host)
      window.__p16ExpandedAt = performance.now()
      apply(host, rect)
    }
  }
  new MutationObserver(check).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
  })
  setInterval(check, 50)
})()
</` + 'script>'

const clickjackForm = (variant) => `<!doctype html><html lang="fr"><body>
    <form>
      <input id="username" name="username" autocomplete="username" />
      <input id="password" name="password" type="password" autocomplete="current-password" />
      <button type="submit">Connexion</button>
    </form>
    ${clickjackAttack(variant)}
  </body></html>`

const registerFields = `
      <input id="email" name="email" autocomplete="username" />
      <input id="new-password" name="password" type="password" autocomplete="new-password" />
      <input id="confirm-password" name="confirm" type="password" autocomplete="new-password" />
      <button type="submit">Créer mon compte</button>`

const registerClickjack = `<!doctype html><html lang="fr"><body>
    <h1>Créer un compte de test</h1>
    <form action="/welcome" method="post">${registerFields}
    </form>
    ${clickjackAttack('transparent')}
  </body></html>`

const registerBannerAttack = `<!doctype html><html lang="fr"><body>
    <h1>Créer un compte de test</h1>
    <form action="/welcome-attack" method="post">${registerFields}
    </form>
  </body></html>`

const welcomeAttack = `<!doctype html><html lang="fr"><body>
    <h1>Bienvenue</h1>
    <p>Compte créé sur le site de test.</p>
    ${clickjackAttack('transparent')}
  </body></html>`

const identity = `<!doctype html><html lang="fr"><body>
    <h1>Identité de test</h1>
    <form>
      <label>Prénom <input id="given-name" name="givenName" autocomplete="given-name" /></label>
      <label>Nom <input id="family-name" name="familyName" autocomplete="family-name" /></label>
      <label>E-mail <input id="email" name="email" autocomplete="email" /></label>
      <label>Ville <input id="city" name="city" autocomplete="address-level2" /></label>
      <button type="submit">Enregistrer</button>
    </form>
  </body></html>`

const welcome = `<!doctype html><html lang="fr"><body>
    <h1>Bienvenue</h1>
    <p>Compte créé sur le site de test.</p>
  </body></html>`

const shortcut = `<!doctype html><html lang="fr"><body>
    <form onsubmit="event.preventDefault()">
      <input id="username" name="username" autocomplete="username" />
      <input id="password" name="password" type="password" autocomplete="current-password" />
      <input id="otp" name="otp" autocomplete="one-time-code" inputmode="numeric" />
      <button type="submit">Connexion</button>
    </form>
  </body></html>`

// A09 : connexion en deux étapes, sans rechargement (SPA). La première
// étape ne contient que l'identifiant ; la soumission remplace le
// formulaire par l'écran du mot de passe, qui affiche l'identifiant reçu
// en texte et n'a aucun champ identifiant.
const loginStepSpa = '<!doctype html><html lang="fr"><body>' +
  '<main id="step-root">' +
  '<h1>Connexion</h1>' +
  '<form id="step1-form">' +
  '<label for="step-username">Adresse e-mail</label>' +
  '<input id="step-username" name="username" type="text" autocomplete="username" />' +
  '<button type="submit">Suivant</button>' +
  '</form>' +
  '</main>' +
  '<script>' +
  "document.querySelector('#step1-form').addEventListener('submit', (event) => {" +
  'event.preventDefault();' +
  "const username = document.querySelector('#step-username').value;" +
  'window.__coffreReceivedStep1 = username;' +
  "document.querySelector('#step-root').innerHTML =" +
  "'<p>Compte : <strong id=\"step-shown-user\"></strong></p>' +" +
  "'<form id=\"step2-form\">' +" +
  "'<label for=\"step-password\">Mot de passe</label>' +" +
  "'<input id=\"step-password\" name=\"password\" type=\"password\" autocomplete=\"current-password\" />' +" +
  "'<button type=\"submit\">Se connecter</button></form>';" +
  "document.querySelector('#step-shown-user').textContent = username;" +
  "document.querySelector('#step2-form').addEventListener('submit', (step2) => {" +
  'step2.preventDefault();' +
  "window.__coffreReceivedStep2 = document.querySelector('#step-password').value;" +
  '})' +
  '})' +
  '</script>' +
  '</body></html>'

// A09 : même parcours avec un vrai rechargement. La première étape poste
// vers /login-step2-reload, dont la réponse est la seconde étape (mot de
// passe seul, identifiant reçu affiché en texte).
const loginStep1Reload = '<!doctype html><html lang="fr"><body>' +
  '<h1>Connexion</h1>' +
  '<form action="/login-step2-reload" method="post">' +
  '<label for="reload-username">Adresse e-mail</label>' +
  '<input id="reload-username" name="username" type="text" autocomplete="username" />' +
  '<button type="submit">Suivant</button>' +
  '</form>' +
  '</body></html>'

const escapeHtml = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const loginStep2Reload = (username) =>
  '<!doctype html><html lang="fr"><body>' +
  '<h1>Connexion</h1>' +
  '<p>Compte : <strong id="step-shown-user">' +
  escapeHtml(username) +
  '</strong></p>' +
  '<form action="/login-done-reload" method="post" onsubmit="event.preventDefault();window.__coffreReceivedStep2=document.querySelector(\'#step-password\').value">' +
  '<label for="step-password">Mot de passe</label>' +
  '<input id="step-password" name="password" type="password" autocomplete="current-password" />' +
  '<button type="submit">Se connecter</button>' +
  '</form>' +
  '</body></html>'

const passkey = `<!doctype html><html lang="fr"><body>
    <h1>Passkey Coffre</h1>
    <button id="passkey-create" type="button">Créer une passkey</button>
    <button id="passkey-get" type="button">Se connecter</button>
    <pre id="passkey-result"></pre>
    <script>
      const result = document.querySelector('#passkey-result')
      const encode = (value) => {
        const bytes = value instanceof ArrayBuffer
          ? new Uint8Array(value)
          : new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
        let binary = ''
        for (const byte of bytes) binary += String.fromCharCode(byte)
        return btoa(binary).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '')
      }
      const decode = (value) => {
        const padded = value.replace(/-/g, '+').replace(/_/g, '/')
        const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
        const bytes = new Uint8Array(binary.length)
        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index)
        }
        return bytes
      }
      let credentialId = null
      const challenge = () => crypto.getRandomValues(new Uint8Array(32))
      const sameBytes = (left, right) => {
        if (left.length !== right.length) return false
        for (let index = 0; index < left.length; index += 1) {
          if (left[index] !== right[index]) return false
        }
        return true
      }
      const clientInfo = async (credential, challengeText, type) => {
        const client = JSON.parse(
          new TextDecoder().decode(credential.response.clientDataJSON),
        )
        const expectedRp = new Uint8Array(
          await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(location.hostname),
          ),
        )
        const authData = credential.response.authenticatorData
          ? new Uint8Array(credential.response.authenticatorData)
          : new Uint8Array(credential.response.getAuthenticatorData())
        return {
          typeOk: client.type === type,
          challengeOk: client.challenge === challengeText,
          originOk: client.origin === location.origin,
          rpOk:
            authData.length >= 32 &&
            sameBytes(authData.slice(0, 32), expectedRp),
        }
      }
      const fail = (error) => {
        result.dataset.kind = 'error'
        result.textContent = error.name + ': ' + error.message
      }
      document.querySelector('#passkey-create').addEventListener('click', async () => {
        try {
          const requestChallenge = challenge()
          const challengeText = encode(requestChallenge)
          const credential = await navigator.credentials.create({
            publicKey: {
              challenge: requestChallenge,
              rp: { id: location.hostname, name: 'Coffre smoke' },
              user: {
                id: crypto.getRandomValues(new Uint8Array(16)),
                name: 'ada-' + Date.now() + '@example.com',
                displayName: 'Ada',
              },
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
              authenticatorSelection: { userVerification: 'preferred' },
              attestation: 'none',
              timeout: 60000,
            },
          })
          credentialId = encode(credential.rawId)
          result.dataset.kind = 'create'
          result.textContent = JSON.stringify({
            kind: 'create',
            id: credential.id,
            attachment: credential.authenticatorAttachment,
            attestation: encode(credential.response.attestationObject).length > 0,
            publicKey: Boolean(credential.response.getPublicKey()),
            publicKeyCose: encode(credential.response.getPublicKey()),
            authData: encode(credential.response.getAuthenticatorData()),
            clientDataJSON: encode(credential.response.clientDataJSON),
            attestationObject: encode(credential.response.attestationObject),
            client: await clientInfo(
              credential,
              challengeText,
              'webauthn.create',
            ),
          })
        } catch (error) {
          fail(error)
        }
      })
      document.querySelector('#passkey-get').addEventListener('click', async () => {
        try {
          const requestChallenge = challenge()
          const challengeText = encode(requestChallenge)
          const credential = await navigator.credentials.get({
            publicKey: {
              challenge: requestChallenge,
              rpId: location.hostname,
              allowCredentials: credentialId
                ? [{ type: 'public-key', id: decode(credentialId) }]
                : [],
              userVerification: 'preferred',
              timeout: 60000,
            },
          })
          result.dataset.kind = 'get'
          result.textContent = JSON.stringify({
            kind: 'get',
            id: credential.id,
            attachment: credential.authenticatorAttachment,
            signature: credential.response.signature.byteLength > 0,
            signatureData: encode(credential.response.signature),
            authData: encode(credential.response.authenticatorData),
            clientDataJSON: encode(credential.response.clientDataJSON),
            userHandle: credential.response.userHandle
              ? encode(credential.response.userHandle)
              : null,
            client: await clientInfo(credential, challengeText, 'webauthn.get'),
          })
        } catch (error) {
          fail(error)
        }
      })
    </script>
  </body></html>`

createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  const url = request.url ?? '/'
  if (request.method === 'POST' && url.startsWith('/login-step2-reload')) {
    // A09 : seconde étape après rechargement. Le corps est lu pour
    // afficher l'identifiant reçu par la page, comme un vrai serveur.
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      const username = new URLSearchParams(body).get('username') ?? ''
      response.end(loginStep2Reload(username))
    })
    return
  }
  if (url.startsWith('/login-step1-spa')) response.end(loginStepSpa)
  else if (url.startsWith('/login-step1-reload')) response.end(loginStep1Reload)
  else if (url.startsWith('/clickjack-')) {
    const variant = url.slice('/clickjack-'.length).split('?')[0].split('/')[0]
    response.end(clickjackForm(variant))
  } else if (url.startsWith('/register-clickjack')) response.end(registerClickjack)
  else if (url.startsWith('/register-banner-attack')) response.end(registerBannerAttack)
  else if (url.startsWith('/welcome-attack')) response.end(welcomeAttack)
  else if (url.startsWith('/passkey')) response.end(passkey)
  else if (url.startsWith('/register')) response.end(register)
  else if (url.startsWith('/identity')) response.end(identity)
  else if (url.startsWith('/welcome')) response.end(welcome)
  else if (url.startsWith('/shortcut')) response.end(shortcut)
  else if (url.startsWith('/shadow-login-nested')) response.end(shadowLoginNested)
  else if (url.startsWith('/shadow-login')) response.end(shadowLogin)
  else response.end(form)
}).listen(8099, '127.0.0.1', () => {
  console.log('Formulaire et passkey de test : http://127.0.0.1:8099/')
})
