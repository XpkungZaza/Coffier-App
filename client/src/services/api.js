// API Service Helper เชื่อมต่อตรงกับ Supabase (PostgreSQL + Realtime)
// พร้อมระบบ Fallback สำรองหากยังไม่ได้รัน SQL Schema ใน Supabase

import { supabase } from './supabaseClient';
import {
  MOCK_SHOPS,
  MOCK_MENUS,
  MOCK_ORDERS,
  MOCK_REPORT,
} from './mockFallbackData';

// คำนวณระยะทาง Haversine (กม.)
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

// แปลงข้อมูลจาก snake_case (PostgreSQL) เป็น camelCase ที่ Frontend ใช้
const mapShop = (s, userLat = 18.7904, userLng = 98.9847) => ({
  _id: s.id,
  name: s.name,
  ownerId: s.owner_id,
  address: s.address,
  location: { lat: s.lat, lng: s.lng },
  openTime: s.open_time,
  closeTime: s.close_time,
  image: s.image,
  phone: s.phone,
  rating: Number(s.rating || 4.8),
  description: s.description,
  isOpen: s.is_open,
  distanceKm: calculateDistance(userLat, userLng, s.lat, s.lng),
});

const mapMenu = (m) => ({
  _id: m.id,
  shopId: m.shop_id,
  name: m.name,
  category: m.category,
  categoryNameTh: m.category_name_th,
  beanType: m.bean_type,
  basePrice: Number(m.base_price),
  image: m.image,
  description: m.description,
  isAvailable: m.is_available,
  isSeasonal: m.is_seasonal,
});

const mapOrder = (o) => ({
  _id: o.id,
  orderNumber: o.order_number,
  userId: o.profiles
    ? { _id: o.profiles.id, name: o.profiles.name, phone: o.profiles.phone, email: o.profiles.email }
    : o.user_id,
  shopId: o.shops
    ? mapShop(o.shops)
    : { _id: o.shop_id, name: 'Coffee Cup Partner' },
  items: o.items || [],
  totalPrice: Number(o.total_price),
  pickupType: o.pickup_type,
  pickupTime: o.pickup_time,
  status: o.status,
  paymentMethod: o.payment_method,
  paymentStatus: o.payment_status,
  transactionId: o.transaction_id,
  createdAt: o.created_at,
});

