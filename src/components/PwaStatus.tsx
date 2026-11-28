import { useEffect, useRef, useState, useCallback } from 'react';
import { CloudOff, RefreshCw, Sparkles, CheckCircle2, X } from 'lucide-react';

interface VersionInfo {
  version: string;
  updatedAt: string;
  title: string;
  changes: string[];
}

export const CURRENT_VERSION_INFO: VersionInfo = {
  version: '2026.11.28-v3',
  updatedAt: '28/11/2026 20:10',
  title: 'Tối ưu giao diện xoay ngang iPad & Cập nhật Công nợ / Bảng lương',
  changes: [
    'Chuẩn hóa giao diện iPad xoay ngang: Hiển thị trọn vẹn số liệu trên 4 thẻ KPI (không bị cắt dấu ...), tách dòng bộ lọc gọn gàng và thu gọn độ rộng cột bảng để nhìn rõ toàn bộ các cột.',
    'Công nợ Đối tác: Thêm bộ lọc khoảng thời gian (Từ ngày – Đến ngày) và bảng Đối trừ 2 chiều (Số cuối = Khoản tiền Xuất − Khoản tiền Nhập).',
    'Chấm công & Bảng lương: Gom nhóm theo từng Tên nhân viên (Tổng công, Tổng ứng, Lương gộp, Tăng ca, Lương trước/sau ứng, Chốt cuối); bấm vào tên để xem chi tiết từng ngày.',
    'Ứng tiền & Nhân sự: Bổ sung Anh Hồ vào danh sách nhân sự và nút chọn nhanh người nhận tiền ứng.',
    'Giao diện: Thu gọn thanh bộ lọc thời gian còn 1 dòng duy nhất và bỏ khung Sổ nhật ký thu mua Anh Hồ ở trang Nhập phế.',
  ],
};

const SEEN_VERSION_KEY = 'khophe_seen_app_version';

export function PwaStatus() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [remoteUpdate, setRemoteUpdate] = useState<VersionInfo | null>(null);
  const [showReleaseNotes, setShowReleaseNotes] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SEEN_VERSION_KEY) !== CURRENT_VERSION_INFO.version;
    } catch {
      return false;
    }
  });
  const [reloading, setReloading] = useState(false);
  const hadController = useRef(Boolean(navigator.serviceWorker?.controller));

  const checkRemoteVersion = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as VersionInfo;
      if (data?.version && data.version !== CURRENT_VERSION_INFO.version) {
        setRemoteUpdate(data);
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void checkRemoteVersion();
    };
    const handleOffline = () => setOnline(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkRemoteVersion();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    const handleControllerChange = () => {
      if (hadController.current) {
        void checkRemoteVersion();
        setRemoteUpdate((prev) => prev ?? CURRENT_VERSION_INFO);
      }
      hadController.current = true;
    };
    navigator.serviceWorker?.addEventListener('controllerchange', handleControllerChange);

    void checkRemoteVersion();
    const timer = window.setInterval(() => {
      void checkRemoteVersion();
    }, 60_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      navigator.serviceWorker?.removeEventListener('controllerchange', handleControllerChange);
      window.clearInterval(timer);
    };
  }, [checkRemoteVersion]);

  const handleDismissReleaseNotes = () => {
    try {
      localStorage.setItem(SEEN_VERSION_KEY, CURRENT_VERSION_INFO.version);
    } catch {
      // ignore storage errors
    }
    setShowReleaseNotes(false);
  };

  const handleApplyUpdate = async () => {
    setReloading(true);
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_v', remoteUpdate?.version || String(Date.now()));
    window.location.replace(url.toString());
  };

  const activePopupInfo = remoteUpdate || (showReleaseNotes ? CURRENT_VERSION_INFO : null);
  const isNewRemoteVersion = Boolean(remoteUpdate);

  return (
    <>
      {!online && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-3 right-3 top-[max(0.75rem,env(safe-area-inset-top,0px))] z-[80] mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-sm shadow-xl"
        >
          <CloudOff size={18} className="shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-[var(--text-primary)]">Đang ngoại tuyến</p>
            <p className="text-xs text-[var(--text-muted)]">
              Dữ liệu mới sẽ không thể tải hoặc lưu cho tới khi có mạng.
            </p>
          </div>
        </div>
      )}

      {activePopupInfo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-modal-title"
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[var(--primary-600)] to-emerald-600 text-white flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  {isNewRemoteVersion ? <RefreshCw size={20} className="animate-spin" /> : <Sparkles size={20} />}
                </div>
                <div>
                  <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/20 text-white mb-0.5">
                    Phiên bản {activePopupInfo.version} • {activePopupInfo.updatedAt}
                  </span>
                  <h3 id="update-modal-title" className="text-sm sm:text-base font-black leading-snug">
                    {isNewRemoteVersion
                      ? 'Đã có bản cập nhật phần mềm mới!'
                      : 'Phần mềm vừa được cập nhật mới!'}
                  </h3>
                </div>
              </div>
              {!isNewRemoteVersion && (
                <button
                  type="button"
                  onClick={handleDismissReleaseNotes}
                  aria-label="Đóng thông báo cập nhật"
                  className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            {/* Body */}
            <div className="p-5 space-y-3">
              <p className="text-xs font-extrabold text-[var(--primary-600)] uppercase tracking-wider">
                {activePopupInfo.title}
              </p>
              <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {(activePopupInfo.changes || []).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-[var(--text-primary)] leading-relaxed">
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-t border-[var(--border-color)] flex items-center justify-end gap-2">
              {isNewRemoteVersion ? (
                <button
                  type="button"
                  disabled={reloading}
                  onClick={() => void handleApplyUpdate()}
                  className="btn-primary w-full py-2.5 text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw size={15} className={reloading ? 'animate-spin' : ''} />
                  <span>{reloading ? 'Đang làm mới phiên bản...' : 'Cập nhật & Tải lại ngay'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleDismissReleaseNotes}
                  className="btn-primary w-full py-2.5 text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 size={15} />
                  <span>Đã hiểu · Bắt đầu sử dụng</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
