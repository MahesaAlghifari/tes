import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'


function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id: string) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

function resolveViteServerConfig() {
  const isStagingMode = process.env.SUN89_STAGING_MODE === "1";

  const rawPort = process.env.VITE_DEV_PORT || process.env.PORT;
  let port = 3000;
  if (rawPort !== undefined && rawPort.trim() !== "") {
    const parsedPort = Number(rawPort);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error(`[VITE CONFIG ERROR] Invalid VITE_DEV_PORT '${rawPort}'. Must be integer 1..65535.`);
    }
    port = parsedPort;
  } else if (isStagingMode) {
    throw new Error("[FATAL STAGING GUARD] VITE_DEV_PORT must be explicitly set when SUN89_STAGING_MODE=1.");
  }

  const rawProxyTarget = process.env.VITE_API_PROXY_TARGET;
  let apiProxyTarget = "http://localhost:3001";
  if (rawProxyTarget !== undefined && rawProxyTarget.trim() !== "") {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawProxyTarget.trim());
    } catch {
      throw new Error(`[VITE CONFIG ERROR] Invalid VITE_API_PROXY_TARGET '${rawProxyTarget}'.`);
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new Error(`[VITE CONFIG ERROR] VITE_API_PROXY_TARGET must use http or https protocol.`);
    }
    apiProxyTarget = parsedUrl.origin;
  } else if (isStagingMode) {
    throw new Error("[FATAL STAGING GUARD] VITE_API_PROXY_TARGET must be explicitly set when SUN89_STAGING_MODE=1.");
  }

  const proxyPort = new URL(apiProxyTarget).port || (apiProxyTarget.startsWith("https:") ? "443" : "80");
  if (isStagingMode && (port === 3000 || port === 3001 || proxyPort === "3000" || proxyPort === "3001")) {
    throw new Error(
      `[FATAL STAGING GUARD] Staging web port (${port}) and proxy target (${apiProxyTarget}) must stay isolated from operational dev ports 3000/3001.`
    );
  }

  return {
    host: "0.0.0.0",
    port,
    strictPort: isStagingMode,
    allowedHosts: true as const,
    proxy: {
      "/api": {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  };
}

export default defineConfig({
  plugins: [
    figmaAssetResolver(),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src/app'),
      '@app': path.resolve(__dirname, './src/app'),
      '@domain': path.resolve(__dirname, './src/domain'),
      '@data': path.resolve(__dirname, './src/data'),
    },
  },
  server: resolveViteServerConfig(),
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('recharts') || id.includes('d3-')) {
              return 'vendor-charts';
            }
            if (id.includes('motion')) {
              return 'vendor-motion';
            }
            if (id.includes('react') || id.includes('react-dom') || id.includes('scheduler')) {
              return 'vendor-react';
            }
          }
        },
      },
    },
  },
})
