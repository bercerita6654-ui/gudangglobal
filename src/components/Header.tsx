import React, { useState, useEffect, useRef, useMemo } from 'react';
import { User, Role, Order } from '../types';
import { isUserInGroup, parseGudangInfo } from '../services/api';
import {
  isNotificationSoundEnabled,
  setNotificationSoundEnabled,
  getCustomNotificationAudio,
  setCustomNotificationAudio,
  playNotificationSound,
  unlockNotificationAudio
} from '../services/notificationSound';
import { Box, Bell, Info, MessageSquare, Volume2, VolumeX, Play, Upload, RotateCcw } from 'lucide-react';

interface HeaderProps {
  user: User;
  role: Role;
  activeView: string;
  setActiveView: (view: string) => void;
  orders: Order[];
  onLogout: () => void;
  onSelectOrderFromNotif: (orderId: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  role,
  activeView,
  setActiveView,
  orders,
  onLogout,
  onSelectOrderFromNotif
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [soundMenuOpen, setSoundMenuOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [hasCustomIncoming, setHasCustomIncoming] = useState(() => Boolean(getCustomNotificationAudio('incoming')));
  const [hasCustomReceived, setHasCustomReceived] = useState(() => Boolean(getCustomNotificationAudio('received')));
  const [hasCustomChat, setHasCustomChat] = useState(() => Boolean(getCustomNotificationAudio('chat')));
  const dropdownRef = useRef<HTMLDivElement>(null);
  const soundDropdownRef = useRef<HTMLDivElement>(null);

  const isServer = role === 'server';
  const myArea = String(user.phone).toLowerCase();

  const { totalChatCount, openChatThreadsCount } = useMemo(() => {
    let commentsCount = 0;
    let openThreads = 0;
    const userArea = String(user.phone || '').toLowerCase();
    const userName = String(user.name || '').toLowerCase();
    orders.forEach((o) => {
      if (!o || o.customer?.name !== 'INTERNAL_TRANSFER') return;
      if (!isServer) {
        const target = String(o.customer.address || '').toLowerCase();
        const sender = String(o.customer.phone || '').toLowerCase();
        const note = String(o.note || '').toLowerCase();
        const visible =
          isUserInGroup(userArea, target) ||
          isUserInGroup(userArea, sender) ||
          isUserInGroup(userName, target) ||
          isUserInGroup(userName, sender) ||
          (userArea.length >= 3 && note.includes(userArea)) ||
          (userName.length >= 3 && note.includes(userName));
        if (!visible) return;
      }
      const parsed = parseGudangInfo(o.gudangInfo);
      if (parsed.comments.length > 0) {
        commentsCount += parsed.comments.length;
        if (parsed.chatStatus !== 'resolved') {
          openThreads++;
        }
      }
    });
    return { totalChatCount: commentsCount, openChatThreadsCount: openThreads };
  }, [orders, isServer, user]);

  // Find incoming transfers for user's area
  const pendingTransfers: Order[] = [];
  if (!isServer && user) {
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (!o || !o.customer || o.customer.name !== 'INTERNAL_TRANSFER') continue;

      const status = o.status ? o.status.trim().toLowerCase() : '';
      if (status === 'diterima' || status === 'selesai' || status === 'disimpan') continue;

      const target = String(o.customer.address).toLowerCase();
      if (isUserInGroup(myArea, target)) {
        pendingTransfers.push(o);
      }
    }
  }

  const notifCount = pendingTransfers.length;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
      if (soundDropdownRef.current && !soundDropdownRef.current.contains(event.target as Node)) {
        setSoundMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleToggleSound = () => {
    unlockNotificationAudio();
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
  };

  const handleUploadCustomAudio = (type: 'incoming' | 'received' | 'chat', file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomNotificationAudio(type, reader.result);
        if (type === 'incoming') setHasCustomIncoming(true);
        else if (type === 'received') setHasCustomReceived(true);
        else setHasCustomChat(true);
        playNotificationSound(type, true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResetCustomAudio = (type: 'incoming' | 'received' | 'chat') => {
    setCustomNotificationAudio(type, null);
    if (type === 'incoming') setHasCustomIncoming(false);
    else if (type === 'received') setHasCustomReceived(false);
    else setHasCustomChat(false);
  };

  const handleNotifClick = (orderId: string) => {
    setNotifOpen(false);
    onSelectOrderFromNotif(orderId);
  };

  return (
    <header className="mb-8 bg-white p-5 rounded-3xl shadow-sm border border-slate-100 sticky top-4 z-40">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="flex-1">
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2 tracking-tight">
            <Box className="w-8 h-8 text-orange-500" />
            GUDANG GLOBAL MART
          </h1>
          <p className="text-xs text-slate-500 mt-1 font-medium bg-slate-100 inline-block px-2.5 py-1 rounded-md">
            {role === 'gudang' ? (
              <span className="font-bold text-slate-700">
                Area / Posisi: {user.phone && user.phone !== user.name ? `${user.phone} (${user.name})` : user.phone || user.name}
              </span>
            ) : (
              <span className="font-bold text-slate-700">
                Akses: Super Admin ({user.phone || user.name})
              </span>
            )}
          </p>
        </div>

        {/* Nav Buttons & Notifications */}
        <div className="flex items-center w-full lg:w-auto justify-between lg:justify-end border-t border-slate-50 lg:border-t-0 pt-3 lg:pt-0 mt-3 lg:mt-0">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide flex-1">
            <button
              onClick={() => setActiveView('katalog')}
              className={`whitespace-nowrap px-4 py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                activeView === 'katalog' ? 'bg-blue-600 text-white shadow-md' : 'bg-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              Katalog & Transfer
            </button>

            <button
              onClick={() => setActiveView('gudang')}
              className={`whitespace-nowrap px-4 py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                activeView === 'gudang' ? 'bg-blue-600 text-white shadow-md' : 'bg-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              Riwayat Transfer
            </button>

            <button
              onClick={() => setActiveView('riwayat-sku')}
              className={`whitespace-nowrap px-4 py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                activeView === 'riwayat-sku' ? 'bg-blue-600 text-white shadow-md' : 'bg-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              Riwayat by SKU
            </button>

            <button
              onClick={() => setActiveView('chat-kesalahan')}
              className={`whitespace-nowrap px-4 py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-2 ${
                activeView === 'chat-kesalahan'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200'
              }`}
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>Chat Kesalahan</span>
              {(openChatThreadsCount > 0 || totalChatCount > 0) && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                    activeView === 'chat-kesalahan'
                      ? 'bg-white text-orange-600'
                      : openChatThreadsCount > 0
                        ? 'bg-rose-500 text-white'
                        : 'bg-emerald-500 text-white'
                  }`}
                  title={openChatThreadsCount > 0 ? `${openChatThreadsCount} diskusi belum selesai` : 'Semua diskusi selesai'}
                >
                  {openChatThreadsCount > 0 ? openChatThreadsCount : totalChatCount}
                </span>
              )}
            </button>

            {role === 'server' && (
              <button
                onClick={() => setActiveView('upload-gambar')}
                className={`whitespace-nowrap px-4 py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider transition-colors ${
                  activeView === 'upload-gambar' ? 'bg-blue-600 text-white shadow-md' : 'bg-transparent text-slate-600 hover:bg-slate-50'
                }`}
              >
                Upload Gambar Server
              </button>
            )}
          </div>

          {/* Chat, Notifikasi, Suara & Keluar */}
          <div className="flex items-center gap-2 border-l border-slate-200 pl-3 ml-2 shrink-0">
            {/* Quick-access Chat Button */}
            <button
              type="button"
              onClick={() => setActiveView('chat-kesalahan')}
              title="Buka Chat Kesalahan Transfer"
              className={`relative p-2.5 rounded-xl transition-colors cursor-pointer border ${
                activeView === 'chat-kesalahan'
                  ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                  : 'bg-orange-50 text-orange-600 border-orange-200 hover:bg-orange-100'
              }`}
            >
              <MessageSquare className="w-5 h-5" />
              {(openChatThreadsCount > 0 || totalChatCount > 0) && (
                <span
                  className={`absolute -top-1.5 -right-1.5 text-white text-[10px] font-black min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full shadow-sm border-2 border-white ${
                    openChatThreadsCount > 0 ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                >
                  {openChatThreadsCount > 0 ? openChatThreadsCount : totalChatCount}
                </span>
              )}
            </button>

            {/* Sound Notification Control */}
            <div className="relative" ref={soundDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  unlockNotificationAudio();
                  setSoundMenuOpen(!soundMenuOpen);
                }}
                title={soundEnabled ? 'Pengaturan Suara Notifikasi (Aktif)' : 'Suara Notifikasi Nonaktif'}
                className={`relative p-2.5 rounded-xl transition-colors cursor-pointer ${
                  soundEnabled
                    ? 'bg-orange-50 text-orange-600 hover:bg-orange-100'
                    : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              </button>

              {soundMenuOpen && (
                <div className="absolute right-0 mt-3 w-[300px] sm:w-[330px] bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 p-4 space-y-3">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Volume2 className="w-4 h-4 text-orange-500" />
                      Suara Notifikasi
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleSound}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer transition-colors ${
                        soundEnabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {soundEnabled ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </div>

                  {/* Sound 1: Ada barang masuk */}
                  <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">1. Ada Barang Masuk</span>
                      <button
                        type="button"
                        onClick={() => {
                          unlockNotificationAudio();
                          playNotificationSound('incoming', true);
                        }}
                        className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Tes
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 px-2 py-1.5 bg-white border border-slate-200 hover:border-orange-300 rounded-lg text-[10px] font-bold text-slate-600 flex items-center justify-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{hasCustomIncoming ? 'Ganti Audio' : 'Unggah Audio Sendiri'}</span>
                        <input
                          type="file"
                          accept="audio/*"
                          onChange={(e) => {
                            handleUploadCustomAudio('incoming', e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      {hasCustomIncoming && (
                        <button
                          type="button"
                          onClick={() => handleResetCustomAudio('incoming')}
                          title="Kembali ke suara bawaan"
                          className="p-1.5 bg-white border border-slate-200 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Sound 2: Sudah diterima */}
                  <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">2. Sudah Diterima</span>
                      <button
                        type="button"
                        onClick={() => {
                          unlockNotificationAudio();
                          playNotificationSound('received', true);
                        }}
                        className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Tes
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 px-2 py-1.5 bg-white border border-slate-200 hover:border-orange-300 rounded-lg text-[10px] font-bold text-slate-600 flex items-center justify-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{hasCustomReceived ? 'Ganti Audio' : 'Unggah Audio Sendiri'}</span>
                        <input
                          type="file"
                          accept="audio/*"
                          onChange={(e) => {
                            handleUploadCustomAudio('received', e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      {hasCustomReceived && (
                        <button
                          type="button"
                          onClick={() => handleResetCustomAudio('received')}
                          title="Kembali ke suara bawaan"
                          className="p-1.5 bg-white border border-slate-200 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Sound 3: Chat / Komentar Baru */}
                  <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">3. Chat / Komentar Baru</span>
                      <button
                        type="button"
                        onClick={() => {
                          unlockNotificationAudio();
                          playNotificationSound('chat', true);
                        }}
                        className="px-2 py-1 bg-orange-50 hover:bg-orange-100 text-orange-700 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Tes
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 px-2 py-1.5 bg-white border border-slate-200 hover:border-orange-300 rounded-lg text-[10px] font-bold text-slate-600 flex items-center justify-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{hasCustomChat ? 'Ganti Audio' : 'Unggah Audio Sendiri'}</span>
                        <input
                          type="file"
                          accept="audio/*"
                          onChange={(e) => {
                            handleUploadCustomAudio('chat', e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      {hasCustomChat && (
                        <button
                          type="button"
                          onClick={() => handleResetCustomAudio('chat')}
                          title="Kembali ke suara bawaan"
                          className="p-1.5 bg-white border border-slate-200 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative p-2.5 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-blue-600 rounded-xl transition-colors cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                {notifCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[9px] font-black w-4 h-4 flex items-center justify-center rounded-full shadow-sm border-2 border-white">
                    {notifCount}
                  </span>
                )}
              </button>

              {/* Dropdown Notif */}
              {notifOpen && (
                <div className="absolute right-0 mt-3 w-[300px] sm:w-[350px] bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 transform origin-top-right transition-all">
                  <div className="p-4 border-b border-slate-50 flex justify-between items-center bg-slate-50/50 rounded-t-2xl">
                    <h4 className="text-sm font-black text-slate-800 flex items-center gap-2">
                      <Info className="w-4 h-4 text-blue-500" />
                      Kotak Masuk
                    </h4>
                    <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-lg">
                      {notifCount} Baru
                    </span>
                  </div>
                  <div className="max-h-80 overflow-y-auto custom-scrollbar p-2 divide-y divide-slate-50">
                    {pendingTransfers.length > 0 ? (
                      pendingTransfers.map((po, poIdx) => {
                        const sender = po.customer.phone;
                        const senderName = po.note ? po.note.split('-')[0].trim() : 'Gudang';
                        let safeItems: any[] = [];
                        if (Array.isArray(po.items)) safeItems = po.items;
                        else if (typeof po.items === 'string') {
                          try {
                            safeItems = JSON.parse(po.items);
                          } catch (e) {}
                        }

                        const itemSummary =
                          safeItems.length > 0
                            ? `${safeItems[0].qty}x ${safeItems[0].name}${safeItems.length > 1 ? ` (+${safeItems.length - 1} brg lain)` : ''}`
                            : 'Barang';

                        return (
                          <div
                            key={`${po.id}-${poIdx}`}
                            className="p-3 hover:bg-slate-50 rounded-xl cursor-pointer transition-colors"
                            onClick={() => handleNotifClick(po.id)}
                          >
                            <div className="flex gap-3">
                              <div className="w-8 h-8 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                                <Box className="w-4 h-4" />
                              </div>
                              <div>
                                <h5 className="text-xs font-bold text-slate-800 leading-tight">
                                  Dari {senderName} ({sender})
                                </h5>
                                <p className="text-[10px] text-slate-500 mt-1 line-clamp-1">{itemSummary}</p>
                                <p className="text-[8px] font-black text-blue-500 uppercase tracking-widest mt-1">
                                  {po.date}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="p-6 text-center text-slate-400">
                        <Bell className="w-10 h-10 mx-auto mb-2 opacity-30" />
                        <p className="text-xs font-medium">Semua kiriman sudah diterima.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={onLogout}
              className="whitespace-nowrap px-4 py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              Keluar
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
