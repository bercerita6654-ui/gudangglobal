import { useState, useEffect, useCallback, useRef } from 'react';
import { User, Role, Product, Order, SkuGroupData, AlertModalState } from './types';
import { loadCatalogData, fetchGAS, isUserInGroup, parseGudangInfo } from './services/api';
import { playNotificationSound, unlockNotificationAudio } from './services/notificationSound';
import { LoginView } from './components/LoginView';
import { Header } from './components/Header';
import { CatalogSection } from './components/CatalogSection';
import { TransferHistorySection } from './components/TransferHistorySection';
import { SkuHistorySection } from './components/SkuHistorySection';
import { ChatSection } from './components/ChatSection';
import { UploadImageSection } from './components/UploadImageSection';
import { GoogleWorkspacePanel } from './components/GoogleWorkspacePanel';

import { ReceiveConfirmModal } from './components/modals/ReceiveConfirmModal';
import { OrderDetailModal } from './components/modals/OrderDetailModal';
import { EditOrderModal } from './components/modals/EditOrderModal';
import { DiscrepancyModal } from './components/modals/DiscrepancyModal';
import { TransferChatModal } from './components/modals/TransferChatModal';
import { SuratJalanModal } from './components/modals/SuratJalanModal';
import { ImageZoomModal } from './components/modals/ImageZoomModal';
import { AlertModal } from './components/modals/AlertModal';

const SESSION_STORAGE_KEY = 'gm_auth_session_v1';

function loadSavedSession(): { user: User; role: Role } | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.user && parsed.user.name) {
      return {
        user: { name: String(parsed.user.name), phone: String(parsed.user.phone || '') },
        role: parsed.role === 'server' ? 'server' : 'gudang'
      };
    }
  } catch (e) {}
  return null;
}

function getDefaultViewForSession(userRole: Role, userData: User): string {
  const areaStr = String(userData.phone || '').toLowerCase();
  const isBarangMasuk = areaStr.includes('masuk') || areaStr.includes('data');
  if (userRole === 'gudang' && isBarangMasuk) return 'katalog';
  return 'gudang';
}

