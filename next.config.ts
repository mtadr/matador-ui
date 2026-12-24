import type { NextConfig } from 'next';

// The kit is browser-only: `npm run build` writes plain files to `out/`,
// which any static host can serve.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'export',
  // The dev badge would cover the profile picture.
  devIndicators: false,
  // `next dev` would otherwise write an AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
