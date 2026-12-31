import React, { useState } from 'react';
import { Order } from '../../types';
import { getOrderTransferOutcome, parseGudangInfo, parseOrderItems } from '../../services/api';
import { X, Printer, Copy, Check, FileText, ArrowRight } from 'lucide-react';

interface SuratJalanModalProps {
  order: Order | null;
  onClose: () => void;
}

export const SuratJalanModal: React.FC<SuratJalanModalProps> = ({ order, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!order) return null;

  const safeItems = parseOrderItems(order.items);
  const parsedGudang = parseGudangInfo(order.gudangInfo);
  const outcome = getOrderTransferOutcome(order);

  let receiverItems = parsedGudang.items;
  if (!receiverItems && parsedGudang.qty !== undefined) {
    const firstSku = safeItems.length > 0 ? safeItems[0].sku : '-';
    receiverItems = [{ sku: firstSku, qty: parsedGudang.qty, totalQty: parsedGudang.totalQty }];
  }

  const senderPic = order.note ? order.note.split('-')[0].trim() : '-';
  const trueNote =
    order.note && order.note.indexOf('- Catatan:') > -1
      ? order.note.split('- Catatan:')[1].trim()
      : '';

  const totalQtyTf = safeItems.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  const totalQtyTerima =
    outcome === 'pending'
      ? 0
      : safeItems.reduce((acc, it) => {
          if (String(order.status || '').toLowerCase() === 'disimpan') return acc + (Number(it.qty) || 0);
          const matched = receiverItems?.find((r) => r.sku === it.sku);
          return acc + (matched ? Number(matched.qty || 0) : 0);
        }, 0);

  const statusLabel =
    outcome === 'pending'
      ? 'MENUNGGU DITERIMA'
      : outcome === 'discrepancy'
        ? 'DITERIMA (ADA SELISIH)'
        : 'DITERIMA & SESUAI';

  const handleCopySummary = async () => {
    const lines = [
      `*SURAT JALAN TRANSFER BARANG*`,
      `No. TF: ${order.id}`,
      `Tanggal: ${order.date}`,
      `Dari: ${order.customer.phone} (${senderPic})`,
      `Tujuan: ${order.customer.address}`,
      `Status: ${statusLabel}`,
      parsedGudang.name ? `Penerima: ${parsedGudang.name}` : '',
      ``,
      `*Daftar Barang:*`,
      ...safeItems.map((it, i) => {
        const matched = receiverItems?.find((r) => r.sku === it.sku);
        const rQty =
          outcome === 'pending'
            ? '-'
            : String(order.status || '').toLowerCase() === 'disimpan'
              ? it.qty
              : matched
                ? Number(matched.qty || 0)
                : 0;
        const unit = it.unit || 'pcs';
        return `${i + 1}. [${it.sku}] ${it.name} — Kirim: ${it.qty} ${unit}${outcome !== 'pending' ? ` | Terima: ${rQty} ${unit}` : ''}`;
      }),
      ``,
      `Total Qty Kirim: ${totalQtyTf}`,
      outcome !== 'pending' ? `Total Qty Terima: ${totalQtyTerima}` : '',
      trueNote ? `Catatan: ${trueNote}` : ''
    ].filter((l, idx, arr) => l !== '' || (idx > 0 && arr[idx - 1] !== ''));

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = lines.join('\n');
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {}
      document.body.removeChild(el);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-fade-in surat-jalan-modal-backdrop">
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200 surat-jalan-printable">
        {/* Top Action Bar (hidden on print) */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50 no-print">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 leading-tight">Ringkasan Surat Jalan</h3>
              <p className="text-[11px] font-bold text-slate-500">Siap dicetak atau disalin ke WhatsApp tim</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-white border border-slate-200 rounded-xl shadow-2xs hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Document Body */}
        <div className="p-5 sm:p-7 overflow-y-auto custom-scrollbar flex-1 space-y-5 bg-white">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b-2 border-slate-900 pb-4">
            <div>
              <div className="text-[11px] font-black uppercase tracking-widest text-orange-600">
                Gudang Global Mart
              </div>
              <h2 className="text-xl font-black text-slate-900 tracking-tight mt-0.5">
                SURAT JALAN TRANSFER BARANG
              </h2>
              <p className="text-xs font-bold text-slate-500 mt-1">Tanggal: {order.date}</p>
            </div>
            <div className="sm:text-right">
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Nomor Transaksi</div>
              <div className="text-sm font-black font-mono text-blue-700 mt-0.5">{order.id}</div>
              <span
                className={`inline-block mt-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border ${
                  outcome === 'pending'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : outcome === 'discrepancy'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {statusLabel}
              </span>
            </div>
          </div>

          {/* Route & PIC Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pengirim / Asal</div>
              <div className="text-sm font-black text-orange-600 mt-0.5">{order.customer.phone}</div>
              <div className="text-xs font-bold text-slate-700 mt-0.5">PIC: {senderPic}</div>
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1">
                <ArrowRight className="w-3 h-3 text-orange-500" /> Tujuan / Penerima
              </div>
              <div className="text-sm font-black text-blue-700 mt-0.5">{order.customer.address}</div>
              <div className="text-xs font-bold text-slate-700 mt-0.5">
                Penerima: {parsedGudang.name || 'Belum dikonfirmasi'}
              </div>
            </div>
          </div>

          {trueNote && (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-xs text-slate-700">
              <span className="font-black text-amber-800 uppercase text-[10px] tracking-wider block mb-0.5">
                Catatan Pengiriman
              </span>
              {trueNote}
            </div>
          )}

          {/* Items Table */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 text-[10px] font-black uppercase tracking-wider border-b border-slate-200">
                  <th className="py-2.5 px-3 w-8 text-center">No</th>
                  <th className="py-2.5 px-3">SKU & Nama Barang</th>
                  <th className="py-2.5 px-3 text-center">Kirim</th>
                  <th className="py-2.5 px-3 text-center">Terima</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {safeItems.map((it, idx) => {
                  const matched = receiverItems?.find((r) => r.sku === it.sku);
                  const sQty = Number(it.qty || 0);
                  const rQty =
                    outcome === 'pending'
                      ? null
                      : String(order.status || '').toLowerCase() === 'disimpan'
                        ? sQty
                        : matched
                          ? Number(matched.qty || 0)
                          : 0;
                  const diff = rQty === null ? 0 : rQty - sQty;

                  return (
                    <tr key={`${it.sku}-${idx}`}>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-black text-orange-600">{it.sku}</div>
                        <div className="font-bold text-slate-800">{it.name}</div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-black text-slate-800">
                        {sQty} <span className="text-[10px] font-semibold text-slate-400">{it.unit || 'pcs'}</span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-black text-slate-800">
                        {rQty === null ? (
                          <span className="text-slate-400">-</span>
                        ) : (
                          <>
                            {rQty} <span className="text-[10px] font-semibold text-slate-400">{it.unit || 'pcs'}</span>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {rQty === null ? (
                          <span className="text-[10px] font-bold text-amber-600">Menunggu</span>
                        ) : diff === 0 ? (
                          <span className="text-[10px] font-black text-emerald-600">Sesuai</span>
                        ) : (
                          <span className="text-[10px] font-black text-rose-600">
                            Selisih ({diff > 0 ? `+${diff}` : diff})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 text-xs font-black text-slate-800">
                  <td colSpan={2} className="py-2.5 px-3 text-right uppercase text-[10px] tracking-wider text-slate-500">
                    Total ({safeItems.length} SKU)
                  </td>
                  <td className="py-2.5 px-3 text-center">{totalQtyTf}</td>
                  <td className="py-2.5 px-3 text-center">{outcome === 'pending' ? '-' : totalQtyTerima}</td>
                  <td className="py-2.5 px-3 text-center">
                    {outcome === 'pending'
                      ? '-'
                      : totalQtyTerima - totalQtyTf === 0
                        ? 'Pas'
                        : totalQtyTerima - totalQtyTf > 0
                          ? `+${totalQtyTerima - totalQtyTf}`
                          : totalQtyTerima - totalQtyTf}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Signature Box */}
          <div className="grid grid-cols-2 gap-4 pt-3 text-center text-xs">
            <div className="border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-black uppercase text-slate-400">Diserahkan Oleh</div>
              <div className="h-12"></div>
              <div className="font-black text-slate-800 border-t border-slate-200 pt-1.5">
                {senderPic} ({order.customer.phone})
              </div>
            </div>
            <div className="border border-slate-200 rounded-xl p-3">
              <div className="text-[10px] font-black uppercase text-slate-400">Diterima Oleh</div>
              <div className="h-12"></div>
              <div className="font-black text-slate-800 border-t border-slate-200 pt-1.5">
                {parsedGudang.name || `Tim ${order.customer.address}`}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions (hidden on print) */}
        <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-100 flex flex-wrap gap-2.5 no-print">
          <button
            type="button"
            onClick={handleCopySummary}
            className={`flex-1 min-w-[160px] py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer border ${
              copied
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Ringkasan Tersalin!' : 'Salin Teks / WA'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 min-w-[160px] py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Surat Jalan</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="py-3 px-5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
