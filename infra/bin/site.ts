import { App } from "aws-cdk-lib";
import { EuchreStack } from "../lib/euchre-stack.ts";

const app = new App();

new EuchreStack(app, "EuchreTrainerSite", {
  // CloudFront only accepts ACM certificates from us-east-1, so the whole
  // stack lives there. The bucket is private behind CloudFront, so its region
  // doesn't matter to visitors.
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: "us-east-1" },
  domainName: "euchre.tomswitzer.net",
  zone: { zoneName: "tomswitzer.net", hostedZoneId: "Z1M3S2C1N11IAC" },
});
