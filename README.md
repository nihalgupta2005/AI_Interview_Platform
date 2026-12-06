# 🎤 AI Interview Platform

An AI-powered interview platform that conducts automated technical interviews with real-time video, speech recognition, and AI-generated questions based on the candidate's resume.

## ✨ Features

- **📄 Resume Upload** - Upload PDF resumes that get parsed and analyzed
- **🎥 Live Video Interview** - WebRTC-based video streaming between candidate and monitor
- **🎤 Speech Recognition** - Browser-native Web Speech API for real-time transcription
- **🤖 AI Interviewer** - Generates contextual questions based on resume and conversation
- **📊 AI Report Generation** - Comprehensive candidate evaluation upon interview termination
- **🔊 Text-to-Speech** - AI responses are spoken aloud to the candidate 

## 🏗️ Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React, Vite, Tailwind CSS |
| Backend | Node.js, Express, Socket.io |
| Database | MongoDB (with in-memory fallback) |
| AI | OpenRouter API (Gemini, Llama, Qwen, Mistral) |
| Video | WebRTC via simple-peer |
| Speech | Web Speech API (browser-native) |

## 📁 Project Structure

```
minor/
├── client/                 # React Frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── UploadResume.jsx    # Resume upload page
│   │   │   ├── InterviewRoom.jsx   # Candidate interview view
│   │   │   └── MonitorView.jsx     # Interviewer monitor view
│   │   ├── index.css              # Global styles
│   │   └── main.jsx               # App entry point
│   └── package.json
│
├── server/                 # Node.js Backend
│   ├── services/
│   │   └── aiService.js           # AI question/report generation
│   ├── models/
│   │   └── Session.js             # MongoDB session model
│   ├── server.js                  # Express + Socket.io server
│   └── package.json
│
└── README.md  ( ready)
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn
- OpenRouter API key (free tier available)
- MongoDB (optional - has in-memory fallback)

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd minor
   ```

2. **Install server dependencies**
   ```bash
   cd server
   npm install
   ```

3. **Install client dependencies**
   ```bash
   cd ../client
   npm install
   ```

4. **Configure environment variables**
   
   Create `.env` file in the `server/` directory:
   ```env
   OPENROUTER_API_KEY=your_openrouter_api_key_here
   MONGODB_URI=mongodb://localhost:27017/ai-interview  # Optional
   PORT=5000
   ```

   > 💡 Get a free API key at [openrouter.ai](https://openrouter.ai)

### Running the Application

1. **Start the backend server**
   ```bash
   cd server
   npm start
   # or with dotenv: npx dotenv -- node server.js
   ```
   Server runs on `http://localhost:5000`

2. **Start the frontend development server**
   ```bash
   cd client
   npm run dev
   ```
   Client runs on `http://localhost:5173`

## 📖 Usage

### For Interviewers (HR/Recruiter)

1. Open `http://localhost:5173`
2. Upload the candidate's resume (PDF)
3. Copy the generated **Candidate Link**
4. Open the **Monitor Dashboard** in a new tab
5. Share the candidate link with the interviewee
6. Watch the live interview and transcript
7. Click **"Terminate & Get Report"** to end and get AI evaluation

### For Candidates

1. Open the interview link provided by the recruiter
2. Allow camera and microphone permissions
3. Click **"Start Recording"** to speak
4. Click **"Stop Recording"** when done speaking
5. Wait for AI to respond, then repeat
6. Type responses using the text input as an alternative

## 🔧 Configuration

### AI Models (Rate Limit Fallback)

The system automatically rotates through free AI models if rate limited:
1. Google Gemini 2.0 Flash
2. Meta Llama 3.2
3. Qwen 2
4. Mistral 7B

### Browser Compatibility

| Feature | Chrome | Firefox | Edge | Safari |
|---------|--------|---------|------|--------|
| WebRTC | ✅ | ✅ | ✅ | ✅ |
| Web Speech API | ✅ | ⚠️ | ✅ | ⚠️ |
| TTS | ✅ | ✅ | ✅ | ✅ |

> ⚠️ Web Speech API works best in Chrome/Edge

## 🐛 Troubleshooting

| Issue | Solution |
|-------|----------|
| Microphone not working | Check browser permissions, reload page |
| Video not showing | Ensure both candidate and monitor are connected |
| AI not responding | Check OpenRouter API key and rate limits |
| MongoDB error | App will use in-memory storage as fallback |

## 📝 License

MIT License - See [LICENSE](LICENSE) for details.

---
This Project helps you to build confidence and make actual interview much easier.
Built with ❤️ using React, Node.js, and AI .