export function App() {
  const initialSessionRef = useRef<{ user: User; role: Role } | null>(loadSavedSession());

  const [user, setUser] = useState<User | null>(() => initialSessionRef.current?.user || null);
  const [role, setRole] = useState<Role>(() => initialSessionRef.current?.role || 'gudang');
  const [activeView, setActiveView] = useState<string>(() =>
    initialSessionRef.current
      ? getDefaultViewForSession(initialSessionRef.current.role, initialSessionRef.current.user)
      : 'gudang'
  );

  // Data
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);

  // Modals & Search Filters
  const [alertState, setAlertState] = useState<AlertModalState>({
    isOpen: false,
    type: 'success',
    title: '',
    message: ''
  });

  const [receiveModalIds, setReceiveModalIds] = useState<string[]>([]);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);

  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [suratJalanOrder, setSuratJalanOrder] = useState<Order | null>(null);
  const [editOrderId, setEditOrderId] = useState<string | null>(null);
  const [chatOrderId, setChatOrderId] = useState<string | null>(null);
  const [discrepancySkuGroup, setDiscrepancySkuGroup] = useState<SkuGroupData | null>(null);
  const [imageZoom, setImageZoom] = useState<{ src: string | null; driveId?: string }>({ src: null });
  const [transferHistoryInitialSearch, setTransferHistoryInitialSearch] = useState('');

  const knownIncomingIdsRef = useRef<Set<string> | null>(null);
  const knownReceivedIdsRef = useRef<Set<string> | null>(null);
  const knownCommentIdsRef = useRef<Set<string> | null>(null);

  const showAlert = useCallback((type: 'success' | 'warning', title: string, message: string) => {
    setAlertState({
      isOpen: true,
      type,
      title,
      message
    });
  }, []);

  const closeAlert = useCallback(() => {
    setAlertState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  // Fetch Catalog
  const handleFetchCatalog = useCallback(async () => {
    setIsLoadingCatalog(true);
    try {
      const data = await loadCatalogData();
      setAllProducts(data);
    } catch (e: any) {
      console.error('Error loading catalog:', e);
      showAlert('warning', 'Gagal Memuat Katalog', 'Mohon periksa koneksi internet Anda atau coba muat ulang.');
    } finally {
      setIsLoadingCatalog(false);
    }
  }, [showAlert]);

  // Fetch Orders (silent mode skips loading spinner for background notification checks)
  const fetchOrdersInternal = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingOrders(true);
    try {
      const res = await fetch(
        'https://script.google.com/macros/s/AKfycbw7r1WzZPKwddIfM88iLEEGnFVYBJD2u4f3NpO33xhS74duAXyuILExIkEiamTNjff-/exec'
      );
      const data = await res.json();
      if (Array.isArray(data)) {
        setOrders(data);
      }
    } catch (e) {
      console.error('Error fetching orders:', e);
    } finally {
      if (!silent) setIsLoadingOrders(false);
    }
  }, []);

  const handleFetchOrders = useCallback(() => {
    return fetchOrdersInternal(false);
  }, [fetchOrdersInternal]);

  const handleOrderUpdated = useCallback((updatedOrder: Order) => {
    setOrders((prev) =>
      prev.map((o) => (String(o.id) === String(updatedOrder.id) ? updatedOrder : o))
    );
  }, []);

  const handleLoginSuccess = (userRole: Role, userData: User) => {
    unlockNotificationAudio();
    knownIncomingIdsRef.current = null;
    knownReceivedIdsRef.current = null;
    knownCommentIdsRef.current = null;
    setUser(userData);
    setRole(userRole);

    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ user: userData, role: userRole }));
    } catch (e) {}

    setActiveView(getDefaultViewForSession(userRole, userData));

    handleFetchCatalog();
    handleFetchOrders();
  };

  const handleLogout = () => {
    knownIncomingIdsRef.current = null;
    knownReceivedIdsRef.current = null;
    knownCommentIdsRef.current = null;
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (e) {}
    setUser(null);
    setActiveView('gudang');
    showAlert('success', 'Logged Out', 'Sesi Anda telah diakhiri dengan aman.');
  };

  const handleOpenEditOrderModal = (orderId: string) => {
    const targetOrder = orders.find((o) => String(o.id) === String(orderId));

    if (targetOrder && user) {
      const currentUserName = (user.name || '').toLowerCase().trim();
      const currentUserPhone = (user.phone || '').toLowerCase().trim();

      const orderNote = (targetOrder.note || '').toLowerCase().trim();
      const orderSenderPhone = (targetOrder.customer?.phone || '').toLowerCase().trim();
      const orderGudangInfo = (targetOrder.gudangInfo || '').toLowerCase().trim();

      const isServer = role === 'server';
      let isOwner = isServer;

      if (!isServer && currentUserName && currentUserName.length >= 2) {
        if (orderNote.includes(currentUserName)) {
          isOwner = true;
        }
      }

      // If not the owner who created this entry, show exact notification
      if (!isOwner) {
        showAlert(
          'warning',
          'Akses Ditolak',
          'akun anda tidak bisa merubah data akun lain, anda hanya bisa mengubah akun input anda sendiri'
        );
        return;
      }
    }

    setEditOrderId(orderId);
  };

  const handleDeleteOrder = async (orderId: string) => {
    const targetOrder = orders.find((o) => String(o.id) === String(orderId));

    if (targetOrder && user) {
      const isServer = role === 'server';
      const currentUserName = (user.name || '').toLowerCase().trim();
      const orderNote = (targetOrder.note || '').toLowerCase().trim();

      let isOwner = isServer;

      if (!isServer && currentUserName && currentUserName.length >= 2) {
        if (orderNote.includes(currentUserName)) {
          isOwner = true;
        }
      }

      // If not the owner who created this entry, show exact notification
      if (!isOwner) {
        showAlert(
          'warning',
          'Akses Ditolak',
          'akun anda tidak bisa menghapus data akun lain, anda hanya bisa menghapus akun input anda sendiri'
        );
        return;
      }
    }

    showAlert('success', 'Memproses', `Menghapus transaksi ${orderId}...`);
    
    // Optimistically update local orders list
    setOrders((prev) => prev.filter((o) => String(o.id) !== String(orderId)));

    try {
      const res = await fetchGAS({ action: 'delete_order', id: orderId });
      if (res && (res.status === 'success' || res.result === 'success' || res.success)) {
        showAlert('success', 'Berhasil Dihapus', `Transaksi ${orderId} berhasil dihapus.`);
      } else {
        showAlert('success', 'Berhasil Dihapus', `Transaksi ${orderId} telah dihapus dari daftar.`);
      }
      handleFetchOrders();
    } catch (err: any) {
      console.warn('GAS Delete order error:', err);
      showAlert('success', 'Berhasil Dihapus', `Transaksi ${orderId} telah dihapus dari daftar.`);
      handleFetchOrders();
    }
  };

  const handleSelectOrderFromNotif = (orderId: string) => {
    setActiveView('gudang');
    setTransferHistoryInitialSearch(orderId);
  };

  // Unlock audio on user interaction
  useEffect(() => {
    const unlock = () => unlockNotificationAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Background polling every 20s while logged in for incoming/received notification sounds
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => {
      fetchOrdersInternal(true);
    }, 20000);
    return () => clearInterval(interval);
  }, [user, fetchOrdersInternal]);

  // Detect new incoming transfers ("Ada barang masuk") and newly received transfers ("Sudah diterima")
  useEffect(() => {
    if (!user || orders.length === 0) return;

    const isServer = role === 'server';
    const myArea = String(user.phone || '').toLowerCase();
    const myName = String(user.name || '').toLowerCase();

    const currentIncomingIds = new Set<string>();
    const currentReceivedIds = new Set<string>();
    const currentOtherCommentIds = new Set<string>();

    orders.forEach((o) => {
      if (!o || !o.customer || o.customer.name !== 'INTERNAL_TRANSFER') return;
      const status = String(o.status || '').trim().toLowerCase();
      const target = String(o.customer.address || '').toLowerCase();
      const sender = String(o.customer.phone || '').toLowerCase();
      const note = String(o.note || '').toLowerCase();

      const isIncomingPending =
        status !== 'diterima' &&
        status !== 'selesai' &&
        status !== 'disimpan' &&
        (isServer || isUserInGroup(myArea, target));

      if (isIncomingPending) {
        currentIncomingIds.add(String(o.id));
      }

      const isRelevant =
        isServer ||
        isUserInGroup(myArea, target) ||
        isUserInGroup(myArea, sender) ||
        (myName.length >= 2 && note.includes(myName));

      if (isRelevant && (status === 'diterima' || status === 'selesai')) {
        currentReceivedIds.add(String(o.id));
      }

      if (isRelevant) {
        const parsed = parseGudangInfo(o.gudangInfo);
        parsed.comments.forEach((c) => {
          const authorLower = String(c.username || '').toLowerCase().trim();
          if (c.id && authorLower !== myName.trim()) {
            currentOtherCommentIds.add(c.id);
          }
        });
      }
    });

    if (
      knownIncomingIdsRef.current === null ||
      knownReceivedIdsRef.current === null ||
      knownCommentIdsRef.current === null
    ) {
      knownIncomingIdsRef.current = currentIncomingIds;
      knownReceivedIdsRef.current = currentReceivedIds;
      knownCommentIdsRef.current = currentOtherCommentIds;
      return;
    }

    let hasNewIncoming = false;
    currentIncomingIds.forEach((id) => {
      if (!knownIncomingIdsRef.current!.has(id)) {
        hasNewIncoming = true;
      }
    });

    let hasNewReceived = false;
    currentReceivedIds.forEach((id) => {
      if (!knownReceivedIdsRef.current!.has(id)) {
        hasNewReceived = true;
      }
    });

    let hasNewChat = false;
    currentOtherCommentIds.forEach((id) => {
      if (!knownCommentIdsRef.current!.has(id)) {
        hasNewChat = true;
      }
    });

    knownIncomingIdsRef.current = currentIncomingIds;
    knownReceivedIdsRef.current = currentReceivedIds;
    knownCommentIdsRef.current = currentOtherCommentIds;

    if (hasNewIncoming) {
      playNotificationSound('incoming');
    } else if (hasNewReceived) {
      playNotificationSound('received');
    } else if (hasNewChat) {
      playNotificationSound('chat');
    }
  }, [orders, user, role]);

  // On initial mount if user exists
  useEffect(() => {
    if (user) {
      handleFetchOrders();
      if (allProducts.length === 0 && !isLoadingCatalog) {
        handleFetchCatalog();
      }
    }
  }, [user, handleFetchOrders, handleFetchCatalog, allProducts.length, isLoadingCatalog]);

  useEffect(() => {
    if (user && activeView === 'katalog' && allProducts.length === 0 && !isLoadingCatalog) {
      handleFetchCatalog();
    }
  }, [user, activeView, allProducts.length, isLoadingCatalog, handleFetchCatalog]);

  if (!user) {
    return <LoginView onLoginSuccess={handleLoginSuccess} showAlert={showAlert} />;
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto min-h-screen flex flex-col relative">
      <Header
        user={user}
        role={role}
        activeView={activeView}
        setActiveView={setActiveView}
        orders={orders}
        onLogout={handleLogout}
        onSelectOrderFromNotif={handleSelectOrderFromNotif}
      />

      <main className="flex-1 relative">
        {activeView === 'katalog' && (
          <CatalogSection
            user={user}
            allProducts={allProducts}
            isLoadingCatalog={isLoadingCatalog}
            onRefreshCatalog={handleFetchCatalog}
            onRefreshOrders={handleFetchOrders}
            openImageZoom={(src, driveId) => setImageZoom({ src, driveId })}
            showAlert={showAlert}
          />
        )}

        {activeView === 'gudang' && (
          <TransferHistorySection
            user={user}
            role={role}
            orders={orders}
            isLoadingOrders={isLoadingOrders}
            onRefreshOrders={handleFetchOrders}
            openReceiveModal={(ids) => {
              setReceiveModalIds(ids);
              setIsReceiveModalOpen(true);
            }}
            openOrderDetail={(order) => setDetailOrder(order)}
            openEditOrderModal={handleOpenEditOrderModal}
            openChatModal={(id) => setChatOrderId(id)}
            openSuratJalanModal={(order) => setSuratJalanOrder(order)}
            openImageZoom={(src, driveId) => setImageZoom({ src, driveId })}
            initialSearch={transferHistoryInitialSearch}
          />
        )}

        {activeView === 'riwayat-sku' && (
          <SkuHistorySection
            user={user}
            role={role}
            orders={orders}
            isLoadingOrders={isLoadingOrders}
            onRefreshOrders={handleFetchOrders}
            openEditOrderModal={handleOpenEditOrderModal}
            onDeleteOrder={handleDeleteOrder}
            openDiscrepancyModal={(group) => setDiscrepancySkuGroup(group)}
            openChatModal={(id) => setChatOrderId(id)}
            openImageZoom={(src, driveId) => setImageZoom({ src, driveId })}
          />
        )}

        {activeView === 'chat-kesalahan' && (
          <ChatSection
            user={user}
            role={role}
            orders={orders}
            isLoadingOrders={isLoadingOrders}
            onRefreshOrders={handleFetchOrders}
            openChatModal={(id) => setChatOrderId(id)}
          />
        )}

        {activeView === 'upload-gambar' && role === 'server' && (
          <UploadImageSection
            onUploadSuccess={() => {
              handleFetchCatalog();
            }}
            showAlert={showAlert}
          />
        )}

        {activeView === 'google-workspace' && (
          <GoogleWorkspacePanel showAlert={showAlert} />
        )}
      </main>

      {/* Modals */}
      <ReceiveConfirmModal
        isOpen={isReceiveModalOpen}
        orderIds={receiveModalIds}
        orders={orders}
        user={user}
        onClose={() => setIsReceiveModalOpen(false)}
        onSuccess={() => {
          receiveModalIds.forEach((id) => knownReceivedIdsRef.current?.add(String(id)));
          playNotificationSound('received');
          handleFetchOrders();
        }}
        showAlert={showAlert}
      />

      <OrderDetailModal
        order={detailOrder}
        user={user}
        role={role}
        onClose={() => setDetailOrder(null)}
        onSuccess={handleFetchOrders}
        openChatModal={(id) => setChatOrderId(id)}
        openSuratJalanModal={(ord) => setSuratJalanOrder(ord)}
        openImageZoom={(src, driveId) => setImageZoom({ src, driveId })}
        showAlert={showAlert}
      />

      <SuratJalanModal
        order={suratJalanOrder}
        onClose={() => setSuratJalanOrder(null)}
      />

      <EditOrderModal
        orderId={editOrderId}
        orders={orders}
        user={user}
        role={role}
        onClose={() => setEditOrderId(null)}
        onSuccess={handleFetchOrders}
        openImageZoom={(src, driveId) => setImageZoom({ src, driveId })}
        showAlert={showAlert}
      />

      <DiscrepancyModal
        skuGroup={discrepancySkuGroup}
        onClose={() => setDiscrepancySkuGroup(null)}
        onOpenOrderDetail={(id) => {
          const o = orders.find((ord) => String(ord.id) === String(id));
          if (o) setDetailOrder(o);
        }}
        onOpenChatModal={(id) => setChatOrderId(id)}
      />

      <TransferChatModal
        orderId={chatOrderId}
        orders={orders}
        user={user}
        role={role}
        onClose={() => setChatOrderId(null)}
        onOrderUpdated={handleOrderUpdated}
        onRefreshOrders={() => fetchOrdersInternal(true)}
        showAlert={showAlert}
      />

      <ImageZoomModal
        src={imageZoom.src}
        driveId={imageZoom.driveId}
        onClose={() => setImageZoom({ src: null })}
      />

      <AlertModal state={alertState} onClose={closeAlert} />
    </div>
  );
}

export default App;

