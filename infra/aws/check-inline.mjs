import assert from 'node:assert/strict'
import { inlineTemplate } from './build-inline.mjs'

const t = await inlineTemplate('2027-01-01T00:00:00.000Z')
assert.equal(t.Parameters.OpenAqKey.NoEcho, true)
assert.equal(t.Parameters.ScheduleState.Default, 'DISABLED')
assert.deepEqual(t.Resources.HistoryTable.Properties.ProvisionedThroughput,
  { ReadCapacityUnits: 1, WriteCapacityUnits: 1 })
assert.equal(t.Resources.Collector.Properties.ReservedConcurrentExecutions, undefined)
assert.equal(t.Resources.Schedule.Properties.ScheduleExpression, 'rate(30 minutes)')
assert.match(t.Parameters.ScheduleEndUtc.Default, new RegExp(t.Parameters.ScheduleEndUtc.AllowedPattern))
assert.equal(t.Resources.Collector.Properties.Timeout, 480)
assert.equal(t.Resources.Schedule.Properties.Target.RetryPolicy.MaximumRetryAttempts, 0)
const reader = t.Resources.ReaderRole.Properties
assert.equal(reader.AssumeRolePolicyDocument.Statement[0].Condition.StringEquals[
  'token.actions.githubusercontent.com:sub'
], 'repo:RMukherjee007@196944868/Dhoop@1501237319:ref:refs/heads/main')
assert.deepEqual(reader.Policies[0].PolicyDocument.Statement[0].Condition,
  { 'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': ['__snapshot__'] } })
assert.ok(Buffer.byteLength(JSON.stringify(t)) < 1000000)
console.log('Verified inline template limits and reader trust')
