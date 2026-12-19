import { collectStations } from '../../scripts/refresh-stations.ts'
import { dynamoStore, persistHistory } from './history.ts'
import { publicSnapshot } from './publisher.ts'
import { snapshotStore } from './snapshot.ts'

export async function handler() {
  const openaq = process.env.OPENAQ_API_KEY
  const dataGov = process.env.DATA_GOV_API_KEY
  const table = process.env.DHOOP_HISTORY_TABLE
  if (!openaq || !table) throw Error('Collector configuration is incomplete')
  const store = dynamoStore(table)
  const snapshots = snapshotStore(table)
  const previous = await snapshots.read(AbortSignal.timeout(45000))
  const rows = publicSnapshot(
    await collectStations(previous, openaq, AbortSignal.timeout(120000), dataGov),
    Date.now(),
  )
  let output = rows
  try {
    output = await persistHistory(rows, store, Date.now(), AbortSignal.timeout(155000))
  } catch {
    console.warn('DynamoDB history unavailable; saving collected observations')
  }
  await snapshots.write(output, Date.now(), AbortSignal.timeout(120000))
  console.log('Station snapshot saved', output.length)
  return { count: output.length }
}
