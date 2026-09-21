import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Repository instructions are maintained explicitly by Aevum's SDD workflow.
  agentRules: false,
};

export default nextConfig;
