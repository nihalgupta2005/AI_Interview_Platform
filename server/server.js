const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const cors = require('cors');
const socketIo = require('socket.io');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
require('dotenv').config();

// Models
const Session = require('./models/Session');
const Interaction = require('./models/Interaction');

// App Setup
const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
            process.env.CLIENT_URL
        ].filter(Boolean), // Restrict to known frontend origins
        methods: ["GET", "POST"]
    }
});

app.use(cors());
app.use(express.json());

// Database Connection
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/drdo_interview_mvp';
let dbConnected = false;
mongoose.connect(MONGO_URI)
    .then(() => {
        console.log('MongoDB Connected');
        dbConnected = true;
    })
    .catch(err => console.error('MongoDB Connection Error (Running in Fallback Mode):', err.message));

// In-Memory Store for Fallback
const memoryStore = {
    sessions: {},
    interactions: []
};

// Multer Setup with file size limit (5MB)
const upload = multer({
    dest: 'uploads/',
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

// Routes
app.get('/', (req, res) => {
    res.send('AI Interviewer Server Running');
});

// Flow A: The Setup - Recruiter Uploads Resume
app.post('/api/upload', upload.single('resume'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const dataBuffer = await fsPromises.readFile(req.file.path);
        const data = await pdfParse(dataBuffer);
        const resumeText = data.text;

        // Clean up temp file
        await fsPromises.unlink(req.file.path);

        const sessionData = {
            candidateName: req.body.candidateName || 'Candidate',
            resumeText: resumeText,
            status: 'pending',
            createdAt: new Date()
        };

        let sessionId;

        if (dbConnected) {
            const newSession = new Session(sessionData);
            await newSession.save();
            sessionId = newSession._id;
        } else {
            console.log("Using In-Memory Store for Session");
            sessionId = new mongoose.Types.ObjectId().toString(); // Generate fake ID
            memoryStore.sessions[sessionId] = { ...sessionData, _id: sessionId };
        }

        res.json({
            sessionId: sessionId,
            inviteLink: `/interview/${sessionId}`
        });

    } catch (error) {
        console.error('Upload Error:', error);
        res.status(500).json({ error: 'Failed to process resume' });
    }
});

// Socket.io Logic
const { generateNextQuestion, gradeResponse, generateInterviewReport } = require('./services/aiService');

// Helper to validate MongoDB ObjectId format
const isValidObjectId = (id) => {
    if (!id || typeof id !== 'string') return false;
    return /^[a-fA-F0-9]{24}$/.test(id);
};

io.on('connection', (socket) => {
    console.log('New client connected:', socket.id);

    // Join Rooms & Presence Logic
    socket.on('join-monitor', (sessionId) => {
        if (!isValidObjectId(sessionId)) {
            console.log(`Invalid sessionId rejected: ${sessionId}`);
            socket.emit('error', 'Invalid session ID');
            return;
        }
        socket.join(sessionId);
        socket.join(`${sessionId}-monitor`);
        console.log(`Monitor joined session: ${sessionId}`);
        // Notify candidate that monitor is here (trigger connection)
        io.to(sessionId).emit('monitor-connected');
    });

    socket.on('join-interview', (sessionId) => {
        if (!isValidObjectId(sessionId)) {
            console.log(`Invalid sessionId rejected: ${sessionId}`);
            socket.emit('error', 'Invalid session ID');
            return;
        }
        socket.join(sessionId);
        console.log(`Candidate joined session: ${sessionId}`);

        // Notify monitor
        io.to(`${sessionId}-monitor`).emit('candidate-joined');

        // Check if monitor is ALREADY here (simplified hack: ask room)
        // Better: Monitor listens to 'candidate-joined' and replies 'monitor-connected'
        // But to be sure, let's just emit 'check-presence' to monitor room
        io.to(`${sessionId}-monitor`).emit('check-presence');
    });

    socket.on('presence-ack', (sessionId) => {
        // Monitor acknowledges presence
        io.to(sessionId).emit('monitor-connected');
    });

    // WebRTC Signaling (Relay)
    socket.on('signal', (data) => {
        // Broadcast to session (recipient will handle)
        socket.to(data.sessionId).emit('signal', {
            signal: data.signal,
            sender: socket.id
        });
    });

    // Speech / AI Loop
    socket.on('candidate-speech', async (data) => {
        const { sessionId, text, history } = data; // history passed from client for simplicity in MVP
        console.log(`Candidate said [${sessionId}]: ${text}`);
        console.log(`History received (${history?.length || 0} items):`, JSON.stringify(history?.slice(-4) || [], null, 2));

        try {
            // 1. Save Candidate Interaction
            // (Skipping DB save for speed/MVP reliability if Mongo is down, but normally here)
            // const session = await Session.findById(sessionId);

            // Emit transcript to monitor
            io.to(sessionId).emit('transcript', { role: 'candidate', content: text });

            // 2. Generate AI Response
            // Fetch resume text - in MVP we might need to pass it or cache it. 
            // For robustness without DB, let's assume client passes relevant context or we fetch if DB up.
            let resumeText = "Candidate Resume Context";
            try {
                if (dbConnected) {
                    const session = await Session.findById(sessionId);
                    if (session) resumeText = session.resumeText;
                } else {
                    const session = memoryStore.sessions[sessionId];
                    if (session) resumeText = session.resumeText;
                }
            } catch (e) { console.log("DB/Store lookup failed, using fallback context"); }

            console.log(`Calling AI with ${history?.length || 0} history items and ${resumeText.length} char resume`);
            const aiQuestion = await generateNextQuestion(history || [], resumeText);

            // 3. Emit AI Response
            io.to(sessionId).emit('ai-response', { text: aiQuestion });
            io.to(sessionId).emit('transcript', { role: 'ai', content: aiQuestion });

            // 4. Grade Response (Async)
            // We grade the PREVIOUS answer (the one just spoken) against the PREVIOUS question.
            // For MVP simplicity, detailed grading log might be skipped or just logged.
            if (history && history.length > 0) {
                const lastAiMsg = history[history.length - 1]; // role: ai
                if (lastAiMsg && lastAiMsg.role === 'ai') {
                    gradeResponse(lastAiMsg.content, text).then(score => {
                        console.log(`Graded answer: ${score.score}/10`);
                        io.to(`${sessionId}-monitor`).emit('grade', { score: score.score });
                    });
                }
            }

        } catch (err) {
            console.error("AI Error:", err);
            socket.emit('error', 'AI processing failed');
        }
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });

    // Terminate Interview and Generate Report
    socket.on('terminate-interview', async (data) => {
        const { sessionId, history } = data;
        console.log(`Terminating interview for session: ${sessionId}`);
        console.log(`Generating report from ${history?.length || 0} messages`);

        try {
            // Get resume text
            let resumeText = "Candidate Resume";
            try {
                if (dbConnected) {
                    const session = await Session.findById(sessionId);
                    if (session) resumeText = session.resumeText;
                } else {
                    const session = memoryStore.sessions[sessionId];
                    if (session) resumeText = session.resumeText;
                }
            } catch (e) { console.log("Session lookup failed for report"); }

            // Generate the AI report
            const report = await generateInterviewReport(history || [], resumeText);
            console.log("Report generated:", report.recommendation);

            // Send report to the monitor (interviewer)
            socket.emit('interview-report', report);

            // Notify candidate that interview ended
            io.to(sessionId).emit('interview-ended', { message: 'Interview has been terminated by the interviewer.' });

        } catch (err) {
            console.error("Error generating report:", err);
            socket.emit('interview-report', {
                overallScore: 0,
                recommendation: "ERROR",
                summary: "Failed to generate report. Please try again."
            });
        }
    });
});

// Start Server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
