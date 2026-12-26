# HSC প্রশ্ন বিল্ডার — VPS + Docker + Cloudflare প্রোডাকশন ডিপ্লয়মেন্ট গাইড

এই গাইড অনুসরণ করে নন-শেয়ার্ড Ubuntu/Debian VPS-এ Docker, Caddy (Auto-HTTPS) এবং Cloudflare (`Full (strict)`) দিয়ে নিরাপদে `hsc-qbuilder` লঞ্চ করতে পারবেন।

---

## ধাপ ১: VPS ফায়ারওয়াল (UFW) সেটআপ
সার্ভারে SSH দিয়ে লগইন করে কেবল `22` (SSH), `80` (HTTP) এবং `443` (HTTPS) পোর্ট খোলা রাখুন (পোর্ট `3000` কখনো পাবলিকভাবে খুলবেন না):

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

---

## ধাপ ২: Docker ও Caddy ইনস্টল (প্রথমবার)
```bash
# Docker Engine + Compose plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER

# Caddy (Auto-HTTPS reverse proxy)
sudo apt update && sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
```

---

## ধাপ ৩: `.env.production` ফাইল তৈরি ও পারমিশন লক
প্রজেক্ট ফোল্ডারে গিয়ে `.env.production.example` থেকে `.env.production` তৈরি করুন এবং আসল ভ্যালু বসান:

```bash
cp .env.production.example .env.production
nano .env.production
chmod 600 .env.production
```

> **সতর্কতা:** `.env.production` কখনো Git-এ কমিট করবেন না। `SUPABASE_SERVICE_ROLE_KEY` ও `AI_API_KEY` কেবল runtime-এ `env_file` দিয়ে কন্টেইনারে যায়।

---

## ধাপ ৪: Supabase SQL মাইগ্রেশন ও প্রথম অ্যাডমিন সেটআপ
1. Supabase Dashboard → **SQL Editor**-এ `supabase/migrations/20261225_admin_and_pricing.sql` ফাইলের পুরো SQL পেস্ট করে **Run** করুন।
2. আপনার অ্যাকাউন্ট তৈরি করার পর SQL Editor-এ নিচের কমান্ডটি চালিয়ে নিজেকে `admin` করুন (`YOUR_EMAIL_HERE` বদলে আপনার ইমেইল দিন):
   ```sql
   UPDATE public.profiles
   SET role = 'admin'
   WHERE id = (SELECT id FROM auth.users WHERE email = 'YOUR_EMAIL_HERE' LIMIT 1);
   ```

---

## ধাপ ৫: Docker বিল্ড ও রান
`NEXT_PUBLIC_SUPABASE_URL` ও `NEXT_PUBLIC_SUPABASE_ANON_KEY` বিল্ড-টাইমে পাস করতে `--env-file .env.production` দিয়ে রান করুন:

```bash
docker compose --env-file .env.production up -d --build
```

হেলথচেক যাচাই করুন:
```bash
curl -s http://127.0.0.1:3000/api/health
# প্রত্যাশিত উত্তর: {"status":"ok"}
```

---

## ধাপ ৬: Caddy রিভার্স প্রক্সি ও Cloudflare DNS/SSL
1. `Caddyfile.example` থেকে `/etc/caddy/Caddyfile`-এ কপি করে `yourdomain.com` বদলে আপনার ডোমেইন দিন:
   ```bash
   sudo cp Caddyfile.example /etc/caddy/Caddyfile
   sudo nano /etc/caddy/Caddyfile
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```
2. **Cloudflare Dashboard:**
   - **DNS Records:** `@` (root) এবং `www`-এর জন্য `A` রেকর্ড দিয়ে আপনার VPS IPv4 বসান (`Proxied` / Orange Cloud চালু রাখতে পারেন)।
   - **SSL/TLS → Overview:** **`Full (strict)`** নির্বাচন করুন।
   - **SSL/TLS → Edge Certificates:** `Always Use HTTPS` চালু করুন।

---

## ধাপ ৭: Supabase Auth URL আপডেট
Supabase Dashboard → **Authentication → URL Configuration**:
- **Site URL:** `https://yourdomain.com`
- **Redirect URLs:**
  - `https://yourdomain.com/auth/callback`
  - `https://yourdomain.com/**`

---

## ধাপ ৮: দৈনন্দিন লগ, আপডেট ও ব্যাকআপ কমান্ড
```bash
# লাইভ লগ দেখা
docker compose logs -f --tail=100 hsc-qbuilder

# কন্টেইনার স্ট্যাটাস ও হেলথ দেখা
docker compose ps

# নতুন কোড আপডেট করে জিরো-ঝামেলায় রিবিল্ড
git pull origin main
docker compose --env-file .env.production up -d --build

# অব্যবহৃত পুরোনো Docker ইমেজ পরিষ্কার
docker image prune -f
```

> **ডেটাবেজ ব্যাকআপ:** Supabase Pro-তে Daily Automated Backups চালু থাকে; Free টিয়ারে সপ্তাহে একবার Supabase Dashboard বা `pg_dump` দিয়ে ব্যাকআপ নিন।
