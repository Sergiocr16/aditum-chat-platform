import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@aditum-chat/shared'],
  // SPA client-side (Firebase SDK): export estático a Firebase Hosting (CDN puro).
  output: 'export',
  images: { unoptimized: true },
  // The dev badge sits on top of the menu's account button (desktop) and Inbox tab (phone).
  devIndicators: false,
};

export default nextConfig;
