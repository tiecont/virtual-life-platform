import { install } from './studio-config'

async function boot() {
  const isPreview = location.search.includes('studio-preview') && parent !== window
  if (isPreview) {
    const response = await fetch('/api/catalog/pokiwar', { cache: 'no-store' })
    if (!response.ok) {
      throw Error('Chưa có cấu hình Pokiwar từ Admin Portal.')
    }
    const snapshot = await response.json()
    install(snapshot.body, snapshot.assets, snapshot.catalog_version)
    await import('./studio-preview')
    return
  }
  await import('./app/boot-game')
}

void boot().catch((error) => {
  if (parent !== window && location.search.includes('studio-preview')) {
    parent.postMessage(
      { type: 'pokiwar-preview', state: 'error', detail: 'Không tải được cấu hình trận đấu.' },
      import.meta.env.VITE_ADMIN_ORIGIN || location.origin,
    )
  }
  document.body.textContent = 'Không thể tải trận đấu. ' + String(error)
})
