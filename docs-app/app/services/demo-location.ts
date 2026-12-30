// The location of a demo page: the relay in the query, and the room and the engine in the hash.
// The tests register a different one, because the test app does not use the URL of the page.
import Service from '@ember/service'

export default class DemoLocationService extends Service {
  get search(): string {
    return window.location.search
  }

  get hash(): string {
    return window.location.hash
  }

  get href(): string {
    return window.location.href
  }

  setHash(hash: string): void {
    window.location.hash = hash
  }

  back(): void {
    window.history.back()
  }

  onHashChange(listener: () => void): () => void {
    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
  }
}

declare module '@ember/service' {
  interface Registry {
    'demo-location': DemoLocationService
  }
}
