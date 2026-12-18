import { publicSnapshot, syncSnapshot } from '../infra/aws/publisher.ts'

const token = process.env.GITHUB_TOKEN
const encoded = process.env.DHOOP_PUBLIC_SNAPSHOT
if (!token || !encoded || encoded.length > 466672) throw Error('Invalid publication input')
const json = Buffer.from(encoded, 'base64')
if (json.length > 350000) throw Error('Snapshot exceeds publication limit')
const rows = publicSnapshot(JSON.parse(json.toString('utf8')), Date.now())
const result = await syncSnapshot(token, async () => rows)
console.log('Station publication', result)
