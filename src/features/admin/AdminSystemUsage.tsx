import { adminTime } from '../../lib/admin/api'
import { ReadState } from './AdminLiveUI'

type Measurement = { status: 'available' | 'stale' | 'unavailable'; measuredAt: string | null }
export type SystemUsage = {
  host: Measurement & {
    cpuUsagePercent: number | null
    cpuWindowSeconds: number | null
    memoryUsedBytes: number | null
    memoryTotalBytes: number | null
    diskAvailableBytes: number | null
    diskTotalBytes: number | null
  }
  database: Measurement & {
    sizeBytes: number | null
    changeSinceYesterdayBytes: number | null
    previousDayMeasuredAt: string | null
  }
}

const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 })
const gibibyte = 1024 ** 3
const missing = '—'

function capacity(bytes: number | null | undefined) {
  return bytes == null ? missing : number.format(bytes / gibibyte)
}

function capacityPair(current: number | null | undefined, total: number | null | undefined) {
  if (current == null && total == null) return missing
  return `${capacity(current)} / ${capacity(total)} GiB`
}

function capacityChange(bytes: number | null | undefined) {
  if (bytes == null) return missing
  const magnitude = Math.abs(bytes)
  const units = ['B', 'KiB', 'MiB', 'GiB']
  const index = units.reduce((last, _, candidate) => magnitude >= 1024 ** candidate ? candidate : last, 0)
  const sign = bytes < 0 ? '−' : bytes > 0 ? '+' : ''
  return `${sign}${number.format(magnitude / 1024 ** index)} ${units[index]}`
}

function MeasurementTime({ label, measurement }: { label: string; measurement: Measurement }) {
  return <div>
    <dt>{label} 측정</dt>
    <dd>
      {measurement.status === 'unavailable' ? '미수집' : <>
        {measurement.measuredAt && <time dateTime={measurement.measuredAt}>{adminTime(measurement.measuredAt)} KST</time>}
        {measurement.status === 'stale' && <strong>갱신 지연</strong>}
      </>}
    </dd>
  </div>
}

export function AdminSystemUsage({ read }: { read: { data?: SystemUsage; loading: boolean; error?: unknown; retry: () => void } }) {
  const host = read.data?.host.status === 'unavailable' ? undefined : read.data?.host
  const database = read.data?.database.status === 'unavailable' ? undefined : read.data?.database
  return <section className="admin-live-section" aria-labelledby="admin-system-usage-title">
    <h2 id="admin-system-usage-title">서버 자원</h2>
    <ReadState read={read} />
    {read.data && <>
      <dl className="admin-live-metrics admin-system-metrics grid gap-3">
        <div>
          <dt>CPU</dt>
          <dd><strong>{host?.cpuUsagePercent == null ? missing : `${number.format(host.cpuUsagePercent)}%`}</strong></dd>
          {host?.cpuWindowSeconds != null && <dd className="admin-helper">{host.cpuWindowSeconds}초 평균</dd>}
        </div>
        <div>
          <dt>메모리</dt>
          <dd><strong>{capacityPair(host?.memoryUsedBytes, host?.memoryTotalBytes)}</strong></dd>
          <dd className="admin-helper">사용 / 전체</dd>
        </div>
        <div>
          <dt>루트 디스크</dt>
          <dd><strong>{capacityPair(host?.diskAvailableBytes, host?.diskTotalBytes)}</strong></dd>
          <dd className="admin-helper">가용 / 전체</dd>
        </div>
        <div>
          <dt>PostgreSQL</dt>
          <dd><strong>{database?.sizeBytes == null ? missing : `${capacity(database.sizeBytes)} GiB`}</strong></dd>
          <dd className="admin-helper" title={database?.previousDayMeasuredAt ? `${adminTime(database.previousDayMeasuredAt)} KST` : undefined}>
            전일 대비 {capacityChange(database?.changeSinceYesterdayBytes)}
          </dd>
        </div>
      </dl>
      <dl className="admin-metadata admin-system-measurements flex flex-wrap items-baseline gap-x-6 gap-y-1.5 text-[13px]">
        <MeasurementTime label="VM" measurement={read.data.host} />
        <MeasurementTime label="DB" measurement={read.data.database} />
      </dl>
    </>}
  </section>
}
