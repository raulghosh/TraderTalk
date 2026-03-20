# Plasma Trading Memory (Trader Talk)

Plasma is an intelligent trading journal and dashboard that connects directly to your live Charles Schwab account. It replaces manual spreadsheets by automatically fetching your positions and transaction history, and it features a conversational AI assistant powered by Google Gemini to help you query and analyze your portfolio using natural language.

---

## 🚀 Features

### 1. Live Schwab Connectivity
- **OAuth2 Integration:** Fully secure, server-side OAuth2 flow with Charles Schwab's Trader API.
- **Auto-Refreshing Tokens:** Access tokens are managed securely via encrypted `httpOnly` cookies and refreshed automatically.
- **Live Data:** Fetches real-time equity, cash balances, open positions, and recent transactions.

### 2. Interactive Dashboard & Journal
- **Account Overview:** Visualizes your portfolio value over time using high-performance charts (`lightweight-charts`).
- **Positions View:** Expandable details for all live equities and options currently held.
- **Trade History:** Searchable and filterable table of your past transactions (up to 6 months).

### 3. Gemini Chat Assistant (RAG)
- **Talk to Your Data:** Plasma retrieves your live balances, open positions, and recent trades, passing them as context to the Gemini 1.5 model.
- **Natural Language Recall:** Ask questions like:
  - *"What are my current open positions?"*
  - *"How much cash do I have available?"*
  - *"Show me my recent trades for NVDA."*

---

## 🛠 Tech Stack

- **Framework:** [Next.js](https://nextjs.org/) (App Router)
- **Styling:** Vanilla CSS (Dark mode, glassmorphism UI)
- **Charts:** [Lightweight Charts](https://tradingview.github.io/lightweight-charts/) (TradingView)
- **Brokerage API:** [Charles Schwab Trader API](https://developer.schwab.com/)
- **AI Model:** [Google Gemini API](https://aistudio.google.com/)

---

## 💻 Local Development Setup

### 1. Prerequisites
- Node.js (v18+)
- A Charles Schwab Developer Account (with a registered app)
- A Google Gemini API Key

### 2. Installation
Clone the repository and install dependencies:
\`\`\`bash
npm install
\`\`\`

### 3. Environment Variables
Create a \`.env.local\` file in the root of the project. **Never commit this file to version control.**

\`\`\`env
# Schwab API Credentials
SCHWAB_APP_KEY="your_schwab_app_key"
SCHWAB_APP_SECRET="your_schwab_app_secret"
# Must match your Schwab App exactly (use 127.0.0.1 for local testing)
SCHWAB_CALLBACK_URL="https://127.0.0.1:3000/api/schwab/callback"

# Secret used to encrypt token cookies (must be 32 characters long)
COOKIE_ENCRYPTION_SECRET="your_32_character_secret_string_here"

# Google Gemini API
GEMINI_API_KEY="your_gemini_api_key"
\`\`\`

### 4. Running the App
Start the development server:
\`\`\`bash
npm run dev
\`\`\`

Open your browser to \`http://localhost:3000\`.

> **Note on Schwab OAuth locally:** Schwab requires `https` for callback URLs. When running locally via `http://localhost:3000`, the initial redirect from Schwab will attempt to load `https://127.0.0.1/...`. Safari/Chrome will fail to load this page. When this happens, simply manually edit your browser's address bar: change `https://127.0.0.1/` to `http://localhost:3000/api/schwab/callback`, keep the rest of the URL intact, and press Enter to complete the login loop.

---

## 🔒 Security
- All API keys and secrets are loaded securely from your local environment.
- Access and Refresh tokens for Schwab are encrypted server-side before being written to the client as strictly `httpOnly` cookies.
- No sensitive keys are exposed to the client-side browser logic.
