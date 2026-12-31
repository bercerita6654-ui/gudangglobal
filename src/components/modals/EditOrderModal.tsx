import React, { useState, useEffect } from 'react';
import { User, Order, OrderItem, Role, LaporanUrlItem, TransferPhotoItem } from '../../types';
import { fetchGAS, resizeImageFile, parseLaporanUrls, getDriveId } from '../../services/api';
import { X, Camera } from 'lucide-react';

interface EditOrderModalProps {
  orderId: string | null;
  orders: Order[];
  user: User;
  role?: Role;
  onClose: () => void;
  onSuccess: () => void;
  openImageZoom?: (src: string, driveId?: string) => void;
  showAlert: (type: 'success' | 'warning', title: string, message: string) => void;
}

export const EditOrderModal: React.FC<EditOrderModalProps> = ({
  orderId,
  orders,
  user,
  role = 'gudang',
  onClose,
  onSuccess,
  openImageZoom,
  showAlert
}) => {
  const [order, setOrder] = useState<Order | null>(null);
  const [status, setStatus] = useState('Sedang Dikirim');
  const [note, setNote] = useState('');
  const [items, setItems] = useState<OrderItem[]>([]);
  const [existingProofs, setExistingProofs] = useState<LaporanUrlItem[]>([]);
  const [newPhotos, setNewPhotos] = useState<TransferPhotoItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (orderId) {
      const o = orders.find((ord) => ord.id === orderId);
      if (o) {
        setOrder(o);
        setStatus(o.status || 'Sedang Dikirim');

        let trueNote = '';
        if (o.note) {
          if (o.note.indexOf('- Catatan:') > -1) {
            trueNote = o.note.split('- Catatan:')[1].trim();
          } else if (o.note.indexOf('-') > -1) {
            trueNote = o.note.split('-').slice(1).join('-').trim();
          }
        }
        setNote(trueNote);

        let safeItems: OrderItem[] = [];
        if (Array.isArray(o.items)) safeItems = o.items;
        else if (typeof o.items === 'string') {
          try {
            safeItems = JSON.parse(o.items);
          } catch (e) {}
        }
        setItems(safeItems);
        setExistingProofs(parseLaporanUrls(o.laporanUrl));
        setNewPhotos((prev) => {
          prev.forEach((p) => URL.revokeObjectURL(p.preview));
          return [];
        });
      }
    } else {
      setNewPhotos((prev) => {
        prev.forEach((p) => URL.revokeObjectURL(p.preview));
        return [];
      });
    }
  }, [orderId, orders]);

  if (!orderId || !order) return null;

  const handleQtyChange = (index: number, newQty: number) => {
    setItems((prev) => {
      const up = [...prev];
      up[index] = { ...up[index], qty: newQty, totalQty: newQty };
      return up;
    });
  };

  const handleSubmit = async () => {
    if (order && user) {
      const isServer = role === 'server';
      const currentUserName = (user.name || '').toLowerCase().trim();
      const orderNote = (order.note || '').toLowerCase().trim();

      let isOwner = isServer;

      if (!isServer && currentUserName && currentUserName.length >= 2) {
        if (orderNote.includes(currentUserName)) {
          isOwner = true;
        }
      }

      if (!isOwner) {
        showAlert(
          'warning',
          'Akses Ditolak',
          'akun anda tidak bisa merubah data akun lain, anda hanya bisa mengubah akun input anda sendiri'
        );
        onClose();
        return;
      }
    }

    setIsSaving(true);
    try {
      const updatedProofs = [...existingProofs];

      for (let i = 0; i < newPhotos.length; i++) {
        const file = newPhotos[i].file;
        try {
          const { mimeType, base64 } = await resizeImageFile(file, 600);
          const upRes = await fetchGAS({
            action: 'upload_image',
            filename: `TF_Edit_${Date.now()}_${i}.png`,
            mimeType,
            base64,
            data: base64,
            file: base64
          });

          if (upRes) {
            const returnedUrl =
              upRes.url ||
              upRes.fileUrl ||
              upRes.link ||
              upRes.webViewLink ||
              upRes.webContentLink ||
              upRes.data?.url ||
              upRes.data?.fileUrl ||
              (typeof upRes.data === 'string' ? upRes.data : null);
            const returnedDriveId =
              upRes.driveId ||
              upRes.id ||
              upRes.fileId ||
              upRes.data?.driveId ||
              upRes.data?.id ||
              upRes.data?.fileId ||
              (returnedUrl ? getDriveId(returnedUrl) : null);
            const finalUrl =
              returnedUrl && !String(returnedUrl).includes('upload_success')
                ? returnedUrl
                : returnedDriveId
                  ? `https://drive.google.com/file/d/${returnedDriveId}/view`
                  : null;
            if (finalUrl) {
              updatedProofs.push({ area: user.phone, uploader: user.name, url: finalUrl });
            }
          }
        } catch (e) {
          console.error('Error uploading photo in EditOrderModal:', e);
        }
      }

      const senderName = order.note ? order.note.split('-')[0].trim() : user ? user.name : 'Gudang';
      const finalNote = senderName + (note ? ' - Catatan: ' + note : '');

      const res = await fetchGAS({
        action: 'update_order',
        id: order.id,
        date: order.date,
        customer: typeof order.customer === 'string' ? order.customer : JSON.stringify(order.customer),
        items: JSON.stringify(items),
        totalAmount: order.totalAmount || 0,
        status,
        note: finalNote,
        gudangInfo: order.gudangInfo || '',
        laporanUrl: updatedProofs.length > 0 ? JSON.stringify(updatedProofs) : ''
      });

      if (res && (res.status === 'success' || res.result === 'success')) {
        showAlert('success', 'Berhasil', 'Transaksi berhasil diperbarui.');
        onClose();
        onSuccess();
      } else {
        showAlert('warning', 'Gagal', 'Respon server: ' + JSON.stringify(res));
      }
    } catch (err: any) {
      showAlert('warning', 'Error', 'Gagal menghubungi server. ' + (err.message || ''));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white rounded-3xl w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <div>
            <h3 className="text-lg font-black text-slate-900 tracking-tight">Edit Transaksi</h3>
            <p className="text-xs font-bold text-blue-600 mt-0.5">{order.id}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 bg-white border border-slate-200 rounded-full shadow-sm hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4">
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
              Status Pengiriman
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="Sedang Dikirim">Sedang Dikirim</option>
              <option value="Diterima">Diterima</option>
              <option value="Selesai">Selesai</option>
              <option value="Disimpan">Disimpan</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
              Catatan / Keterangan
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5 border-b border-slate-100 pb-1">
              Edit Jumlah Barang (Qty TF)
            </label>
            <div className="mt-2 space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="flex justify-between items-center bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div className="text-[11px] font-bold text-slate-700 truncate pr-2 flex-1">
                    {it.sku || '-'} : {it.name || ''}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[9px] text-slate-500 font-black uppercase tracking-widest">Qty TF</label>
                    <input
                      type="number"
                      value={it.qty}
                      onChange={(e) => handleQtyChange(idx, parseInt(e.target.value) || 0)}
                      className="w-16 px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-black text-center outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2 border-b border-slate-100 pb-1">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">
                Foto TF (Opsional)
              </label>
              <label className="px-2.5 py-1 bg-orange-50 hover:bg-orange-100 text-orange-600 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer transition-colors">
                <Camera className="w-3.5 h-3.5" />
                <span>+ Tambah Foto</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    const valid: TransferPhotoItem[] = [];
                    let oversized = false;
                    files.forEach((f) => {
                      if (f.size > 2 * 1024 * 1024) oversized = true;
                      else valid.push({ file: f, preview: URL.createObjectURL(f) });
                    });
                    if (oversized) {
                      showAlert('warning', 'File Terlalu Besar', 'Maksimal ukuran tiap foto adalah 2MB.');
                    }
                    if (valid.length > 0) setNewPhotos((prev) => [...prev, ...valid]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {(existingProofs.length > 0 || newPhotos.length > 0) ? (
              <div className="flex flex-wrap gap-2">
                {existingProofs.map((u, idx) => {
                  const driveId = getDriveId(u.url);
                  const displayUrl = driveId ? `https://lh3.googleusercontent.com/d/${driveId}` : u.url;
                  return (
                    <div key={`ex-${idx}`} className="relative w-14 h-14 rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
                      <img
                        src={displayUrl}
                        alt={`Foto ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (driveId && !target.dataset.retry) {
                            target.dataset.retry = '1';
                            target.src = `https://drive.google.com/thumbnail?id=${driveId}&sz=w300`;
                          } else if (driveId && target.dataset.retry === '1') {
                            target.dataset.retry = '2';
                            target.src = `https://drive.google.com/uc?export=view&id=${driveId}`;
                          } else {
                            target.src = 'https://placehold.co/100x100/f8fafc/ef4444?text=Foto';
                          }
                        }}
                        onClick={() => openImageZoom && openImageZoom(displayUrl, driveId || undefined)}
                        className="w-full h-full object-cover cursor-zoom-in"
                      />
                      <button
                        type="button"
                        onClick={() => setExistingProofs((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-0 right-0 bg-rose-600 text-white rounded-bl-lg p-0.5 hover:bg-rose-700 cursor-pointer"
                        title="Hapus foto"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
                {newPhotos.map((p, idx) => (
                  <div key={`new-${idx}`} className="relative w-14 h-14 rounded-xl border-2 border-orange-300 overflow-hidden bg-slate-100">
                    <img
                      src={p.preview}
                      alt={`Foto Baru ${idx + 1}`}
                      onClick={() => openImageZoom && openImageZoom(p.preview)}
                      className="w-full h-full object-cover cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(p.preview);
                        setNewPhotos((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="absolute top-0 right-0 bg-rose-600 text-white rounded-bl-lg p-0.5 hover:bg-rose-700 cursor-pointer"
                      title="Hapus foto"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400 italic">Belum ada foto dilampirkan (opsional).</p>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50 flex gap-2">
          <button
            onClick={onClose}
            className="w-1/3 bg-white text-slate-600 border border-slate-200 font-bold py-3 rounded-xl text-xs hover:bg-slate-50 transition-colors uppercase cursor-pointer"
          >
            Batal
          </button>
          <button
            disabled={isSaving}
            onClick={handleSubmit}
            className="w-2/3 bg-blue-600 text-white font-bold py-3 rounded-xl text-xs hover:bg-blue-700 shadow-md transition-colors uppercase tracking-widest cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed flex justify-center items-center gap-2"
          >
            <span>{isSaving ? 'MENYIMPAN...' : 'SIMPAN PERUBAHAN'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
