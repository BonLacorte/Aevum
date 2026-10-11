import type { NextConfig } from 'next';

if (process.env.NODE_ENV === 'production') {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_API_BASE_URL ?? '');
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/api/v1'
    )
      throw new Error();
  } catch {
    throw new Error(
      'NEXT_PUBLIC_API_BASE_URL must be an explicit production HTTPS API URL ending in /api/v1.',
    );
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Repository instructions are maintained explicitly by Aevum's SDD workflow.
  agentRules: false,
};

export default nextConfig;
