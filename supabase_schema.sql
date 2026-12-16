-- ============================================================================
-- Coffee Cup (ICOA) - Supabase PostgreSQL Schema & Seed Data
-- นำโค้ดทั้งหมดนี้ไปวางใน Supabase -> SQL Editor แล้วกด Run เพียงครั้งเดียว
-- ============================================================================

-- 1. เปิดใช้งาน UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. ตาราง profiles (เก็บข้อมูลผู้ใช้และเครดิต)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'shop_owner')),
  phone TEXT DEFAULT '',
  credit NUMERIC NOT NULL DEFAULT 500,
  avatar TEXT DEFAULT 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. ตาราง shops (ร้านกาแฟที่ร่วมโครงการ)
CREATE TABLE IF NOT EXISTS public.shops (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL DEFAULT 18.7904,
  lng DOUBLE PRECISION NOT NULL DEFAULT 98.9847,
  open_time TEXT DEFAULT '07:30',
  close_time TEXT DEFAULT '18:00',
  image TEXT DEFAULT 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=800',
  phone TEXT DEFAULT '053-219-010',
  rating NUMERIC DEFAULT 4.8,
  description TEXT DEFAULT '',
  is_open BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. ตาราง menu_items (รายการเมนูเครื่องดื่ม)
CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID REFERENCES public.shops(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'latte',
  category_name_th TEXT DEFAULT 'กาแฟสด',
  bean_type TEXT DEFAULT 'Arabica',
  base_price NUMERIC NOT NULL DEFAULT 60,
  image TEXT DEFAULT 'https://images.unsplash.com/photo-1541167760496-1628856ab772?w=500',
  description TEXT DEFAULT '',
  is_available BOOLEAN DEFAULT TRUE,
  is_seasonal BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. ตาราง orders (คำสั่งซื้อและการปรับแต่ง)
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_number TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  shop_id UUID REFERENCES public.shops(id) ON DELETE CASCADE NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_price NUMERIC NOT NULL DEFAULT 0,
  pickup_type TEXT DEFAULT 'immediate' CHECK (pickup_type IN ('immediate', 'scheduled')),
  pickup_time TEXT NOT NULL DEFAULT 'รับทันที (10-15 นาที)',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'ready', 'completed', 'cancelled')),
  payment_method TEXT DEFAULT 'promptpay' CHECK (payment_method IN ('promptpay', 'credit_card', 'wallet')),
  payment_status TEXT DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed')),
  transaction_id TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. ตาราง notifications (การแจ้งเตือน)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  title TEXT DEFAULT 'แจ้งเตือนสถานะออเดอร์',
  message TEXT NOT NULL,
  type TEXT DEFAULT 'order_status',
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. เปิดใช้งาน Row Level Security (RLS) แบบยืดหยุ่นสำหรับ Demo & Production
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Policy อนุญาตการอ่าน/เขียนสำหรับแอปพลิเคชัน
DROP POLICY IF EXISTS "Allow all access to profiles" ON public.profiles;
CREATE POLICY "Allow all access to profiles" ON public.profiles FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to shops" ON public.shops;
CREATE POLICY "Allow all access to shops" ON public.shops FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to menu_items" ON public.menu_items;
CREATE POLICY "Allow all access to menu_items" ON public.menu_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to orders" ON public.orders;
CREATE POLICY "Allow all access to orders" ON public.orders FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to notifications" ON public.notifications;
CREATE POLICY "Allow all access to notifications" ON public.notifications FOR ALL USING (true) WITH CHECK (true);

-- 8. เปิดใช้งาน Realtime สำหรับตาราง orders และ notifications
ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;

-- ============================================================================
-- 9. SEED DATA: ข้อมูลเริ่มต้น (ผู้ใช้ 2 บทบาท, ร้านกาแฟ 3 ร้าน, เมนู 10 รายการ/ร้าน)
-- ============================================================================

INSERT INTO public.profiles (id, email, name, role, phone, credit)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'customer@coffeecup.com', 'กิตติศักดิ์ ชัยมงคล (ลูกค้าทดสอบ)', 'customer', '081-234-5678', 650),
  ('22222222-2222-2222-2222-222222222222', 'owner@coffeecup.com', 'สมชาย คอฟฟี่มาสเตอร์ (เจ้าของร้าน)', 'shop_owner', '089-876-5432', 0)
