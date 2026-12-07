"use client";

import React, { useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, ExternalLink, Printer } from "lucide-react";
import type { Asset } from "@/types/cmms";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCategory, formatStatus, statusBadgeVariant } from "@/lib/cmms-helpers";

interface QRModalProps {
  asset: Asset | null;
  onClose: () => void;
}

export function QRModal({ asset, onClose }: QRModalProps) {
  const [copied, setCopied] = useState(false);

  if (!asset) return null;

  const qrPath = `/assets/qr/${asset.qr_token}`;
  const fullUrl =
    typeof window !== "undefined" ? `${window.location.origin}${qrPath}` : qrPath;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <Modal
      open={Boolean(asset)}
      onClose={onClose}
      title="Asset QR Identification Tag"
      subtitle="Scan di lapangan untuk langsung membuka profil aset, hour meter, dan riwayat maintenance."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-5">
        <div className="flex flex-col items-center rounded-[20px] border border-white/10 bg-white p-6 text-neutral-950">
          <div className="mb-3 flex w-full items-center justify-between border-b border-neutral-200 pb-2">
            <span className="font-mono text-xs font-bold tracking-wider uppercase text-neutral-900">
              CORE.CMMS TAG
            </span>
            <span className="rounded-full bg-[#FFA23A] px-2.5 py-0.5 font-mono text-xs font-bold text-neutral-950">
              {asset.asset_code}
            </span>
          </div>

          <QRCodeSVG
            value={fullUrl}
            size={196}
            level="M"
            includeMargin
            bgColor="#FFFFFF"
            fgColor="#0A0A0C"
          />

          <p className="mt-3 text-center text-sm font-bold text-neutral-950">
            {asset.name}
          </p>
          <p className="font-mono text-[11px] text-neutral-600">
            S/N: {asset.serial_number || "N/A"} • {asset.location_name || "Unassigned"}
          </p>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-white/8 bg-[#0E0E11] px-3.5 py-2.5 text-xs">
          <span className="text-neutral-400">{formatCategory(asset.category)}</span>
          <Badge variant={statusBadgeVariant(asset.status)}>
            {formatStatus(asset.status)}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="dark" size="sm" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied URL" : "Copy QR URL"}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print Tag
            </Button>
            <Link href={qrPath} onClick={onClose}>
              <Button variant="orange" size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Open Profile
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </Modal>
  );
}
