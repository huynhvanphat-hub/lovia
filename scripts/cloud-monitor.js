const endpoint = 'https://api.cron-job.org/jobs'

export async function setupMonitor(env, request = fetch) {
  const key = env.CRONJOB_API_KEY?.trim()
  if (!key || !/^https:\/\/[a-z0-9.-]+\/?$/i.test(env.LOVIA_API_ORIGIN || ''))
    throw Error('Cần CRONJOB_API_KEY và LOVIA_API_ORIGIN trong .env.cloud.')
  const url = new URL('/api/health', env.LOVIA_API_ORIGIN).href
  const health = await request(url, { redirect: 'error', signal: AbortSignal.timeout(90000) })
  if (!health.ok || (await health.json()).ok !== true) throw Error('API chưa sẵn sàng.')
  const job = {
    title: 'Lovia API • ' + new URL(url).hostname,
    url,
    enabled: true,
    requestMethod: 0,
    saveResponses: false,
    schedule: {
      timezone: 'Asia/Ho_Chi_Minh',
      minutes: [0, 10, 20, 30, 40, 50],
      hours: [-1],
      mdays: [-1],
      months: [-1],
      wdays: [-1],
      expiresAt: 0,
    },
  }
  const call = async (method, suffix = '') => {
    const result = await request(endpoint + suffix, {
      method,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify({ job }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    if (!result.ok) throw Error('cron-job.org HTTP ' + result.status)
    if (method !== 'PATCH') return result.json()
  }
  const { jobs } = await call('GET')
  const existing = jobs.find((j) => j.title === job.title && j.url === url)
  if (!existing) return (await call('PUT')).jobId
  await call('PATCH', '/' + existing.jobId)
  return existing.jobId
}

if (import.meta.main) {
  try {
    console.log('Đã đặt lịch kiểm tra mỗi 10 phút. Mã lịch', await setupMonitor(process.env))
  } catch (e) {
    console.error(
      'Không đặt được lịch. Kiểm tra .env.cloud, /api/health và khóa cron-job.org.',
      e.code || e.name
    )
    process.exitCode = 1
  }
}
