import React, { useState, useMemo } from 'react';
import { Order, OrderItem, Role, User } from '../types';
import { isUserInGroup, parseGudangInfo } from '../services/api';
import { MessageSquare, RefreshCw, Search, ArrowRight, AlertTriangle, PlusCircle, CheckCircle2, Clock } from 'lucide-react';

interface ChatSectionProps {
  user: User;
  role: Role;
  orders: Order[];
  isLoadingOrders: boolean;
  onRefreshOrders: () => void;
  openChatModal: (orderId: string) => void;
}

export const ChatSection: React.FC<ChatSectionProps> = ({
  user,
  role,
  orders,
  isLoadingOrders,
  onRefreshOrders,
  openChatModal
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [issueFilter, setIssueFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [selectedOrderToReport, setSelectedOrderToReport] = useState('');

  const isServer = role === 'server';

  // All transfers visible to this user (from or to their area, or all for server)
  const visibleTransfers = useMemo(() => {
    let list = orders.filter((o) => o?.customer?.name === 'INTERNAL_TRANSFER');

    if (!isServer) {
      const userArea = String(user.phone || '').toLowerCase();
      const userName = String(user.name || '').toLowerCase();
      list = list.filter((o) => {
        const target = String(o.customer.address).toLowerCase();
        const sender = String(o.customer.phone).toLowerCase();
        const note = String(o.note || '').toLowerCase();
        return (
          isUserInGroup(userArea, target) ||
          isUserInGroup(userArea, sender) ||
          isUserInGroup(userName, target) ||
          isUserInGroup(userName, sender) ||
          (userArea.length >= 3 && note.includes(userArea)) ||
          (userName.length >= 3 && note.includes(userName))
        );
      });
    }

    return [...list].reverse();
  }, [orders, isServer, user]);

  // Orders that already have at least 1 comment
  const allCommentedThreads = useMemo(() => {
    return visibleTransfers
      .map((o) => {
        const parsed = parseGudangInfo(o.gudangInfo);
        const sortedComments = [...parsed.comments].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        return {
          order: o,
          comments: sortedComments,
          chatStatus: parsed.chatStatus === 'resolved' ? ('resolved' as const) : ('open' as const),
          resolvedBy: parsed.chatResolvedBy,
          latestComment: sortedComments.length > 0 ? sortedComments[sortedComments.length - 1] : null
        };
      })
      .filter((item) => item.comments.length > 0)
      .sort((a, b) => (b.latestComment?.timestamp || 0) - (a.latestComment?.timestamp || 0));
  }, [visibleTransfers]);

  const statusCounts = useMemo(() => {
    let open = 0;
    let resolved = 0;
    allCommentedThreads.forEach((t) => {
      if (t.chatStatus === 'resolved') resolved++;
      else open++;
    });
    return { total: allCommentedThreads.length, open, resolved };
  }, [allCommentedThreads]);

  const commentedThreads = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return allCommentedThreads
      .filter((item) => {
        if (statusFilter !== 'all' && item.chatStatus !== statusFilter) return false;
        if (issueFilter) {
          const hasMatchingType = item.comments.some((c) =>
            (c.issueType || '').toLowerCase().includes(issueFilter.toLowerCase())
          );
          if (!hasMatchingType) return false;
        }
        if (q) {
          let safeItems: OrderItem[] = [];
          if (Array.isArray(item.order.items)) safeItems = item.order.items;
          else if (typeof item.order.items === 'string') {
            try {
              safeItems = JSON.parse(item.order.items);
            } catch (e) {}
          }
          const itemsStr = safeItems.map((it) => `${it.sku || ''} ${it.name || ''}`).join(' ');
          const commentsStr = item.comments
            .map((c) => `${c.username} ${c.area} ${c.issueType || ''} ${c.message}`)
            .join(' ');
          const fullStr = `${item.order.id} ${item.order.note || ''} ${item.order.customer.phone} ${item.order.customer.address} ${itemsStr} ${commentsStr}`.toLowerCase();
          if (!fullStr.includes(q)) return false;
        }
        return true;
      });
  }, [allCommentedThreads, statusFilter, searchQuery, issueFilter]);

  const handleOpenSelectedReport = () => {
    if (!selectedOrderToReport) return;
    openChatModal(selectedOrderToReport);
    setSelectedOrderToReport('');
  };

  return (
    <div className="space-y-6">
      {/* Quick Report Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-100 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-2 h-full bg-orange-500"></div>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pl-2">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-orange-500" />
              Chat & Komentar Kesalahan Transfer
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Setiap user dapat melaporkan kesalahan transfer dari bagian Barang Masuk maupun membalas komentar pada tiap transaksi TF.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
            <select
              value={selectedOrderToReport}
              onChange={(e) => setSelectedOrderToReport(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer sm:w-80"
            >
              <option value="">-- Pilih Transaksi TF untuk Komentar --</option>
              {visibleTransfers.slice(0, 80).map((o, idx) => {
                const pic = o.note ? o.note.split('-')[0].trim() : '-';
                return (
                  <option key={`${o.id}-${idx}`} value={o.id}>
                    {o.id} ({o.customer.phone}: {pic} → {o.customer.address})
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              disabled={!selectedOrderToReport}
              onClick={handleOpenSelectedReport}
              className="px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              <PlusCircle className="w-4 h-4" />
              Buka Chat TF
            </button>
          </div>
        </div>
      </div>

      {/* Threads List */}
      <div className="bg-white rounded-3xl p-4 md:p-6 shadow-sm border border-slate-100">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 pb-4 border-b border-slate-100 gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-500" />
            <h3 className="text-base font-black text-slate-900">
              Daftar Diskusi & Komentar TF ({commentedThreads.length})
            </h3>
            <div className="flex items-center gap-1.5 ml-0 sm:ml-2">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black transition-colors cursor-pointer border ${
                  statusFilter === 'all'
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Semua ({statusCounts.total})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('open')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black transition-colors cursor-pointer border flex items-center gap-1 ${
                  statusFilter === 'open'
                    ? 'bg-rose-500 text-white border-rose-500'
                    : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                }`}
              >
                <Clock className="w-3 h-3" />
                Belum Selesai ({statusCounts.open})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('resolved')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-black transition-colors cursor-pointer border flex items-center gap-1 ${
                  statusFilter === 'resolved'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                Selesai ({statusCounts.resolved})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari ID TF, SKU, username, komentar..."
                className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-orange-500 outline-none"
              />
            </div>

            <select
              value={issueFilter}
              onChange={(e) => setIssueFilter(e.target.value)}
              className="px-3 py-2.5 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 outline-none cursor-pointer"
            >
              <option value="">Semua Kategori Komentar</option>
              <option value="Kesalahan Transfer">Kesalahan Transfer Barang Masuk</option>
              <option value="Salah Qty">Salah Qty / Selisih</option>
              <option value="Salah Barang">Salah Barang / SKU</option>
              <option value="Salah Tujuan">Salah Tujuan Area</option>
              <option value="Rusak">Barang Rusak / Kurang</option>
              <option value="Balasan">Balasan / Konfirmasi</option>
            </select>

            <button
              type="button"
              onClick={onRefreshOrders}
              className="text-xs bg-orange-50 text-orange-600 px-4 py-2.5 rounded-xl font-bold hover:bg-orange-100 transition-colors uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {isLoadingOrders && commentedThreads.length === 0 ? (
          <div className="py-16 text-center text-xs font-bold text-slate-400 uppercase tracking-widest animate-pulse">
            Memuat data komentar transfer...
          </div>
        ) : commentedThreads.length === 0 ? (
          <div className="py-14 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 text-slate-400">
            <MessageSquare className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-xs font-bold text-slate-600">Belum ada komentar atau laporan kesalahan TF</p>
            <p className="text-[11px] text-slate-400 mt-1">
              Pilih transaksi TF di atas atau klik tombol Chat pada Riwayat Transfer / Riwayat by SKU untuk mulai berkomentar.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {commentedThreads.map(({ order, comments, chatStatus, resolvedBy, latestComment }, idx) => {
              const senderPic = order.note ? order.note.split('-')[0].trim() : '-';
              let safeItems: OrderItem[] = [];
              if (Array.isArray(order.items)) safeItems = order.items;
              else if (typeof order.items === 'string') {
                try {
                  safeItems = JSON.parse(order.items);
                } catch (e) {}
              }

              return (
                <div
                  key={`${order.id}-${idx}`}
                  onClick={() => openChatModal(order.id)}
                  className="bg-white border border-slate-200 hover:border-orange-300 rounded-2xl p-4 shadow-2xs hover:shadow-md transition-all cursor-pointer"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-blue-600 text-sm">{order.id}</span>
                        <span className="text-xs font-bold text-slate-500">• {order.date}</span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase border ${
                            chatStatus === 'resolved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {chatStatus === 'resolved' ? `Selesai${resolvedBy ? ` (${resolvedBy})` : ''}` : 'Belum Selesai'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs mt-1 font-bold">
                        <span className="text-orange-600">{order.customer.phone}</span>
                        <span className="text-slate-400 font-medium">({senderPic})</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-blue-600">{order.customer.address}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-center">
                      <span className="px-2.5 py-1 bg-orange-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-2xs">
                        <MessageSquare className="w-4 h-4" />
                        {comments.length} Komentar
                      </span>
                    </div>
                  </div>

                  {safeItems.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 my-2.5">
                      {safeItems.slice(0, 4).map((it, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] font-bold bg-slate-50 border border-slate-200 text-slate-600 px-2 py-0.5 rounded-md"
                        >
                          <span className="text-orange-600 font-black">{it.sku}</span> {it.name} ({it.qty})
                        </span>
                      ))}
                      {safeItems.length > 4 && (
                        <span className="text-[10px] font-bold text-slate-400 px-1 py-0.5">
                          +{safeItems.length - 4} item lainnya
                        </span>
                      )}
                    </div>
                  )}

                  {latestComment && (
                    <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-xs text-slate-700 min-w-0">
                        <span className="font-black text-slate-900">{latestComment.username}</span>{' '}
                        <span className="text-[10px] font-bold text-orange-600">({latestComment.area})</span>
                        {latestComment.issueType && (
                          <span className="ml-1.5 text-[9px] font-black uppercase bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded">
                            {latestComment.issueType}
                          </span>
                        )}
                        <p className="text-slate-600 mt-1 line-clamp-2">{latestComment.message}</p>
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 shrink-0 self-end sm:self-center">
                        {latestComment.createdAt}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
