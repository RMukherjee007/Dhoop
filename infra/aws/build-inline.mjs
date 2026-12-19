import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// CloudFormation can package inline Node.js code without a deployment bucket.
export async function inlineTemplate(end = new Date(Date.now() + 86400000).toISOString()) {
  const result = await build({
    entryPoints: ['infra/aws/collector.ts'],
    bundle: true, write: false, platform: 'node', target: 'node24',
    format: 'cjs', minify: true, external: ['@aws-sdk/client-dynamodb'],
    define: { 'import.meta.url': '"dhoop-bundled-collector"' },
  })
  const code = result.outputFiles[0].text
  const ref = (name) => ({ Ref: name })
  const arn = (name) => ({ 'Fn::GetAtt': [name, 'Arn'] })
  const sub = (value) => ({ 'Fn::Sub': value })
  const assume = (service) => ({
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Principal: { Service: service }, Action: 'sts:AssumeRole' }],
  })
  const policy = (statements) => [{
    PolicyName: 'DhoopAccess',
    PolicyDocument: { Version: '2012-10-17', Statement: statements },
  }]
  return {
    AWSTemplateFormatVersion: '2010-09-09',
    Description: 'Dhoop bounded station collector',
    Parameters: {
      OpenAqKey: { Type: 'String', NoEcho: true, MinLength: 1, Description: 'OpenAQ API key' },
      DataGovApiKey: { Type: 'String', NoEcho: true, Default: '', Description: 'Optional data.gov.in API key for CPCB station readings' },
      ScheduleEndUtc: { Type: 'String', Default: end, AllowedPattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' },
      ScheduleState: { Type: 'String', Default: 'DISABLED', AllowedValues: ['DISABLED', 'ENABLED'] },
      ExistingGitHubOidcProviderArn: {
        Type: 'String', Default: '',
        AllowedPattern: '^$|^arn:aws:iam::[0-9]{12}:oidc-provider/token.actions.githubusercontent.com$',
        Description: 'Leave blank to create the GitHub OIDC provider, or supply its existing ARN',
      },
    },
    Conditions: { CreateProvider: { 'Fn::Equals': [ref('ExistingGitHubOidcProviderArn'), ''] } },
    Resources: {
      GitHubProvider: {
        Type: 'AWS::IAM::OIDCProvider', Condition: 'CreateProvider',
        Properties: { Url: 'https://token.actions.githubusercontent.com', ClientIdList: ['sts.amazonaws.com'] },
      },
      HistoryTable: {
        Type: 'AWS::DynamoDB::Table',
        Properties: {
          BillingMode: 'PROVISIONED', TableClass: 'STANDARD',
          AttributeDefinitions: [{ AttributeName: 'stationId', AttributeType: 'S' }, { AttributeName: 'observedAt', AttributeType: 'N' }],
          KeySchema: [{ AttributeName: 'stationId', KeyType: 'HASH' }, { AttributeName: 'observedAt', KeyType: 'RANGE' }],
          ProvisionedThroughput: { ReadCapacityUnits: 1, WriteCapacityUnits: 1 },
          TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
          SSESpecification: { SSEEnabled: true },
        },
      },
      Logs: {
        Type: 'AWS::Logs::LogGroup',
        Properties: { LogGroupName: sub('/aws/lambda/${AWS::StackName}-collector'), RetentionInDays: 3 },
      },
      CollectorRole: {
        Type: 'AWS::IAM::Role',
        Properties: {
          AssumeRolePolicyDocument: assume('lambda.amazonaws.com'),
          Policies: policy([
            { Effect: 'Allow', Action: ['logs:CreateLogStream', 'logs:PutLogEvents'], Resource: arn('Logs') },
            { Effect: 'Allow', Action: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query'], Resource: arn('HistoryTable') },
          ]),
        },
      },
      ReaderRole: {
        Type: 'AWS::IAM::Role',
        Properties: {
          AssumeRolePolicyDocument: {
            Version: '2012-10-17',
            Statement: [{
              Effect: 'Allow', Action: 'sts:AssumeRoleWithWebIdentity',
              Principal: { Federated: { 'Fn::If': ['CreateProvider', ref('GitHubProvider'), ref('ExistingGitHubOidcProviderArn')] } },
              Condition: { StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub': 'repo:RMukherjee007@196944868/Dhoop@1501237319:ref:refs/heads/main',
              } },
            }],
          },
          Policies: policy([{
            Effect: 'Allow', Action: ['dynamodb:GetItem', 'dynamodb:Query'], Resource: arn('HistoryTable'),
            Condition: { 'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': ['__snapshot__'] } },
          }]),
        },
      },
      Collector: {
        Type: 'AWS::Lambda::Function', DependsOn: 'Logs',
        Properties: {
          FunctionName: sub('${AWS::StackName}-collector'), Runtime: 'nodejs24.x',
          Handler: 'index.handler', Architectures: ['arm64'], MemorySize: 256, Timeout: 480,
          Role: arn('CollectorRole'),
          Code: { ZipFile: code },
          Environment: { Variables: {
            OPENAQ_API_KEY: ref('OpenAqKey'), DATA_GOV_API_KEY: ref('DataGovApiKey'),
            DHOOP_HISTORY_TABLE: ref('HistoryTable'),
          } },
          LoggingConfig: { LogGroup: ref('Logs') },
        },
      },
      AsyncConfig: {
        Type: 'AWS::Lambda::EventInvokeConfig',
        Properties: { FunctionName: ref('Collector'), Qualifier: '$LATEST', MaximumRetryAttempts: 0, MaximumEventAgeInSeconds: 300 },
      },
      SchedulerRole: {
        Type: 'AWS::IAM::Role',
        Properties: {
          AssumeRolePolicyDocument: {
            Version: '2012-10-17',
            Statement: [{
              Effect: 'Allow', Principal: { Service: 'scheduler.amazonaws.com' }, Action: 'sts:AssumeRole',
              Condition: { StringEquals: { 'aws:SourceAccount': ref('AWS::AccountId') } },
            }],
          },
          Policies: policy([{ Effect: 'Allow', Action: 'lambda:InvokeFunction', Resource: arn('Collector') }]),
        },
      },
      Schedule: {
        Type: 'AWS::Scheduler::Schedule', DependsOn: 'AsyncConfig',
        Properties: {
          ScheduleExpression: 'rate(30 minutes)', EndDate: ref('ScheduleEndUtc'),
          State: ref('ScheduleState'), FlexibleTimeWindow: { Mode: 'OFF' },
          Target: {
            Arn: arn('Collector'), RoleArn: arn('SchedulerRole'), Input: '{}',
            RetryPolicy: { MaximumRetryAttempts: 0, MaximumEventAgeInSeconds: 60 },
          },
        },
      },
    },
    Outputs: {
      CollectorName: { Value: ref('Collector') },
      HistoryTableName: { Value: ref('HistoryTable') },
      SnapshotReaderRoleArn: { Value: arn('ReaderRole') },
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const template = await inlineTemplate()
  const json = JSON.stringify(template, null, 2) + '\n'
  if (Buffer.byteLength(json) > 1000000) throw Error('CloudFormation upload exceeds 1 MB')
  mkdirSync('infra/aws/build', { recursive: true })
  writeFileSync('infra/aws/build/deploy-inline.json', json)
  console.log('Built CloudFormation template in infra/aws/build/deploy-inline.json')
}