const getStoredUser = () => {
  try {
    const raw = localStorage.getItem('coffeecup_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const api = {
  async get(endpoint, params = {}) {
    try {
      // 1. ร้านค้าทั้งหมด
      if (endpoint === '/shops') {
        const { data, error } = await supabase.from('shops').select('*');
        if (error) throw error;
        if (!data || data.length === 0) return { success: true, shops: MOCK_SHOPS };

        const baseLat = params.userLat ? parseFloat(params.userLat) : 18.7904;
        const baseLng = params.userLng ? parseFloat(params.userLng) : 98.9847;
        let shops = data.map((s) => mapShop(s, baseLat, baseLng));

        if (params.search) {
          const q = params.search.toLowerCase();
          shops = shops.filter(
            (s) =>
              s.name.toLowerCase().includes(q) ||
              s.address.toLowerCase().includes(q)
          );
        }
        shops.sort((a, b) => a.distanceKm - b.distanceKm);
        return { success: true, shops };
      }

      // 2. ร้านค้าของเจ้าของร้านปัจจุบัน
      if (endpoint === '/shops/my/shop') {
        const user = getStoredUser();
        const { data, error } = await supabase
          .from('shops')
          .select('*')
          .limit(1);
        if (error) throw error;
        const found = data?.find((s) => s.owner_id === user?._id) || data?.[0];
        return { success: true, shop: found ? mapShop(found) : MOCK_SHOPS[0] };
      }

      // 3. เมนูของร้าน
      if (endpoint.startsWith('/shops/') && endpoint.endsWith('/menu')) {
        const shopId = endpoint.split('/')[2];
        let query = supabase
          .from('menu_items')
          .select('*')
          .eq('shop_id', shopId)
          .order('category', { ascending: true });

        if (params.category && params.category !== 'all') {
          query = query.eq('category', params.category);
        }
        const { data, error } = await query;
        if (error) throw error;
        const items = (data || []).map(mapMenu);
        return { success: true, count: items.length, items };
      }

      // 4. ข้อมูลร้านตาม ID
      if (endpoint.startsWith('/shops/')) {
        const shopId = endpoint.split('/')[2];
        const { data, error } = await supabase
          .from('shops')
          .select('*')
          .eq('id', shopId)
          .single();
        if (error) throw error;
        return { success: true, shop: mapShop(data) };
      }

      // 5. ข้อมูลผู้ใช้ปัจจุบัน
      if (endpoint === '/auth/me') {
        const saved = getStoredUser();
        if (!saved?._id) throw new Error('Not logged in');
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', saved._id)
          .single();
        if (error || !data) return { success: true, user: saved };
        const user = {
          _id: data.id,
          name: data.name,
          email: data.email,
          role: data.role,
          phone: data.phone,
          credit: Number(data.credit),
          avatar: data.avatar,
        };
        localStorage.setItem('coffeecup_user', JSON.stringify(user));
        return { success: true, user };
      }

      // 6. ประวัติออเดอร์ของลูกค้า
      if (endpoint === '/orders/my') {
        const user = getStoredUser();
        if (!user?._id) return { success: true, count: 0, orders: [] };
        const { data, error } = await supabase
          .from('orders')
          .select('*, shops(*)')
          .eq('user_id', user._id)
          .order('created_at', { ascending: false });
        if (error) throw error;
        const orders = (data || []).map(mapOrder);
        return { success: true, count: orders.length, orders };
      }

      // 7. ออเดอร์ของร้านค้า (Shop Dashboard)
      if (endpoint === '/orders/shop') {
        let query = supabase
          .from('orders')
          .select('*, shops(*), profiles(*)')
          .order('created_at', { ascending: false });

        if (params.shopId) {
          query = query.eq('shop_id', params.shopId);
        }
        if (params.status && params.status !== 'all') {
          if (params.status === 'active') {
            query = query.in('status', ['pending', 'in_progress', 'ready']);
          } else {
            query = query.eq('status', params.status);
          }
        }
        const { data, error } = await query;
        if (error) throw error;
        const orders = (data || []).map(mapOrder);
        return { success: true, count: orders.length, orders };
      }

      // 8. รายละเอียดออเดอร์ตาม ID
      if (endpoint.startsWith('/orders/')) {
        const orderId = endpoint.split('/')[2];
        const { data, error } = await supabase
          .from('orders')
          .select('*, shops(*), profiles(*)')
          .eq('id', orderId)
          .single();
        if (error) throw error;
        return { success: true, order: mapOrder(data) };
      }

      // 9. รายงานยอดขาย (Sales Report)
      if (endpoint === '/reports/sales') {
        let query = supabase
          .from('orders')
          .select('*')
          .neq('status', 'cancelled')
          .order('created_at', { ascending: false });
        if (params.shopId) {
          query = query.eq('shop_id', params.shopId);
        }
        const { data: orders, error } = await query;
        if (error) throw error;

        if (!orders || orders.length === 0) return { success: true, ...MOCK_REPORT };

        const totalRevenue = orders.reduce((sum, o) => sum + Number(o.total_price || 0), 0);
        const totalOrders = orders.length;
        const completedOrders = orders.filter((o) => o.status === 'completed').length;
        const pendingOrders = orders.filter((o) =>
          ['pending', 'in_progress', 'ready'].includes(o.status)
        ).length;
        const avgOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

        const days = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
        const last7DaysMap = {};
        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const key = d.toISOString().split('T')[0];
          last7DaysMap[key] = { date: key, day: days[d.getDay()], revenue: 0, orders: 0 };
        }
        orders.forEach((o) => {
          const key = new Date(o.created_at).toISOString().split('T')[0];
          if (last7DaysMap[key]) {
            last7DaysMap[key].revenue += Number(o.total_price || 0);
            last7DaysMap[key].orders += 1;
          }
        });

        const menuStats = {};
        orders.forEach((o) => {
          (o.items || []).forEach((item) => {
            if (!menuStats[item.name]) {
              menuStats[item.name] = { name: item.name, count: 0, revenue: 0 };
            }
            menuStats[item.name].count += item.quantity || 1;
            menuStats[item.name].revenue += (item.price || 0) * (item.quantity || 1);
          });
        });

        return {
          success: true,
          summary: { totalRevenue, totalOrders, completedOrders, pendingOrders, avgOrderValue },
          dailyChartData: Object.values(last7DaysMap),
          topMenus: Object.values(menuStats).sort((a, b) => b.count - a.count).slice(0, 5),
          hourlyData: MOCK_REPORT.hourlyData,
        };
      }

      return { success: true };
    } catch (err) {
      console.warn(`[Supabase Fallback] GET ${endpoint}:`, err.message);
      if (endpoint === '/shops') return { success: true, shops: MOCK_SHOPS };
      if (endpoint.endsWith('/menu')) return { success: true, items: MOCK_MENUS };
      if (endpoint.startsWith('/shops/')) return { success: true, shop: MOCK_SHOPS[0] };
      if (endpoint === '/orders/my' || endpoint === '/orders/shop')
        return { success: true, orders: MOCK_ORDERS };
      if (endpoint === '/reports/sales') return { success: true, ...MOCK_REPORT };
      throw err;
    }
  },

  async post(endpoint, body = {}) {
    // 1. เข้าสู่ระบบ
    if (endpoint === '/auth/login') {
      const { email } = body;
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('email', email.toLowerCase().trim())
        .single();

      if (error || !data) {
        throw new Error('ไม่พบบัญชีอีเมลนี้ในระบบ (ลองใช้ปุ่มบัญชีทดสอบด่วน)');
      }
      const user = {
        _id: data.id,
        name: data.name,
        email: data.email,
        role: data.role,
        phone: data.phone,
        credit: Number(data.credit),
        avatar: data.avatar,
      };
      localStorage.setItem('coffeecup_user', JSON.stringify(user));
      return { success: true, token: `sb-token-${data.id}`, user };
    }

    // 2. สมัครสมาชิก
    if (endpoint === '/auth/register') {
      const { name, email, phone, role } = body;
      const { data, error } = await supabase
        .from('profiles')
        .insert([
          {
            name,
            email: email.toLowerCase().trim(),
            phone: phone || '',
            role: role || 'customer',
            credit: role === 'shop_owner' ? 0 : 500,
          },
        ])
        .select()
        .single();

      if (error) throw new Error(error.message);
      const user = {
        _id: data.id,
        name: data.name,
        email: data.email,
        role: data.role,
        phone: data.phone,
        credit: Number(data.credit),
        avatar: data.avatar,
      };
      localStorage.setItem('coffeecup_user', JSON.stringify(user));
      return { success: true, token: `sb-token-${data.id}`, user };
    }

    // 3. เติมเงินเครดิต
    if (endpoint === '/auth/topup') {
      const user = getStoredUser();
      if (!user?._id) throw new Error('กรุณาเข้าสู่ระบบ');
      const newCredit = (Number(user.credit) || 0) + Number(body.amount || 0);
      const { error } = await supabase
        .from('profiles')
        .update({ credit: newCredit })
        .eq('id', user._id);
      if (error) throw new Error(error.message);
      user.credit = newCredit;
      localStorage.setItem('coffeecup_user', JSON.stringify(user));
      return { success: true, credit: newCredit };
    }

    // 4. สร้างออเดอร์ใหม่
    if (endpoint === '/orders') {
      const user = getStoredUser();
      if (!user?._id) throw new Error('กรุณาเข้าสู่ระบบก่อนสั่งซื้อ');

      let paymentStatus = body.paymentMethod === 'promptpay' ? 'pending' : 'paid';
      if (body.paymentMethod === 'wallet') {
        if (Number(user.credit) < Number(body.totalPrice)) {
          throw new Error(`ยอดเงินในกระเป๋าไม่พอ (คงเหลือ ฿${user.credit})`);
        }
        const newCredit = Number(user.credit) - Number(body.totalPrice);
        await supabase.from('profiles').update({ credit: newCredit }).eq('id', user._id);
        user.credit = newCredit;
        localStorage.setItem('coffeecup_user', JSON.stringify(user));
        paymentStatus = 'paid';
      }

      const orderNumber = `CC-${Math.floor(1000 + Math.random() * 9000)}`;
      const transactionId = `TXN-${(body.paymentMethod || 'PROMPTPAY').toUpperCase()}-${Date.now()}`;

      const { data, error } = await supabase
        .from('orders')
        .insert([
          {
            order_number: orderNumber,
            user_id: user._id,
            shop_id: body.shopId,
            items: body.items,
            total_price: body.totalPrice,
            pickup_type: body.pickupType || 'immediate',
            pickup_time: body.pickupTime || 'รับทันที (10-15 นาที)',
            status: 'pending',
            payment_method: body.paymentMethod || 'promptpay',
            payment_status: paymentStatus,
            transaction_id: transactionId,
          },
        ])
        .select('*, shops(*), profiles(*)')
        .single();

      if (error) throw new Error(error.message);
      return { success: true, message: 'สั่งซื้อสำเร็จ!', order: mapOrder(data) };
    }

    // 5. เพิ่มเมนูใหม่ (ร้านค้า)
    if (endpoint === '/menu') {
      const { data, error } = await supabase
        .from('menu_items')
        .insert([
          {
            shop_id: body.shopId,
            name: body.name,
            category: body.category || 'latte',
            category_name_th: body.categoryNameTh || 'กาแฟสด',
            bean_type: body.beanType || 'Arabica',
            base_price: Number(body.basePrice),
            image: body.image,
            description: body.description || '',
            is_seasonal: Boolean(body.isSeasonal),
            is_available: true,
          },
        ])
        .select()
        .single();

      if (error) throw new Error(error.message);
      return { success: true, item: mapMenu(data) };
    }

    return { success: true };
  },

  async put(endpoint, body = {}) {
    if (endpoint.startsWith('/menu/')) {
      const id = endpoint.split('/')[2];
      const { data, error } = await supabase
        .from('menu_items')
        .update({
          name: body.name,
          category: body.category,
          base_price: Number(body.basePrice),
          image: body.image,
          description: body.description,
          is_seasonal: Boolean(body.isSeasonal),
        })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { success: true, item: mapMenu(data) };
    }

    if (endpoint.startsWith('/shops/')) {
      const id = endpoint.split('/')[2];
      const { data, error } = await supabase
        .from('shops')
        .update({
          name: body.name,
          address: body.address,
          open_time: body.openTime,
          close_time: body.closeTime,
          phone: body.phone,
          description: body.description,
        })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { success: true, shop: mapShop(data) };
    }

    return { success: true };
  },

  async patch(endpoint, body = {}) {
    // เปลี่ยนสถานะออเดอร์
    if (endpoint.startsWith('/orders/') && endpoint.endsWith('/status')) {
      const id = endpoint.split('/')[2];
      const { data, error } = await supabase
        .from('orders')
        .update({ status: body.status })
        .eq('id', id)
        .select('*, shops(*), profiles(*)')
        .single();
      if (error) throw new Error(error.message);
      return { success: true, order: mapOrder(data) };
    }

    // เปิด-ปิดการจำหน่ายเมนู
    if (endpoint.startsWith('/menu/') && endpoint.endsWith('/toggle')) {
      const id = endpoint.split('/')[2];
      const { data: current } = await supabase
        .from('menu_items')
        .select('is_available')
        .eq('id', id)
        .single();
      const { data, error } = await supabase
        .from('menu_items')
        .update({ is_available: !current?.is_available })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { success: true, item: mapMenu(data) };
    }

    return { success: true };
  },

  async delete(endpoint) {
    if (endpoint.startsWith('/menu/')) {
      const id = endpoint.split('/')[2];
      const { error } = await supabase.from('menu_items').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return { success: true };
    }
    return { success: true };
  },
};
