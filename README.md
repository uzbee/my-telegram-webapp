# Raqamli Mahsulot — Telegram Web App

Bu loyiha 4 belgili Instagram username’larni ko‘rish va to‘lov usullarini tanlash uchun mobilga mos Telegram Web App. Do‘konga kirish uchun har bir foydalanuvchi o‘z username va paroli bilan hisob ochadi. Kirgandan so‘ng neon-glass profil, qidiruv va kartochka orqali demo to‘lov oynasi ishlaydi. Profil tepasidagi ☰ tugmasi Instagram uslubidagi **Sozlamalar va faollik** oynasini ochadi. **Keshbek hisobi** har bir foydalanuvchiga barqaror referal havola beradi: har 20 ta taklif uchun $5 chegirma hisoblanadi va savat/to‘lovda qo‘llanishi mumkin. Ochiq do‘konda yakuniy sotuv narxlari ko‘rinadi. Boshlang‘ich narxlarga bir marta `+$40` qo‘shilgan. Narxlarni o‘zgartirish faqat admin panel orqali, `ADMIN_PASSWORD` bilan himoyalangan.

Ma’lumotlar serverda saqlanadi. Admin narxni o‘zgartirsa, yangi qiymat bazada saqlanadi va admin panelda darhol ko‘rinadi. Do‘kon kartochkalari 4 ustunda, qora va oltin mavzuda chiqadi. Premium username’lar bazadagi `is_premium` belgisi orqali chiqadi. `c77r` mavjud narxini saqlaydi, `o222` va `77xx` esa admin narx qo‘ymaguncha `Kelishuv` deb ko‘rinadi. To‘lov rekvizitlari bazada saqlanadi, `public/payments.js` zaxira DEMO qiymatlarni beradi.

## Mahalliy ishga tushirish

Node.js 22 yoki undan yuqori versiya kerak.

```bash
npm install
export ADMIN_PASSWORD='kuchli-maxfiy-parol'
export DB_PATH=./data/app.db
npm start
```

