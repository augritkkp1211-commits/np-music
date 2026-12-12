# NP MUSIC — ระบบเปิดเพลงส่วนกลางโรงเรียน

โปรเจกต์เว็บแอป React + Vite + Supabase สำหรับให้ **เครื่องหลักเครื่องเดียว** เล่นเพลงผ่าน YouTube Embedded Player และให้โทรศัพท์เครื่องอื่นสแกน QR เพื่อเพิ่มเพลงเข้าคิว โดยโทรศัพท์ผู้ใช้ไม่เล่นเสียง

## สิ่งที่มีในโปรเจกต์
- หน้า Main Player พร้อม QR Code, Now Playing, คิวเพลง และปุ่ม Play/Pause/Next/ลบ
- หน้า Guest สำหรับค้นหาเพลง (เมื่อใส่ YouTube API key), วางลิงก์ YouTube, ใส่ชื่อผู้ส่ง และดูคิวแบบเรียลไทม์
- Supabase Postgres + Realtime และ RPC สำหรับเพิ่มเพลง/เปลี่ยนเพลง
- จำกัดการส่งเพลง 3 เพลงต่ออุปกรณ์ต่อ 60 วินาที และป้องกันเพลงซ้ำในคิว
- ระบบล็อกอินผู้ดูแลด้วย Supabase Auth
- ใช้ YouTube IFrame Player API ตามรูปแบบการฝังวิดีโอ ไม่ดาวน์โหลดหรือแยกไฟล์เสียง

## 1. เตรียม Supabase
1. ไปที่ https://supabase.com/ แล้วสร้างโปรเจกต์
2. เข้า **Project Settings → API** แล้วคัดลอก Project URL และ `anon` public key
3. เปิด **SQL Editor → New query** แล้วนำเนื้อหาทั้งหมดจาก `supabase/schema.sql` ไปรัน
4. ไปที่ **Authentication → Users → Add user** สร้างบัญชีอีเมล/รหัสผ่านสำหรับผู้ดูแล
5. คัดลอก UUID ของผู้ใช้ที่สร้าง แล้วเปิด **Table Editor → admins → Insert row** ใส่ `user_id` เป็น UUID นั้น (ห้ามนำ service_role key มาใส่ในเว็บ)

## 2. ตั้งค่าโปรเจกต์
```bash
cp .env.example .env
```
แก้ `.env`:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
VITE_YOUTUBE_API_KEY=
```
ไม่จำเป็นต้องมี YouTube API Key หากเพิ่มเพลงด้วยการวาง URL โดยตรง หากต้องการค้นหาจากชื่อเพลง:
- สร้างโปรเจกต์ใน https://console.cloud.google.com/
- เปิดใช้ **YouTube Data API v3**
- สร้าง API key และตั้งค่า Application restrictions เป็น Websites พร้อมระบุโดเมนเว็บไซต์จริง
- ใส่ key ใน `VITE_YOUTUBE_API_KEY` แล้ว build ใหม่
- API key ที่ฝั่งเว็บมองเห็นได้เสมอ จึงต้องจำกัดโดเมนและ quota ใน Google Cloud

## 3. รันในเครื่อง
ติดตั้ง Node.js รุ่น LTS ก่อน จากนั้นในโฟลเดอร์โปรเจกต์:
```bash
npm install
npm run dev
```
เปิด URL ที่ Vite แสดง เช่น `http://localhost:5173`
- `/admin/login` สำหรับเข้าสู่ระบบผู้ดูแล
- `/admin` สำหรับเครื่องหลัก
- `/join/<room-id>` สำหรับโทรศัพท์ผู้ใช้งาน (QR จะสร้าง URL นี้ให้อัตโนมัติ)

## 4. นำขึ้นออนไลน์
วิธีแนะนำคือ Vercel:
1. อัปโหลดโฟลเดอร์นี้ขึ้น GitHub
2. เข้า https://vercel.com/ แล้ว Import repository
3. Framework เลือก Vite, Build command `npm run build`, Output directory `dist`
4. เพิ่ม Environment Variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` และ `VITE_YOUTUBE_API_KEY` (ถ้ามี)
5. Deploy แล้วเปิดโดเมนที่ได้ จากนั้นเปิด `/admin/login` บนเครื่องหลักและล็อกอิน
6. เปิด `/admin` ค้างไว้ ต่อเสียงเครื่องหลักเข้าลำโพง และอนุญาตให้เบราว์เซอร์เล่นเสียง
7. QR บนเครื่องหลักจะใช้โดเมนออนไลน์จริง ให้โทรศัพท์สแกนเพื่อเข้าหน้าเพิ่มเพลง

## 5. ข้อควรรู้ก่อนใช้งานจริง
- **Autoplay:** เบราว์เซอร์อาจบล็อกเสียงอัตโนมัติจนกว่าจะมีการแตะ Play ครั้งแรก ให้ผู้ดูแลกด Play หนึ่งครั้งหลังเปิดหน้าเครื่องหลัก
- **การเล่นเพลง:** YouTube อาจปฏิเสธการฝังบางวิดีโอ (เช่น เจ้าของปิดการฝัง, เนื้อหาบางประเภท หรือข้อจำกัดภูมิภาค) ระบบจะแจ้งข้อผิดพลาด; ควรใช้วิดีโอที่อนุญาตให้ฝัง
- **ค้นหาเพลง:** การค้นหาต้องใช้ YouTube Data API key; การวางลิงก์ใช้งานได้โดยไม่ต้องใช้ key
- **เครือข่าย:** เครื่องหลักและโทรศัพท์ต้องเชื่อมอินเทอร์เน็ตเพื่อใช้ Supabase Realtime
- **สิทธิ์:** ห้ามเปิดเผย Supabase `service_role` key ในไฟล์ `.env` ฝั่ง Vite หรือ GitHub
- **เสียง:** ระบบนี้เล่น YouTube แบบ embedded player จึงมีภาพวิดีโอใน iframe (ซ่อนไว้ใน UI); เป็นการฝัง YouTube ไม่ใช่การแยกเสียงออกจากวิดีโอ

## โครงสร้าง
```text
np-music/
├── public/
│   ├── school-logo.png
│   └── cover-default.svg
├── src/
│   ├── App.jsx
│   ├── main.jsx
│   ├── supabase.js
│   └── style.css
├── supabase/schema.sql
├── .env.example
├── index.html
└── package.json
```

## ขอบเขต MVP
นี่คือโปรเจกต์ MVP ที่รันได้และเชื่อมฐานข้อมูลจริงหลังตั้งค่า Supabase แล้ว แต่ก่อนใช้ในงานโรงเรียนจริงควรทดสอบกับบัญชี/เครือข่ายของโรงเรียน, ตั้งค่า rate limit เพิ่มที่ edge/server layer, และทดสอบวิดีโอที่อนุญาตให้ฝัง การสร้างห้องอัตโนมัติทำเมื่อผู้ดูแลเปิดหน้าเครื่องหลักและยังไม่มีห้อง active
