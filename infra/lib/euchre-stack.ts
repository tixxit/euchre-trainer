import path from "node:path";
import { CfnOutput, Duration, Stack, type StackProps } from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import type { Construct } from "constructs";

/** Settings of {@link EuchreStack}. */
export interface EuchreStackProps extends StackProps {
  /** Hostname the site is served at. It must lie inside `zone`. */
  domainName: string;
  /** Existing Route 53 hosted zone that gets the site's DNS records. */
  zone: route53.HostedZoneAttributes;
}

const dist = path.resolve(import.meta.dirname, "../../dist");

/** Serves the built site in `dist/` over HTTPS at one hostname. */
export class EuchreStack extends Stack {
  constructor(scope: Construct, id: string, props: EuchreStackProps) {
    super(scope, id, props);

    const zone = route53.HostedZone.fromHostedZoneAttributes(this, "Zone", props.zone);

    const certificate = new acm.Certificate(this, "Certificate", {
      domainName: props.domainName,
      validation: acm.CertificateValidation.fromDns(zone),
    });

    // Private bucket; only CloudFront can read it (origin access control).
    const bucket = new s3.Bucket(this, "SiteBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
    });

    const distribution = new cloudfront.Distribution(this, "Distribution", {
      domainNames: [props.domainName],
      certificate,
      defaultRootObject: "index.html",
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
      },
    });

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));
    new route53.ARecord(this, "A", { zone, recordName: props.domainName, target });
    new route53.AaaaRecord(this, "AAAA", { zone, recordName: props.domainName, target });

    // Files in assets/ have a hash in their name, so browsers can keep them for
    // good. Old ones stay in the bucket for pages still open on an older build.
    const assets = new s3deploy.BucketDeployment(this, "DeployAssets", {
      sources: [s3deploy.Source.asset(dist)],
      destinationBucket: bucket,
      exclude: ["*"],
      include: ["assets/*"],
      cacheControl: [s3deploy.CacheControl.maxAge(Duration.days(365)), s3deploy.CacheControl.immutable()],
      prune: false,
      memoryLimit: 256,
    });

    // The page and the service worker decide which build a visitor gets, so
    // browsers must check for a newer copy each time. They go up last, once
    // the assets they point at exist.
    const pages = new s3deploy.BucketDeployment(this, "DeployPages", {
      sources: [s3deploy.Source.asset(dist)],
      destinationBucket: bucket,
      exclude: ["assets/*"],
      cacheControl: [s3deploy.CacheControl.noCache()],
      distribution,
      distributionPaths: ["/*"],
      memoryLimit: 256,
    });
    pages.node.addDependency(assets);

    new CfnOutput(this, "Url", { value: `https://${props.domainName}` });
    new CfnOutput(this, "DistributionId", { value: distribution.distributionId });
    new CfnOutput(this, "BucketName", { value: bucket.bucketName });
  }
}