Brauzerda oching: [http://127.0.0.1:3000](http://127.0.0.1:3000)

- Do‘kon: `/` (birinchi marta login yoki ro‘yxatdan o‘tish; keyin sessiya cookie, token va Telegram ID orqali saqlanadi)
- Admin panel: `/admin`
- Holat tekshiruvi: `/api/health`

`ADMIN_PASSWORD` o‘rnatilmasa, admin panel va barcha yozish API lari `401` qaytaradi.

Birinchi ishga tushganda `data/usernames.json` dagi 4 648 ta username server bazasiga yoziladi. Keyingi ishga tushirishlar mavjud narxlarni qayta yozmaydi.

Saqlash tartibi:

- `DATABASE_URL` berilsa, Postgres ishlatiladi.
- Aks holda SQLite ishlatiladi. Fayl yo‘li `DB_PATH` orqali beriladi, standart qiymat `./data/app.db`.

## GitHub’ga joylash

Repozitoriy: [https://github.com/uzbee/my-telegram-webapp](https://github.com/uzbee/my-telegram-webapp)

```bash
git clone https://github.com/uzbee/my-telegram-webapp.git
cd my-telegram-webapp
git add .
git commit -m "Username Bozori Telegram Web App"
git push origin main
```

Agar kod arxivdan ochilgan bo‘lsa:

```bash
tar -xzf my-telegram-webapp.tar.gz
cd my-telegram-webapp
git init
git remote add origin https://github.com/uzbee/my-telegram-webapp.git
git add .
git commit -m "Username Bozori Telegram Web App"
git branch -M main
git push -u origin main
```

`.env`, `node_modules` va `data/app.db` ni GitHub’ga yuklamang.

## Render’da 24/7 joylash

1. [https://dashboard.render.com](https://dashboard.render.com) ga kiring.
2. **New +** → **Blueprint** ni tanlang va GitHub’dagi `uzbee/my-telegram-webapp` repozitoriyni ulang.
3. Render `render.yaml` ni o‘qiydi va Web Service yaratadi.
4. `ADMIN_PASSWORD` Blueprint orqali avtomatik yaratiladi. Uni Render → service → **Environment** bo‘limidan nusxa oling. Bu parol admin panel uchun kerak.
5. Health check manzili: `/api/health`.
6. Deploy tugagach, Render HTTPS manzil beradi, masalan `https://my-telegram-webapp.onrender.com`.

### Free tarif, disk va 24/7 haqida muhim eslatma

Render **Free** Web Service faollik bo‘lmasa uxlab qoladi. Uyg‘onishi bir necha soniya yoki undan ko‘proq vaqt olishi mumkin. Free tarifda fayl tizimi ham **vaqtinchalik**: redeploy yoki restart dan keyin SQLite fayli yo‘qoladi va admin kiritgan narxlar qayta seedagi boshlang‘ich qiymatlarga tushishi mumkin.

Narx o‘zgarishlari saqlanishi va ilova 24/7 ochiq turishi uchun quyidagilardan birini qiling:

1. **Pullik instance + persistent disk.** `render.yaml` hozir `starter` tarif va `/var/data` diskini ulaydi. `DB_PATH=/var/data/app.db` shu diskka yozadi.
2. **Render Postgres.** Postgres yarating, Web Service Environment ga `DATABASE_URL` ni qo‘ying. Bu holda disk shart emas, narxlar bazada qoladi.

Agar faqat Free tarifda sinab ko‘rmoqchi bo‘lsangiz, `render.yaml` dagi `disk` blokini olib tashlang va `plan` ni `free` qiling. Bu holatda 24/7 ishlash va doimiy saqlash kafolatlanmaydi.

Postgres ishlatilsa, `DATABASE_URL` SQLite’dan ustun turadi.

## Telegram @BotFather ga ulash

1. Telegram’da [@BotFather](https://t.me/BotFather) ni oching.
2. Botingizni tanlang yoki `/newbot` bilan yangi bot yarating.
3. Web App tugmasi uchun:
   - `/mybots` → botingiz → **Bot Settings** → **Menu Button** → **Configure menu button**
   - HTTPS manzilni kiriting, masalan `https://my-telegram-webapp.onrender.com`
   - Tugma nomini yozing, masalan `Raqamli Mahsulot`
4. Yoki `/newapp` orqali Web App yarating va shu HTTPS URL ni bering.
5. Botni ochib menyu tugmasini bosing. Ilova Telegram ichida ochiladi.

Faqat `https://` manzil ishlaydi. `http://127.0.0.1:3000` Telegram Web App uchun yaramaydi.

Kartochka ochilganda to‘lov usuli tanlanadi va `https://t.me/cabror` chati username hamda tanlangan usul bilan ochiladi. Ochiq xabarda narx yozilmaydi. To‘lov rekvizitlari hozircha DEMO.

## Admin panel

`/admin` sahifasi do‘kon (`/`) bilan bir xil 4 ustunli neon kartochkalar, sarlavha, hamburger menyu va oltin `Premium` tugmasidan foydalanadi. Tahrirlash faqat shu sahifada qoladi.

`/admin` sahifasida:

- `Admin rejimi · tahrirlash` yozuvi va oltin `Xaridor ko‘rinishi` tugmasi
- qidiruv paneli o‘rnida `+ Username qo‘shish`, `Rekvizitlarni tahrirlash` va `Ommaviy narx`
- yig‘ilgan `Qidirish` orqali username, holat va `L`/`N`/`M`/`NL` filtrlari
- standart `4L` katalog, menyudan `3L` va `Premium`
- kartochkani bosib username, narx, eski narx, Premium, 1-qator pin va holatni tahrirlash
- tanlangan narx oralig‘ida `+$`, `-$` yoki `%` bilan ommaviy yangilash
- yangi username qo‘shish yoki e’lonni ikki marta tasdiqlab o‘chirish

Sotilgan username’lar ochiq do‘konda ko‘rinmaydi. Ochiq `/api/usernames` javobida yakuniy `price` va `price_display` bor, `old_price` esa yashirin qoladi.
