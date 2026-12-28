// The production API is public. Only Render has access to database credentials.
const backend = process.env.LOVIA_API_ORIGIN?.trim() || 'https://lovia-api-j7fq.onrender.com'
if (!backend || !/^https:\/\/[a-z0-9.-]+\/?$/i.test(backend)) {
  throw Error('LOVIA_API_ORIGIN phải là địa chỉ HTTPS gốc của API Render.')
}

export const config = {
  framework: 'vite',
  installCommand: 'npm ci --ignore-scripts',
  buildCommand: 'npm run build',
  outputDirectory: 'dist',
  rewrites: [{ source: '/api/:path*', destination: new URL(backend).origin + '/api/:path*' }],
}
