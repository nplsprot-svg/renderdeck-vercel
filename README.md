# RenderDeck (Vercel + GitHub Actions Auto-Detect 15-Job Renderer)

Web studio untuk render semua jenis motion (**Remotion**, **HyperFrames**, **HTML/Canvas/Three.js/p5.js**, **Lottie JSON**, dan **Manim Python**) secara otomatis tanpa pilih engine manual — cukup upload `.zip`, file tunggal, tempel kode, atau masukkan link repo GitHub. Paralelisme dikunci maksimal **15 job** agar 5 slot publik tersisa untuk repo lain.

## Cara Deploy di Vercel

1. Import repo ini di [vercel.com/new](https://vercel.com/new).
2. Tambahkan **Environment Variables**:
   - `GITHUB_TOKEN`: GitHub PAT dengan izin `repo` dan `workflow`
   - `GITHUB_OWNER`: username GitHub kamu (`nplsprot-svg`)
   - `GITHUB_REPO`: `renderdeck-vercel`
   - `GITHUB_BRANCH`: `main`
   - `RENDER_ACCESS_KEY` *(opsional)*: PIN/password akses render
3. Klik **Deploy**.

## Cara Kerja Auto-Detect
- **Upload `.zip` (maks. ~3,5 MB, tanpa `node_modules`)**: Runner otomatis mengekstrak ZIP, membaca `package.json` + `Root.tsx` (Remotion), `hyperframes`, `.py` (Manim), `.json` (Lottie), atau `index.html` (HTML/Canvas/WebGL), sekaligus mendeteksi resolusi, FPS, total frame, dan file audio.
- **Link Repo GitHub publik**: Gunakan kolom URL repo untuk proyek besar (> 3,5 MB, misalnya yang berisi file audio WAV besar).
