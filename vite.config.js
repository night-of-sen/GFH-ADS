import { defineConfig } from 'vite'

// Cache the directory data separately so changing a tool does not invalidate the catalog.
export default defineConfig(({ isSsrBuild }) =>
  isSsrBuild
    ? {}
    : {
        build: {
          rollupOptions: {
            output: {
              manualChunks(id) {
                // Only the interactive exhibit needs Three. Keep it out of the shared UI chunk.
                if (id.includes('/node_modules/three/')) return 'lumiere-renderer'
                if (id.includes('/node_modules/')) return 'vendor'
                if (id.endsWith('/rates/history.json')) return 'history'
                if (id.includes('/rates/') && id.endsWith('.json')) return 'rates'
                if (/\/(?:data-[-a-z]+|reports|guides)\.json$/.test(id)) return 'catalog'
              },
            },
          },
        },
      },
)
