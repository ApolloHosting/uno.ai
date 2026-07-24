# 🎲 uno.ai — Official AI Referee & Rule Engine

An instant mobile AI Referee for all official Mattel UNO card game variants (**Classic**, **UNO Flip!**, **Show 'Em No Mercy**, **UNO All Wild**, **UNO Attack**, **UNO Flex**, and **UNO Express**).

![uno.ai Banner](public/icons/icon-192.png)

## ✨ Key Features

- **📖 7 Official Rulebook Datasets**: Powered by direct RAG vector search across official Mattel PDF rule booklets.
- **📷 Camera Card Rule Scanner (Lens Scan)**: Point smartphone camera or webcam at any card to instantly detect the card and display its official rule.
- **🤖 Phoebus-Nova AI Referee Pipeline**: Multi-agent pipeline (Agent A Router → Agent B RAG Vector Engine → Agent C Tavily Fallback → Agent D Synthesizer).
- **🎨 Tactile Paper Grain Design System**: Warm felt paper texture, rich-text response formatting (BOLD, italics, underline), and mobile-first responsive layout.
- **🛡️ High Security**: Strict backend API key isolation, CORS restrictions, rate limiting, and prompt injection defense.

---

## 🛠️ Tech Stack

- **Frontend**: HTML5, Vanilla CSS, TailwindCSS, JavaScript (ES6+), WebCam `getUserMedia` API
- **Backend**: Node.js, Express.js, RAG Vector Search Engine
- **AI Model**: Phoebus-Nova / OpenRouter Nemotron 9B
- **Deployment**: Vercel / Render / Amazon Appstore APK

---

## 🚀 Quick Start (Local Development)

1. **Clone the repository**:
   ```bash
   git clone https://github.com/YOUR-USERNAME/uno-ai.git
   cd uno-ai
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Create a `.env` file in the root directory:
   ```env
   PORT=3000
   OPENROUTER_API_KEY=your_openrouter_api_key_here
   NEMOTRON_MODEL=nvidia/nemotron-nano-9b-v2:free
   ```

4. **Run Dev Server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser!

---

## 🌐 Deploy to Vercel / Render (Free)

This project includes a pre-configured `vercel.json` for 1-click free serverless deployment on Vercel or Render.

1. Push code to GitHub.
2. Connect repository to [Vercel](https://vercel.com) or [Render](https://render.com).
3. Set environment variable `OPENROUTER_API_KEY`.
4. Deploy!

---

## 📜 License

MIT License © uno.ai Team
