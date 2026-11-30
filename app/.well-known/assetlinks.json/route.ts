import { NextResponse } from 'next/server';

export const dynamic = 'force-static';
export const revalidate = 86400; // Cache for 24 hours

export async function GET() {
  const assetLinks = [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "com.lapiez.app",
        sha256_cert_fingerprints: [
          "45:BA:2F:6B:11:A5:DF:78:E0:69:3B:AE:2B:36:6C:DF:2F:25:AA:AF:0F:AC:91:72:8E:ED:9F:9B:36:3B:09:76"
        ]
      }
    }
  ];

  return NextResponse.json(assetLinks, {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=43200',
    },
  });
}
