"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { QrCode } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";

export default function AssetQRLookupPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params?.token) return;
    api
      .getAssetByQR(params.token)
      .then((asset) => {
        router.replace(`/assets/${asset.id}`);
      })
      .catch((err) => {
        setError(
          err instanceof ApiError
            ? err.message
            : "Asset QR token or code not found."
        );
      });
  }, [params?.token, router]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-[#FFA23A]/40 bg-[#FFA23A]/12 text-[#FFA23A]">
        <QrCode className="h-7 w-7" />
      </div>
      {error ? (
        <div className="max-w-md space-y-4">
          <h1 className="text-xl font-bold text-white">Asset Not Found</h1>
          <p className="text-sm text-neutral-400">{error}</p>
          <Link href="/assets">
            <Button variant="primary">Back to Asset Registry</Button>
          </Link>
        </div>
      ) : (
        <div>
          <h1 className="text-lg font-semibold text-white">
            Resolving QR Identification...
          </h1>
          <p className="mt-1 font-mono text-xs text-neutral-500">
            {params?.token}
          </p>
        </div>
      )}
    </div>
  );
}
