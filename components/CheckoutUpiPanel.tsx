'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Copy, QrCode, Smartphone } from 'lucide-react';
import type { CheckoutUpiPayment } from '@/lib/upiPayment';

export function CheckoutUpiPanel({ payment, loading, disabled, utr, inputId, onGenerate, onUtrChange, onCopy }: {
  payment: CheckoutUpiPayment | null;
  loading: boolean;
  disabled: boolean;
  utr: string;
  inputId: string;
  onGenerate: () => void;
  onUtrChange: (value: string) => void;
  onCopy: (value: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!payment) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [payment]);

  const remaining = payment ? Math.max(0, Math.ceil((payment.expiresAt - now) / 1000)) : 0;
  const expiry = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;

  return (
    <section aria-label="Lapiez Pay" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-extrabold text-slate-900">Lapiez Pay</h4>
        {payment && <span className="text-xs font-mono text-slate-600">#{payment.orderId}</span>}
      </div>
      {payment && remaining > 0 ? (
        <div className="my-4 flex flex-col items-center gap-4 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-start">
          <Image src={payment.qrCode} alt="Scan this QR code to pay with UPI" width={180} height={180} unoptimized className="rounded-lg border border-slate-200 bg-white" />
          <div className="w-full space-y-2 text-center sm:text-left">
            <p className="text-xl font-extrabold text-slate-900">
              {payment.amount.toLocaleString('en-IN', { style: 'currency', currency: 'INR' })}
            </p>
            <p className="text-xs text-slate-600">Scan the QR or open a UPI app on this device.</p>
            <p className="text-xs tabular-nums text-slate-600">QR expires in {expiry}</p>
            <a href={payment.upiUri} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#1A56DB] px-3 text-xs font-bold text-white hover:bg-blue-800">
              <Smartphone className="size-4" aria-hidden="true" /> Pay by any UPI app
            </a>
            <button type="button" onClick={() => onCopy(payment.upiId)} className="mx-auto flex min-h-9 items-center gap-1.5 break-all text-xs font-semibold text-slate-700 hover:text-blue-700 sm:mx-0" aria-label={`Copy UPI ID ${payment.upiId}`}>
              <Copy className="size-3.5 shrink-0" aria-hidden="true" /> {payment.upiId}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {payment && <p role="status" className="text-xs text-slate-600">QR expired. If you already paid, enter your UTR below.</p>}
          {disabled && <p className="text-xs text-slate-600">Complete staff verification to generate the QR.</p>}
          {(!payment || !utr.trim()) && (
            <button type="button" disabled={loading || disabled} onClick={onGenerate} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1A56DB] px-3 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50">
              <QrCode className="size-4" aria-hidden="true" /> {loading ? 'Preparing QR…' : payment ? 'Generate new QR if unpaid' : 'Generate UPI QR'}
            </button>
          )}
        </div>
      )}
      {payment && (
        <div className="mt-4 space-y-1.5">
          <label htmlFor={inputId} className="block text-xs font-bold text-slate-900">UPI transaction reference (UTR)</label>
          <input id={inputId} type="text" autoComplete="off" spellCheck={false} maxLength={40} required value={utr} onChange={(event) => onUtrChange(event.target.value.replace(/\s+/g, ''))} className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base font-mono text-slate-900 focus:border-blue-600 focus:outline-none" />
          <p className="text-xs text-slate-600">Enter the reference from your UPI app. We’ll confirm the payment after checking our bank records.</p>
        </div>
      )}
    </section>
  );
}