ON CONFLICT (email) DO NOTHING;

INSERT INTO public.shops (id, name, owner_id, address, lat, lng, open_time, close_time, image, phone, rating, description)
VALUES
  ('aaaa1111-1111-1111-1111-111111111111', 'Lanna Brew Coffee (ลานนา บรูว์)', '22222222-2222-2222-2222-222222222222', '9 ถ.เวียงแก้ว ต.ศรีภูมิ อ.เมือง จ.เชียงใหม่ (ใกล้วิทยาลัยเทคนิคเชียงใหม่)', 18.7904, 98.9847, '07:30', '18:00', 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=800', '053-219-010', 4.9, 'กาแฟอาราบิก้าแท้จากดอยช้าง คั่วสดใหม่ หอมกรุ่น บรรยากาศล้านนาโมเดิร์น'),
  ('aaaa2222-2222-2222-2222-222222222222', 'Mornings & Mint Cafe (มอร์นิ่งส์ แอนด์ มิ้นท์)', '22222222-2222-2222-2222-222222222222', '15/2 ถ.นิมมานเหมินท์ ซอย 9 ต.สุเทพ อ.เมือง จ.เชียงใหม่', 18.7968, 98.9686, '08:00', '19:00', 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=800', '053-892-441', 4.8, 'คาเฟ่สไตล์มินิมอล มีเมนูกาแฟสกัดเย็น Cold Brew และ Specialty Coffee ชั้นเลิศ'),
  ('aaaa3333-3333-3333-3333-333333333333', 'Bean Theory Specialty Coffee (บีน ธีโอรี่)', '22222222-2222-2222-2222-222222222222', '42 ถ.ศิริมังคลาจารย์ ต.สุเทพ อ.เมือง จ.เชียงใหม่', 18.7925, 98.9721, '07:00', '17:30', 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=800', '053-731-998', 4.7, 'คัดสรรเมล็ดกาแฟสายพันธุ์พิเศษ Arabica และ Single Origin พร้อมบาริสต้ามืออาชีพ')
ON CONFLICT (id) DO NOTHING;

-- เพิ่มเมนู 10 รายการให้ร้าน Lanna Brew Coffee (และร้านอื่น ๆ)
INSERT INTO public.menu_items (shop_id, name, category, category_name_th, bean_type, base_price, image, description, is_seasonal)
SELECT s.id, m.name, m.category, m.category_name_th, m.bean_type, m.base_price, m.image, m.description, m.is_seasonal
FROM public.shops s
CROSS JOIN (
  VALUES
    ('Iced Vanilla Latte', 'latte', 'ลาเต้', 'Arabica', 65, 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?w=500', 'เอสเพรสโซ่ช็อตเข้มข้นผสมนมสดนุ่มละมุน พร้อมกลิ่นหอมวานิลลาฝรั่งเศส', false),
    ('Caramel Macchiato', 'specialty', 'เมนูพิเศษ', 'Arabica', 75, 'https://images.unsplash.com/photo-1485808191679-5f86510681a2?w=500', 'นมสดผสมไซรัปวานิลลา ราดด้วยเอสเพรสโซ่เข้มข้นและซอสคาราเมลหอมหวาน', false),
    ('Cold Brew Signature', 'cold_brew', 'กาแฟสกัดเย็น', 'Arabica', 70, 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?w=500', 'กาแฟสกัดเย็นนาน 18 ชั่วโมง รสชาตินุ่มนวล ดื่มง่าย ไม่เปรี้ยวฝาด', false),
    ('Honey Cinnamon Latte', 'latte', 'ลาเต้', 'Arabica', 70, 'https://images.unsplash.com/photo-1534778101976-62847782c213?w=500', 'ลาเต้ผสมน้ำผึ้งป่าแท้โรยด้วยผงซินนามอนหอมกรุ่น สดชื่นผ่อนคลาย', true),
    ('Classic Americano', 'americano', 'อเมริกาโน่', 'Arabica', 55, 'https://images.unsplash.com/photo-1551030173-122aabc4489c?w=500', 'เอสเพรสโซ่ช็อตสกัดสดผสมน้ำสะอาด กลิ่นหอมฟุ้ง รสสัมผัสคลีนสะอาด', false),
    ('Orange Americano Sparkler', 'americano', 'อเมริกาโน่', 'Arabica', 75, 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=500', 'อเมริกาโน่ผสมน้ำส้มคั้นสดแท้ 100% เปรี้ยวหวานสดชื่นตื่นตัว', true),
    ('Velvet Cappuccino', 'cappuccino', 'คาปูชิโน่', 'Arabica', 65, 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?w=500', 'โฟมนมหนานุ่มละมุน สัมผัสครีมมี่เข้ากันอย่างลงตัวกับเอสเพรสโซ่เข้ม', false),
    ('Dark Chocolate Mocha', 'mocha', 'มอคค่า', 'Arabica', 70, 'https://images.unsplash.com/photo-1578314675249-a6910f80cc4e?w=500', 'ช็อกโกแลตเข้มข้นเกรดพรีเมียมผสานกับกาแฟเอสเพรสโซ่และฟองนม', false),
    ('Double Shot Espresso', 'espresso', 'เอสเพรสโซ่', 'Arabica', 50, 'https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?w=500', 'ช็อตกาแฟเข้มข้นแบบดั้งเดิม ครีม่าสีทองหนานุ่ม บอดี้แน่นสะใจ', false),
    ('Kyoto Matcha Espresso Fusion', 'specialty', 'เมนูพิเศษ', 'Arabica', 85, 'https://images.unsplash.com/photo-1536256263959-770b48d82b0a?w=500', 'ชาเขียวมัทฉะแท้เกรดพิธีการจากญี่ปุ่น ผสานเอสเพรสโซ่แยกเลเยอร์สวยงาม', true)
) AS m(name, category, category_name_th, bean_type, base_price, image, description, is_seasonal)
WHERE NOT EXISTS (SELECT 1 FROM public.menu_items LIMIT 1);

-- เพิ่มออเดอร์ตัวอย่าง 3 รายการสำหรับทดสอบ Dashboard
INSERT INTO public.orders (order_number, user_id, shop_id, items, total_price, pickup_type, pickup_time, status, payment_method, payment_status, transaction_id)
VALUES
  (
    'CC-2041',
    '11111111-1111-1111-1111-111111111111',
    'aaaa1111-1111-1111-1111-111111111111',
    '[{"name": "Iced Vanilla Latte", "image": "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?w=500", "size": "Grande", "intensity": "medium", "intensityLabel": "ปานกลาง (2 Shots)", "sweetness": "50%", "sweetnessLabel": "หวานปกติ (50%)", "toppings": [{"name": "Caramel Syrup", "price": 15}], "notes": "ขอหวานน้อยนิดนึงครับ", "price": 95, "quantity": 1}]'::jsonb,
    95, 'immediate', 'รับทันที (10-15 นาที)', 'in_progress', 'wallet', 'paid', 'TXN-SEED-01'
  ),
  (
    'CC-2040',
    '11111111-1111-1111-1111-111111111111',
    'aaaa1111-1111-1111-1111-111111111111',
    '[{"name": "Cold Brew Signature", "image": "https://images.unsplash.com/photo-1517701604599-bb29b565090c?w=500", "size": "Grande", "intensity": "medium", "intensityLabel": "ปานกลาง (2 Shots)", "sweetness": "0%", "sweetnessLabel": "0% (ไม่หวาน)", "toppings": [], "notes": "", "price": 70, "quantity": 1}]'::jsonb,
    70, 'scheduled', '14:30 น.', 'ready', 'promptpay', 'paid', 'TXN-SEED-02'
  ),
  (
    'CC-2039',
    '11111111-1111-1111-1111-111111111111',
    'aaaa1111-1111-1111-1111-111111111111',
    '[{"name": "Caramel Macchiato", "image": "https://images.unsplash.com/photo-1485808191679-5f86510681a2?w=500", "size": "Venti", "intensity": "dark", "intensityLabel": "เข้ม (3 Shots)", "sweetness": "50%", "sweetnessLabel": "หวานปกติ (50%)", "toppings": [{"name": "Whipped Cream", "price": 15}], "notes": "", "price": 115, "quantity": 1}]'::jsonb,
    115, 'immediate', 'รับทันที', 'completed', 'credit_card', 'paid', 'TXN-SEED-03'
  )
ON CONFLICT (order_number) DO NOTHING;
