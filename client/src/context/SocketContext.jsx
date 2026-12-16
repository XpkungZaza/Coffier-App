import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { useAuth } from './AuthContext';
import {
  playReadySound,
  playNewOrderSound,
  showBrowserNotification,
  requestNotificationPermission,
} from '../services/notificationAudio';
import confetti from 'canvas-confetti';

const SocketContext = createContext();

export const SocketProvider = ({ children }) => {
  const { user } = useAuth();
  const [toastMessage, setToastMessage] = useState(null);
  const [activeShopId, setActiveShopId] = useState(null);

  useEffect(() => {
    requestNotificationPermission();
  }, []);

  useEffect(() => {
    if (!user) return;

    // เชื่อมต่อ Supabase Realtime เพื่อฟังการเปลี่ยนแปลงของตาราง orders แบบเรียลไทม์
    const channel = supabase
      .channel('coffeecup-orders-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders' },
        (payload) => {
          const newOrder = payload.new;
          if (user.role === 'shop_owner' && (!activeShopId || newOrder.shop_id === activeShopId)) {
            playNewOrderSound();
            showBrowserNotification('🔔 มีออเดอร์ใหม่เข้ามา!', {
              body: `ออเดอร์ #${newOrder.order_number} ยอดรวม ฿${newOrder.total_price}`,
            });
            setToastMessage({
              title: 'ออเดอร์ใหม่เข้ามา!',
              message: `ออเดอร์ #${newOrder.order_number} ยอดรวม ฿${newOrder.total_price}`,
              type: 'shop_alert',
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        (payload) => {
          const updated = payload.new;
          if (updated.user_id === user._id) {
            let text = `ออเดอร์ #${updated.order_number} สถานะเปลี่ยนเป็น: ${updated.status}`;
            if (updated.status === 'in_progress') {
              text = `☕ บาริสต้ากำลังชงเครื่องดื่ม #${updated.order_number}`;
            } else if (updated.status === 'ready') {
              text = `🎉 กาแฟของคุณพร้อมรับแล้ว! (ออเดอร์ #${updated.order_number})`;
              playReadySound();
              try {
                confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
              } catch {}
              showBrowserNotification('กาแฟของคุณพร้อมรับแล้ว! ☕', {
                body: `ออเดอร์ #${updated.order_number} ทำเสร็จแล้ว สามารถไปรับที่ร้านได้เลย`,
              });
            } else if (updated.status === 'completed') {
              text = `✅ รับเครื่องดื่ม #${updated.order_number} เรียบร้อยแล้ว`;
            }

            setToastMessage({
              title: 'อัปเดตออเดอร์',
              message: text,
              type: updated.status === 'ready' ? 'success' : 'info',
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, activeShopId]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  return (
    <SocketContext.Provider value={{ socket: null, setActiveShopId }}>
      {children}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 max-w-sm w-full p-4 rounded-2xl shadow-float border transition-all transform animate-bounce bg-white/95 backdrop-blur-md border-coffee-400">
          <div className="flex items-start justify-between">
            <div>
              <h4 className="font-semibold text-coffee-800 text-sm">{toastMessage.title}</h4>
              <p className="text-coffee-600 text-xs mt-1">{toastMessage.message}</p>
            </div>
            <button
              onClick={() => setToastMessage(null)}
              className="text-coffee-400 hover:text-coffee-700 text-xs ml-2 font-bold"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);
