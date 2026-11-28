# RenderDeck (Vercel + GitHub Actions 15-Job Motion Renderer)

Web studio untuk render berbagai jenis motion (**HTML/Canvas/Three.js/p5.js**, **Lottie JSON**, **Manim Python**, **Remotion**, dan **HyperFrames**) menggunakan GitHub Actions yang dikunci maksimal **15 job paralel** agar 5 slot publik tersisa aman untuk repo lain.

## Cara Deploy di Vercel (5 Menit)

1. Push folder ini ke repo GitHub publik (mis. `nplsprot-svg/renderdeck-vercel`).
2. Buka [vercel.com/new](https://vercel.com/new) → **Import** repo tersebut.
3. Di bagian **Environment Variables**, tambahkan:
   - `GITHUB_TOKEN`: GitHub PAT dengan izin `repo` dan `workflow`
   - `GITHUB_OWNER`: username GitHub kamu (mis. `nplsprot-svg`)
   - `GITHUB_REPO`: nama repo ini (mis. `renderdeck-vercel`)
   - `GITHUB_BRANCH`: `main`
   - `RENDER_ACCESS_KEY` *(opsional)*: PIN/password kalau mau mengunci tombol render
4. Klik **Deploy** (tanpa perlu build command khusus, langsung jalan).

## Cara Pakai
- **HTML / Canvas / Three.js / Lottie / Manim**: Upload file atau tempel kode langsung di website → klik **Mulai render** → server otomatis commit ke folder `jobs/` dan menjalankan hingga 15 runner GitHub Actions.
- **Unduh hasil**: Buka tab **Antrean & Unduh** → klik **Unduh ZIP** (langsung mengunduh lewat signed URL tanpa harus login GitHub).
