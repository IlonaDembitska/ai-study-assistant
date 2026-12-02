import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Індекс для живого демо читається з диска в серверній функції — додаємо його до збірки.
  outputFileTracingIncludes: {
    '/api/ask': ['./data/index.gemini.json'],
  },
};

export default nextConfig;
