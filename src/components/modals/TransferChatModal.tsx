import React, { useState, useEffect, useRef } from 'react';
import { Order, OrderItem, Role, TransferComment, User, ChatResolutionStatus } from '../../types';
import { parseGudangInfo, serializeGudangInfo, fetchGAS, API_URL } from '../../services/api';
import { X, Send, MessageSquare, RefreshCw, Trash2, ArrowRight, AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';

interface TransferChatModalProps {
  orderId: string | null;
  orders: Order[];
  user: User;
  role: Role;
  onClose: () => void;
  onOrderUpdated: (updatedOrder: Order) => void;
  onRefreshOrders: () => void;
  showAlert: (type: 'success' | 'warning', title: string, message: string) => void;
}

const ISSUE_TYPES = [
  'Kesalahan Transfer Barang Masuk',
  'Salah Qty / Selisih',
  'Salah Barang / SKU',
  'Salah Tujuan Area',
  'Barang Rusak / Kurang',
  'Balasan / Konfirmasi'
];

export const TransferChatModal: React.FC<TransferChatModalProps> = ({
  orderId,
  orders,
  user,
  role,
  onClose,
  onOrderUpdated,
  onRefreshOrders,
  showAlert
}) => {
  const order = orderId ? orders.find((o) => String(o.id) === String(orderId)) || null : null;

  const isBarangMasukUser =
    String(user.phone || '').toLowerCase().includes('masuk') ||
    String(user.phone || '').toLowerCase().includes('data');

  const [message, setMessage] = useState('');
  const [issueType, setIssueType] = useState(
    isBarangMasukUser ? 'Balasan / Konfirmasi' : 'Kesalahan Transfer Barang Masuk'
  );
  const [isSending, setIsSending] = useState(false);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const parsedInfo = parseGudangInfo(order?.gudangInfo);
  const comments = [...parsedInfo.comments].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  const chatStatus: ChatResolutionStatus = parsedInfo.chatStatus === 'resolved' ? 'resolved' : 'open';

  useEffect(() => {
    if (orderId) {
      setIssueType(isBarangMasukUser ? 'Balasan / Konfirmasi' : 'Kesalahan Transfer Barang Masuk');
      setMessage('');
    }
  }, [orderId, isBarangMasukUser]);

  useEffect(() => {
    if (orderId && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [orderId, comments.length]);

  // Background refresh every 15s while modal is open
  useEffect(() => {
    if (!orderId) return;
    const timer = setInterval(() => {
      onRefreshOrders();
    }, 15000);
    return () => clearInterval(timer);
  }, [orderId, onRefreshOrders]);

  if (!orderId || !order) return null;

  let safeItems: OrderItem[] = [];
  if (Array.isArray(order.items)) safeItems = order.items;
  else if (typeof order.items === 'string') {
    try {
      safeItems = JSON.parse(order.items);
    } catch (e) {}
  }

  const senderPic = order.note ? order.note.split('-')[0].trim() : '-';

  const saveGudangStateToServer = async (
    updater: (latestParsed: ReturnType<typeof parseGudangInfo>) => ReturnType<typeof parseGudangInfo>
  ) => {
    // Fetch latest order snapshot from server first to avoid overwriting concurrent comments
    let latestOrder = order;
    try {
      const res = await fetch(API_URL);
      const data = await res.json();
      if (Array.isArray(data)) {
        const found = data.find((o: Order) => String(o.id) === String(order.id));
        if (found) latestOrder = found;
      }
    } catch (e) {
      console.warn('Could not fetch latest order snapshot before saving comment:', e);
    }

    const latestParsed = parseGudangInfo(latestOrder.gudangInfo);
    const nextParsed = updater(latestParsed);
    const updatedGudangInfo = serializeGudangInfo(nextParsed);

    await fetchGAS({
      action: 'update_order',
      id: latestOrder.id,
      date: latestOrder.date,
      customer: typeof latestOrder.customer === 'string' ? latestOrder.customer : JSON.stringify(latestOrder.customer),
      items: typeof latestOrder.items === 'string' ? latestOrder.items : JSON.stringify(latestOrder.items),
      totalAmount: latestOrder.totalAmount || 0,
      status: latestOrder.status,
      note: latestOrder.note || '',
      gudangInfo: updatedGudangInfo,
      laporanUrl: latestOrder.laporanUrl || ''
    });

    onOrderUpdated({
      ...latestOrder,
      gudangInfo: updatedGudangInfo
    });
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || isSending) return;

    const newComment: TransferComment = {
      id: `CMT-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      username: user.name || 'User',
      area: user.phone || 'Gudang',
      role,
      issueType,
      message: trimmed,
      createdAt: new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }),
      timestamp: Date.now()
    };

    const shouldReopen = chatStatus === 'resolved' && !issueType.includes('Balasan');
    const nextStatus: ChatResolutionStatus = shouldReopen ? 'open' : chatStatus;

    // Optimistic local update
    const optimisticGudangInfo = serializeGudangInfo({
      ...parsedInfo,
      comments: [...parsedInfo.comments, newComment],
      chatStatus: nextStatus
    });
    onOrderUpdated({
      ...order,
      gudangInfo: optimisticGudangInfo
    });
    setMessage('');
    setIsSending(true);

    try {
      await saveGudangStateToServer((latest) => {
        const nextComments = latest.comments.some((c) => c.id === newComment.id)
          ? latest.comments
          : [...latest.comments, newComment];
        const reopen = latest.chatStatus === 'resolved' && !issueType.includes('Balasan');
        return {
          ...latest,
          comments: nextComments,
          chatStatus: reopen ? 'open' : latest.chatStatus
        };
      });
      onRefreshOrders();
    } catch (err: any) {
      showAlert('warning', 'Gagal Mengirim Komentar', 'Terjadi kesalahan saat menyimpan komentar: ' + (err.message || ''));
    } finally {
      setIsSending(false);
    }
  };

  const handleToggleResolutionStatus = async () => {
    if (isTogglingStatus) return;
    const nextStatus: ChatResolutionStatus = chatStatus === 'resolved' ? 'open' : 'resolved';
    const resolvedAt = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const optimisticGudangInfo = serializeGudangInfo({
      ...parsedInfo,
      chatStatus: nextStatus,
      chatResolvedBy: nextStatus === 'resolved' ? user.name || 'User' : undefined,
      chatResolvedAt: nextStatus === 'resolved' ? resolvedAt : undefined
    });
    onOrderUpdated({
      ...order,
      gudangInfo: optimisticGudangInfo
    });

    setIsTogglingStatus(true);
    try {
      await saveGudangStateToServer((latest) => ({
        ...latest,
        chatStatus: nextStatus,
        chatResolvedBy: nextStatus === 'resolved' ? user.name || 'User' : undefined,
        chatResolvedAt: nextStatus === 'resolved' ? resolvedAt : undefined
      }));
      onRefreshOrders();
    } catch (err: any) {
      showAlert('warning', 'Gagal Mengubah Status', 'Gagal menyimpan status penyelesaian: ' + (err.message || ''));
    } finally {
      setIsTogglingStatus(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const target = comments.find((c) => c.id === commentId);
    if (!target) return;

    const isOwner =
      role === 'server' ||
      target.username.toLowerCase().trim() === (user.name || '').toLowerCase().trim();
    if (!isOwner) {
      showAlert('warning', 'Akses Ditolak', 'Anda hanya dapat menghapus komentar yang Anda kirim sendiri.');
      return;
    }

    const optimisticGudangInfo = serializeGudangInfo({
      ...parsedInfo,
      comments: parsedInfo.comments.filter((c) => c.id !== commentId)
    });
    onOrderUpdated({
      ...order,
      gudangInfo: optimisticGudangInfo
    });

    try {
      await saveGudangStateToServer((latest) => ({
        ...latest,
        comments: latest.comments.filter((c) => c.id !== commentId)
      }));
      onRefreshOrders();
    } catch (err: any) {
      showAlert('warning', 'Gagal Menghapus', 'Gagal menghapus komentar: ' + (err.message || ''));
    }
  };

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await onRefreshOrders();
    } finally {
      setTimeout(() => setIsSyncing(false), 400);
    }
  };

  const getIssueBadgeClass = (type?: string) => {
    if (!type) return 'bg-slate-100 text-slate-600 border-slate-200';
    if (type.includes('Balasan')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (type.includes('Qty') || type.includes('Rusak')) return 'bg-rose-50 text-rose-700 border-rose-200';
    if (type.includes('Salah')) return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-orange-50 text-orange-700 border-orange-200';
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-3xl w-full max-w-2xl h-[88vh] max-h-[760px] overflow-hidden flex flex-col shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50 shrink-0">
          <div className="flex justify-between items-start gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
                  <span>Chat / Komentar Transfer</span>
                  <span className="text-xs font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100">
                    #{order.id}
                  </span>
                  {comments.length > 0 && (
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-lg border ${
                        chatStatus === 'resolved'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {chatStatus === 'resolved' ? 'Selesai' : 'Belum Selesai'}
                    </span>
                  )}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 mt-1 font-medium">
                  <span className="font-bold text-orange-600">{order.customer.phone}</span>
                  <span className="text-slate-400">({senderPic})</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-bold text-blue-600">{order.customer.address}</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-[11px] text-slate-400">{order.date}</span>
                </div>
                {chatStatus === 'resolved' && parsedInfo.chatResolvedBy && (
                  <p className="text-[11px] text-emerald-700 font-bold mt-1">
                    Ditandai selesai oleh {parsedInfo.chatResolvedBy}
                    {parsedInfo.chatResolvedAt ? ` (${parsedInfo.chatResolvedAt})` : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {comments.length > 0 && (
                <button
                  type="button"
                  disabled={isTogglingStatus}
                  onClick={handleToggleResolutionStatus}
                  className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors cursor-pointer border shadow-2xs disabled:opacity-50 ${
                    chatStatus === 'resolved'
                      ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                      : 'bg-emerald-500 text-white border-emerald-500 hover:bg-emerald-600'
                  }`}
                  title={chatStatus === 'resolved' ? 'Buka kembali status masalah' : 'Tandai masalah sudah selesai'}
                >
                  {chatStatus === 'resolved' ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Buka Kembali</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Tandai Selesai</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleManualSync}
                title="Muat ulang chat terbaru"
                className="p-2 bg-white border border-slate-200 rounded-xl shadow-2xs hover:bg-blue-50 hover:text-blue-600 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-blue-600' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 bg-white border border-slate-200 rounded-xl shadow-2xs hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {safeItems.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex flex-wrap gap-1.5 max-h-16 overflow-y-auto custom-scrollbar">
              {safeItems.map((it, idx) => (
                <span
                  key={idx}
                  className="text-[10px] font-bold bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md"
                >
                  <span className="text-orange-600 font-black">{it.sku}</span> • {it.name} ({it.qty} {it.unit || 'pcs'})
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-3 bg-slate-50/50">
          {comments.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
              <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-400 flex items-center justify-center mb-3 border border-orange-100">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <p className="text-sm font-bold text-slate-700">Belum ada komentar atau laporan kesalahan TF</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm leading-relaxed">
                Jika ada kesalahan transfer oleh bagian Barang Masuk (salah qty, salah SKU, salah tujuan, atau barang rusak), tulis komentar di bawah atas nama username Anda.
              </p>
            </div>
          ) : (
            comments.map((c) => {
              const isMe = c.username.toLowerCase().trim() === (user.name || '').toLowerCase().trim();
              const canDelete = role === 'server' || isMe;
              const isSenderBM =
                c.area.toLowerCase().includes('masuk') || c.area.toLowerCase().includes('data');

              return (
                <div key={c.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-3.5 shadow-2xs border ${
                      isMe
                        ? 'bg-blue-600 text-white border-blue-600 rounded-br-sm'
                        : 'bg-white text-slate-800 border-slate-200 rounded-bl-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-1.5 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-xs font-black ${isMe ? 'text-white' : 'text-slate-900'}`}>
                          {c.username}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            isMe
                              ? 'bg-blue-500/80 text-blue-50'
                              : isSenderBM
                                ? 'bg-orange-50 text-orange-700 border border-orange-200'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {c.area}
                        </span>
                        {c.issueType && (
                          <span
                            className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                              isMe ? 'bg-white/15 text-white border-white/25' : getIssueBadgeClass(c.issueType)
                            }`}
                          >
                            {c.issueType}
                          </span>
                        )}
                      </div>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(c.id)}
                          title="Hapus komentar"
                          className={`p-1 rounded-md transition-colors cursor-pointer ${
                            isMe
                              ? 'text-blue-100 hover:text-white hover:bg-blue-500'
                              : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className={`text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${isMe ? 'text-white' : 'text-slate-700'}`}>
                      {c.message}
                    </p>

                    <div className={`text-[10px] mt-1.5 text-right font-medium ${isMe ? 'text-blue-100' : 'text-slate-400'}`}>
                      {c.createdAt}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="p-4 border-t border-slate-100 bg-white shrink-0 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-[11px] font-bold text-slate-500">
              Mengirim sebagai:{' '}
              <span className="text-slate-800 font-black">{user.name}</span>{' '}
              <span className="text-orange-600 font-bold">({user.phone})</span>
            </div>
            <select
              value={issueType}
              onChange={(e) => setIssueType(e.target.value)}
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer"
            >
              {ISSUE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2 items-end">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={2}
              placeholder="Tulis komentar / laporkan kesalahan transfer bagian Barang Masuk..."
              className="flex-1 px-3.5 py-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-2xl text-xs sm:text-sm font-medium text-slate-800 outline-none focus:ring-2 focus:ring-orange-500 resize-none"
            />
            <button
              type="submit"
              disabled={isSending || !message.trim()}
              className="px-4 sm:px-5 py-3 bg-slate-900 hover:bg-orange-500 text-white rounded-2xl font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 h-[46px]"
            >
              <Send className="w-4 h-4" />
              <span>{isSending ? 'Kirim...' : 'Kirim'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
