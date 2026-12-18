# AWS station collector

The optional SAM stack collects observations with Lambda and EventBridge Scheduler and stores history and a compressed public snapshot in private DynamoDB. GitHub Actions reads the snapshot through an OIDC role and publishes it to `station-data` using its short-lived workflow token. Lambda has no GitHub credential or public endpoint.

## Local configuration

The schedule defaults to disabled. Set `ScheduleEndUtc` to the end of the demo. Lambda allows one concurrent execution, logs are retained for three days, and the table provisions 1 RCU and 1 WCU with no autoscaling. Provisioned capacity remains billable when the schedule stops if free allowances do not cover it. The compressed snapshot is limited to 64 KB and written in paced chunks. Review Lambda logs and DynamoDB throttling after deployment.

The GitHub reader role can only get the `__snapshot__` partition. Its trust policy requires the exact repository and main branch OIDC subject. The default subject uses the repository name. If your repository uses an immutable or customized subject, set `GitHubOidcSubject` to the exact value GitHub issues. Do not use a wildcard. Supply the ARN of the account's GitHub Actions OIDC provider through `GitHubOidcProviderArn`. Reuse the existing provider if one exists.

## Deployment and cutover

1. Protect `main` using the ruleset in `infra/github/main-ruleset.json`. Apply it in GitHub Settings → Rules → Rulesets or use `gh api --method POST repos/RMukherjee007/Dhoop/rulesets --input infra/github/main-ruleset.json` with an authorized administrator. The ruleset requires pull requests and has no bypass actors. It allows solo merges without an approving reviewer.
2. Keep `DHOOP_AWS_COLLECTOR` unset or false while preparing the new stack. If an older AWS collector is running, disable its schedule before starting the new one.
3. Build with `npm run aws:build`, then deploy the SAM template with `sam deploy --guided --template-file infra/aws/template.yaml`. Supply the OpenAQ key, OIDC provider ARN and schedule end time. Keep the schedule disabled initially. Decline saving parameter values to configuration files.
4. Publish the updated code and workflow through a pull request. Invoke the collector once and confirm the `__snapshot__` item exists and is fresh. The stack outputs the reader role ARN and table name.
5. Set GitHub repository variables `DHOOP_AWS_READ_ROLE_ARN`, `DHOOP_AWS_TABLE` and `DHOOP_AWS_REGION` from the stack and deployment region. Set `DHOOP_AWS_COLLECTOR=true` only after the snapshot exists. Run the workflow and confirm the data branch updates. Enable the schedule for the intended period.
6. Revoke the old GitHub publisher token after confirming the new path works. Remove its old Lambda configuration and any unused GitHub secrets. Keep `OPENAQ_API_KEY` for the GitHub fallback.

To roll back, disable the AWS schedule and unset `DHOOP_AWS_COLLECTOR` to resume GitHub collection. The public snapshot stays available during a failed refresh. Remove unused stack resources and artifacts after reviewing their contents and billing.

## Spending alerts

The separate `budget.yaml` template creates an account-wide monthly cost budget with email notifications above $1 and $5. Supply `AlertEmail` when deploying it. It excludes credits and refunds so that credits do not hide usage. Budget notifications can be delayed and do not cap charges. AWS lists ordinary budget notifications as free. Review your existing budgets and billing settings before deployment.

Enable MFA for AWS and GitHub. Restrict Lambda configuration and invocation permissions. The OpenAQ key remains in Lambda environment configuration and is readable by authorized configuration readers. Review Amplify traffic, build usage, DynamoDB capacity, CloudWatch logs and S3 deployment artifacts in Billing.
