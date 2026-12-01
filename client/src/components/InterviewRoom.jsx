import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import io from 'socket.io-client';
import Peer from 'simple-peer';

export default function InterviewRoom() {
    const { sessionId } = useParams();
    const [messages, setMessages] = useState([]);
    const [status, setStatus] = useState('Initializing...');
    const [isAiSpeaking, setIsAiSpeaking] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [fatalError, setFatalError] = useState(null);
    const [interviewEnded, setInterviewEnded] = useState(false);

    const videoRef = useRef();
    const peerRef = useRef();
    const socketRef = useRef(null);

    // State to track if monitor is present
    const monitorPresentRef = useRef(false);
    const streamRef = useRef(null);

    useEffect(() => {
        // Create socket connection
        const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
        const socket = io(API_URL);
        socketRef.current = socket;

        // 1. Join Room
        socket.emit('join-interview', sessionId);

        // 2. Setup Socket Listeners IMMEDIATELY to avoid race conditions
        socket.on('monitor-connected', () => {
            console.log("Candidate: Received monitor-connected");
            monitorPresentRef.current = true;
            // If stream is already ready, start peer
            if (streamRef.current) {
                startPeer(streamRef.current);
            }
        });

        // 3. Initialize Media
        const initMedia = async () => {
            try {
                setStatus('Requesting Permissions...');
                // Force audio check
                const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });

                if (stream.getAudioTracks().length === 0) {
                    throw new Error("No microphone track found.");
                }

                streamRef.current = stream;
                if (videoRef.current) videoRef.current.srcObject = stream;

                setupVisualizer(stream); // Start Visualizer

                setStatus('Waiting for Recruiter to join...');

                if (monitorPresentRef.current) {
                    startPeer(stream);
                }

            } catch (err) {
                console.error("Media Error:", err);
                let msg = 'Error accessing Camera/Mic.';
                if (err.name === 'NotAllowedError') msg = 'Microphone/Camera permission denied. Please allow access.';
                if (err.name === 'NotFoundError') msg = 'No Microphone or Camera found on this device.';
                if (err.message === "No microphone track found.") msg = 'Microphone detected but no audio track available.';

                setStatus(msg);
                setFatalError(msg);
            }
        };

        initMedia();

        // Function to start Peer
        const startPeer = (stream) => {
            if (peerRef.current) {
                console.log("Destroying old peer before starting new one");
                peerRef.current.destroy();
                peerRef.current = null;
            }

            console.log("Starting Peer connection...");
            // console.log("Stream Tracks:", stream.getTracks());

            setStatus('Recruiter Joined. Connecting...');

            const peer = new Peer({
                initiator: true,
                trickle: false,
                stream: stream
            });

            peer.on('signal', (data) => {
                console.log("Generated Signal (Initiator)");
                socket.emit('signal', { signal: data, sessionId });
            });

            // Remove old signal listener before adding new one to prevent memory leak
            socket.off('signal');
            socket.on('signal', (data) => {
                peer.signal(data.signal);
            });

            peer.on('connect', () => {
                console.log("Peer Connected");
                setStatus('Connected to Recruiter');
            });

            peer.on('error', (err) => {
                console.error("Peer Error:", err);
                setStatus('Connection Error. Retrying...');
                // Optional: Auto-retry logic could go here
            });

            peerRef.current = peer;
        };

        // 4. Socket Event Handlers for AI
        socket.on('ai-response', (data) => {
            const text = data.text;
            setMessages(prev => [...prev, { role: 'ai', content: text }]);
            speak(text);
        });

        // Handle interview termination by interviewer
        socket.on('interview-ended', (data) => {
            console.log('Interview ended:', data.message);
            setInterviewEnded(true);
            // Stop any ongoing speech recognition
            if (recognitionRef.current) {
                try { recognitionRef.current.stop(); } catch (e) { }
            }
        });

        // Start Interaction (First Question) - simple timeout or button
        // For now user can say "Hello" to start.

        return () => {
            socket.off('ai-response');
            socket.off('signal');
            socket.off('monitor-connected');
            socket.off('interview-ended');
            if (peerRef.current) peerRef.current.destroy();
            socket.disconnect();
        };
    }, [sessionId]);

    // Web Speech API Recognition (Browser Native - No Model Download)
    const recognitionRef = useRef(null);

    useEffect(() => {
        // Initialize Web Speech API
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            const recognition = new SpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = 'en-US';

            recognition.onresult = (event) => {
                let finalTranscript = '';
                let interimTranscript = '';

                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const transcript = event.results[i][0].transcript;
                    if (event.results[i].isFinal) {
                        finalTranscript += transcript;
                    } else {
                        interimTranscript += transcript;
                    }
                }

                if (interimTranscript) {
                    setStatus(`Hearing: "${interimTranscript.substring(0, 50)}..."`);
                }

                if (finalTranscript) {
                    console.log("Speech Recognition Result:", finalTranscript);
                    setMessages(prev => {
                        const newHistory = [...prev, { role: 'candidate', content: finalTranscript }];
                        if (socketRef.current) {
                            socketRef.current.emit('candidate-speech', {
                                sessionId,
                                text: finalTranscript,
                                history: newHistory.map(m => ({ role: m.role, content: m.content }))
                            });
                        }
                        return newHistory;
                    });
                }
            };

            recognition.onerror = (event) => {
                console.error("Speech Recognition Error:", event.error);
                if (event.error === 'no-speech') {
                    setStatus('No speech detected. Try again.');
                } else if (event.error === 'audio-capture') {
                    setStatus('Microphone not found.');
                } else if (event.error === 'not-allowed') {
                    setStatus('Microphone permission denied.');
                } else {
                    setStatus(`Speech Error: ${event.error}`);
                }
                setIsListening(false);
                setIsProcessing(false);
            };

            recognition.onend = () => {
                console.log("Speech Recognition Ended");
                if (isListening) {
                    // Restart if still supposed to be listening
                    try {
                        recognition.start();
                    } catch (e) {
                        console.log("Recognition restart failed:", e);
                    }
                } else {
                    setIsProcessing(false);
                }
            };

            recognitionRef.current = recognition;
            setStatus('Ready - Click Start Recording');
        } else {
            console.error("Web Speech API not supported");
            setStatus('Speech Recognition not supported in this browser. Use Chrome or Edge.');
            setFatalError('Speech Recognition not supported. Please use Chrome or Edge browser.');
        }

        return () => {
            if (recognitionRef.current) {
                try {
                    recognitionRef.current.stop();
                } catch (e) { }
            }
        };
    }, [sessionId]);

    // Audio Recording Logic (keeping refs for other features)
    const mediaRecorderRef = useRef(null);
    const chunksRef = useRef([]);

    // Processing Timeout Logic
    const processingTimeoutRef = useRef(null);

    // clear timeout on unmount or success
    useEffect(() => {
        return () => {
            if (processingTimeoutRef.current) clearTimeout(processingTimeoutRef.current);
        };
    }, []);

    // Audio Visualizer Setup
    const audioContextRef = useRef(null);
    const analyserRef = useRef(null);
    const canvasRef = useRef(null);
    const animationFrameRef = useRef(null);

    const handleSystemProbe = () => {
        if (isProcessing) return;
        setStatus("Testing Speech Recognition...");
        // Just test if recognition is available
        if (recognitionRef.current) {
            setStatus("Speech Recognition Ready!");
        } else {
            setStatus("Speech Recognition not available");
        }
    };

    const setupVisualizer = (stream) => {
        if (!audioContextRef.current) {
            audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
        }

        const audioContext = audioContextRef.current;
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyserRef.current = analyser;

        const source = audioContext.createMediaStreamSource(stream);
        source.connect(analyser);

        const canvas = canvasRef.current;
        const canvasCtx = canvas.getContext("2d");
        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const draw = () => {
            animationFrameRef.current = requestAnimationFrame(draw);
            analyser.getByteFrequencyData(dataArray);

            canvasCtx.fillStyle = "rgb(0, 0, 0)";
            canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

            const barWidth = (canvas.width / bufferLength) * 2.5;
            let barHeight;
            let x = 0;

            for (let i = 0; i < bufferLength; i++) {
                barHeight = dataArray[i] / 2;
                canvasCtx.fillStyle = `rgb(${barHeight + 100}, 50, 50)`;
                canvasCtx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
                x += barWidth + 1;
            }
        };

        draw();
    };

    // Web Speech API Toggle
    const toggleListening = async () => {
        if (!recognitionRef.current) {
            setStatus('Speech Recognition not available');
            return;
        }

        if (isListening) {
            // Stop
            try {
                recognitionRef.current.stop();
            } catch (e) { }
            setIsListening(false);
            setStatus('Stopped listening');
        } else {
            // Start
            try {
                // Resume audio context if suspended
                if (audioContextRef.current && audioContextRef.current.state === 'suspended') {
                    await audioContextRef.current.resume();
                }

                recognitionRef.current.start();
                setIsListening(true);
                setStatus('Listening... Speak now');
                console.log("Speech Recognition Started");
            } catch (err) {
                console.error("Speech Recognition Start Error:", err);
                setStatus("Error starting speech recognition: " + err.message);
            }
        }
    };

    // Debug: Manual Trigger
    const sendManualHello = () => {
        console.log("Sending Manual 'Hello'");
        const text = "Hello, I am ready for the interview.";
        setMessages(prev => {
            const newHistory = [...prev, { role: 'candidate', content: text }];
            if (socketRef.current) {
                socketRef.current.emit('candidate-speech', {
                    sessionId,
                    text: text,
                    history: newHistory
                });
            }
            return newHistory;
        });
    };

    // Reliable TTS System
    const utteranceRef = useRef(null);

    const speak = (text) => {
        // Stop current speech
        window.speechSynthesis.cancel();
        setIsAiSpeaking(true);

        // Split text into chunks to avoid browser timeout on long text
        const chunks = text.match(/[^\.!\?]+[\.!\?]+/g) || [text];

        let chunkIndex = 0;

        const speakChunk = () => {
            if (chunkIndex >= chunks.length) {
                setIsAiSpeaking(false);
                return;
            }

            const chunk = chunks[chunkIndex].trim();
            if (!chunk) {
                chunkIndex++;
                speakChunk();
                return;
            }

            const utterance = new SpeechSynthesisUtterance(chunk);
            utteranceRef.current = utterance; // Keep ref to prevent GC

            // Voice Selection (Prefer Google US English or Microsoft)
            const voices = window.speechSynthesis.getVoices();
            const preferredVoice = voices.find(v => v.name.includes('Google US English')) ||
                voices.find(v => v.lang === 'en-US');
            if (preferredVoice) utterance.voice = preferredVoice;

            utterance.rate = 1.1; // Slightly faster natural pace
            utterance.pitch = 1.0;

            utterance.onend = () => {
                chunkIndex++;
                speakChunk();
            };

            utterance.onerror = (e) => {
                console.error("TTS Error:", e);
                // Try next chunk even if error
                chunkIndex++;
                speakChunk();
            };

            window.speechSynthesis.speak(utterance);
        };

        // Ensure voices are loaded (Chromium quirk)
        if (window.speechSynthesis.getVoices().length === 0) {
            window.speechSynthesis.onvoiceschanged = speakChunk;
        } else {
            speakChunk();
        }
    };

    const [textInput, setTextInput] = useState('');

    const handleTextSubmit = (e) => {
        e.preventDefault();
        if (!textInput.trim()) return;

        console.log("sending text manually:", textInput);
        setMessages(prev => {
            const newHistory = [...prev, { role: 'candidate', content: textInput }];
            if (socketRef.current) {
                socketRef.current.emit('candidate-speech', {
                    sessionId,
                    text: textInput,
                    history: newHistory.map(m => ({ role: m.role, content: m.content }))
                });
            }
            return newHistory;
        });
        setTextInput('');
    };

    // Fatal Error Screen
    if (fatalError) {
        return (
            <div className="flex flex-col items-center justify-center h-screen p-8 text-center" style={{ background: 'var(--bg-primary)' }}>
                <div className="glass-card p-10 max-w-2xl animate-fadeIn" style={{ border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                    <div className="text-5xl mb-6">⚠️</div>
                    <h1 className="text-3xl font-bold mb-4 text-red-400">System Check Failed</h1>
                    <p className="text-lg mb-6 text-slate-300">{fatalError}</p>
                    <p className="mb-8 text-slate-400">
                        This AI Interview requires a functioning microphone and camera.
                        Please check your device permissions.
                    </p>
                    <div className="flex gap-4 justify-center">
                        <button
                            onClick={() => window.location.reload()}
                            className="btn btn-primary"
                        >
                            🔄 Retry Permissions
                        </button>
                        <button
                            onClick={() => window.location.href = '/'}
                            className="btn btn-secondary"
                        >
                            ← Back to Home
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // Interview Completed Screen
    if (interviewEnded) {
        return (
            <div className="flex flex-col items-center justify-center h-screen p-8 text-center" style={{ background: 'var(--bg-primary)' }}>
                <div className="glass-card p-12 max-w-2xl animate-fadeIn" style={{ border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                    <div className="text-6xl mb-6">✅</div>
                    <h1 className="text-4xl font-bold mb-4 text-gradient">Interview Completed!</h1>
                    <p className="text-xl mb-6 text-slate-300">
                        Thank you for participating in this interview.
                    </p>
                    <p className="mb-8 text-slate-400">
                        The interviewer has ended the session. Your responses have been recorded
                        and will be reviewed by the hiring team.
                    </p>
                    <div className="info-box mb-8">
                        <p className="text-sm text-slate-300">
                            💡 <strong>What's next?</strong> The recruiter will contact you with feedback
                            and next steps. Good luck!
                        </p>
                    </div>
                    <button
                        onClick={() => window.location.href = '/'}
                        className="btn btn-primary px-10 py-4 text-lg"
                    >
                        Leave Interview Room
                    </button>
                </div>
            </div>
        );
    }

    // ... Render logic ...
    return (
        <div className="min-h-screen p-6" style={{ background: 'var(--bg-primary)' }}>
            <div className="max-w-5xl mx-auto">
                {/* Header */}
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                        <span className="text-3xl">🎤</span>
                        <div>
                            <h1 className="text-xl font-bold">AI Interview</h1>
                            <span className="badge badge-success text-xs">In Progress</span>
                        </div>
                    </div>
                    <div className="glass-card px-4 py-2 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                            🤖
                        </div>
                        <div>
                            <p className="font-semibold text-sm">AI Interviewer</p>
                            <span className={`badge text-xs ${isAiSpeaking ? 'badge-success animate-pulse' : 'badge-info'}`}>
                                {isAiSpeaking ? '🔊 Speaking' : '🎧 Ready'}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Video Panel */}
                    <div className="lg:col-span-2">
                        <div className="video-container relative" style={{ aspectRatio: '16/9' }}>
                            <video
                                ref={videoRef}
                                className="w-full h-full object-cover transform scale-x-[-1] rounded-lg"
                                autoPlay
                                muted
                                playsInline
                            />
                            {/* Live badge */}
                            <div className="absolute top-4 left-4">
                                <span className="badge badge-danger animate-pulse">🔴 LIVE</span>
                            </div>
                            {/* Audio visualizer */}
                            <canvas ref={canvasRef} className="absolute bottom-4 left-4 w-32 h-10 visualizer-canvas opacity-75 rounded" />
                        </div>

                        {/* Controls */}
                        <div className="mt-4 glass-card p-4">
                            <div className="flex flex-col items-center gap-4">
                                {/* Status */}
                                <span className="badge badge-info">{status}</span>

                                {/* Main Buttons */}
                                <div className="flex gap-3 flex-wrap justify-center">
                                    <button
                                        onClick={toggleListening}
                                        disabled={isProcessing || isAiSpeaking}
                                        className={`btn px-6 py-3 ${isListening ? 'btn-danger animate-pulse' :
                                            isProcessing ? 'btn-secondary' :
                                                isAiSpeaking ? 'btn-secondary opacity-50' :
                                                    'btn-success'
                                            }`}
                                    >
                                        {isListening ? '⏹ Stop Recording' :
                                            isProcessing ? '⏳ Processing...' :
                                                isAiSpeaking ? '🔊 AI Speaking...' : '🎤 Start Recording'}
                                    </button>

                                    <button
                                        onClick={() => {
                                            const lastAiMsg = messages.slice().reverse().find(m => m.role === 'ai');
                                            if (lastAiMsg) speak(lastAiMsg.content);
                                        }}
                                        disabled={isAiSpeaking || messages.length === 0}
                                        className="btn btn-secondary"
                                        title="Replay Last AI Response"
                                    >
                                        🔄 Replay
                                    </button>
                                </div>

                                {/* Text Input */}
                                <form onSubmit={handleTextSubmit} className="flex gap-2 w-full">
                                    <input
                                        type="text"
                                        value={textInput}
                                        onChange={(e) => setTextInput(e.target.value)}
                                        placeholder="Type your answer here..."
                                        className="input-field flex-1"
                                    />
                                    <button type="submit" className="btn btn-primary">
                                        Send
                                    </button>
                                </form>

                                {/* Debug */}
                                <div className="flex gap-4 opacity-40 hover:opacity-100 transition-opacity">
                                    <button onClick={sendManualHello} className="text-xs text-slate-400 hover:text-white">
                                        Test: Hello
                                    </button>
                                    <button onClick={handleSystemProbe} className="text-xs text-slate-400 hover:text-white">
                                        Test: System
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Chat/Transcript Panel */}
                    <div className="lg:col-span-1">
                        <div className="glass-card p-4 h-full flex flex-col" style={{ minHeight: '500px' }}>
                            <h3 className="font-semibold mb-4 flex items-center gap-2">
                                <span>💬</span> Conversation
                            </h3>

                            <div className="flex-1 overflow-y-auto space-y-3 pr-2" style={{ maxHeight: '400px' }}>
                                {messages.length === 0 && (
                                    <div className="text-center py-8 text-slate-500">
                                        <p className="text-4xl mb-2">🎤</p>
                                        <p className="text-sm">Say "Hello" to start the interview</p>
                                    </div>
                                )}
                                {messages.map((msg, i) => (
                                    <div
                                        key={i}
                                        className={`transcript-item animate-fadeIn ${msg.role === 'ai' ? 'transcript-ai' : 'transcript-candidate'
                                            }`}
                                    >
                                        <span className="text-xs font-semibold uppercase tracking-wide block mb-1" style={{ color: 'var(--text-muted)' }}>
                                            {msg.role === 'ai' ? '🤖 AI' : '👤 You'}
                                        </span>
                                        <p className="text-sm" style={{ color: 'var(--text-primary)' }}>{msg.content}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );

}
