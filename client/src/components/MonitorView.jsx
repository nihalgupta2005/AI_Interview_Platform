import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import io from 'socket.io-client';
import Peer from 'simple-peer';

export default function MonitorView() {
    const { sessionId } = useParams();
    const [logs, setLogs] = useState([]);
    const [status, setStatus] = useState('Initializing...');
    const [report, setReport] = useState(null);
    const [isGeneratingReport, setIsGeneratingReport] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const videoRef = useRef();
    const peerRef = useRef();
    const socketRef = useRef(null);



    useEffect(() => {
        // Create socket connection
        const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
        const socket = io(API_URL);
        socketRef.current = socket;

        console.log("Monitor: Joining", sessionId);
        setStatus('Connecting to Server...');
        socket.emit('join-monitor', sessionId);

        const startPeer = () => {
            if (peerRef.current) {
                console.log("Monitor: Destroying old peer");
                peerRef.current.destroy();
                peerRef.current = null;
            }

            console.log("Monitor: Creating new Receiver Peer");
            const peer = new Peer({
                initiator: false,
                trickle: false
            });

            peer.on('signal', (data) => {
                console.log("Monitor: Sending Signal back");
                socket.emit('signal', { signal: data, sessionId });
            });

            peer.on('connect', () => {
                console.log("Monitor: Peer Connected");
                setStatus('Peer Connected. Video should appear.');
            });

            peer.on('stream', (stream) => {
                console.log("Monitor: Stream Received");
                if (videoRef.current) videoRef.current.srcObject = stream;
                setStatus('Live Stream Active');
            });

            peer.on('error', (err) => {
                console.error("Monitor Peer Error:", err);
                setStatus(`Connection Error: ${err.message}`);
            });

            peerRef.current = peer;
        };

        // Initialize Peer immediately to be ready
        startPeer();

        socket.on('transcript', (data) => {
            setLogs(prev => [...prev, data]);
        });

        // Ack presence so Candidate knows to start call
        socket.on('candidate-joined', () => {
            console.log("Monitor: Candidate Joined - Restarting Peer");
            setStatus('Candidate Joined. Renegotiating...');
            socket.emit('presence-ack', sessionId);
            // Crucial: Restart peer to accept new offer from fresh candidate
            startPeer();
        });

        socket.on('check-presence', () => {
            socket.emit('presence-ack', sessionId);
        });

        socket.on('signal', (data) => {
            console.log("Monitor: Received Signal");
            if (peerRef.current) {
                peerRef.current.signal(data.signal);
            }
        });

        // AI Grading
        socket.on('grade', (data) => {
            console.log("Received Grade:", data);
            setLogs(prev => {
                return [...prev, { role: 'system', content: `Relevancy Score: ${data.score}/10` }];
            });
        });

        // Interview Report
        socket.on('interview-report', (reportData) => {
            console.log("Received Report:", reportData);
            setReport(reportData);
            setIsGeneratingReport(false);
        });

        return () => {
            socket.off('transcript');
            socket.off('signal');
            socket.off('candidate-joined');
            socket.off('check-presence');
            socket.off('grade');
            socket.off('interview-report');
            if (peerRef.current) peerRef.current.destroy();
            socket.disconnect();
        };
    }, [sessionId]);

    const handleTerminateInterview = () => {
        if (!window.confirm('Are you sure you want to terminate this interview and generate the report?')) {
            return;
        }

        setIsGeneratingReport(true);
        setStatus('Generating AI Report...');

        // Send terminate with full history
        socketRef.current.emit('terminate-interview', {
            sessionId,
            history: logs.filter(l => l.role === 'ai' || l.role === 'candidate')
                .map(l => ({ role: l.role, content: l.content }))
        });
    };

    // Report Display Component
    const ReportDisplay = ({ report }) => {
        const getScoreColor = (score) => {
            if (score >= 8) return 'text-emerald-400';
            if (score >= 6) return 'text-yellow-400';
            if (score >= 4) return 'text-orange-400';
            return 'text-red-400';
        };

        const getRecommendationStyle = (rec) => {
            if (rec === 'STRONG HIRE') return 'bg-gradient-to-r from-emerald-500 to-green-600';
            if (rec === 'HIRE') return 'bg-gradient-to-r from-green-500 to-emerald-600';
            if (rec === 'MAYBE') return 'bg-gradient-to-r from-yellow-500 to-orange-500';
            return 'bg-gradient-to-r from-red-500 to-red-600';
        };

        return (
            <div className="glass-card p-8 max-w-3xl mx-auto animate-fadeIn">
                <div className="text-center mb-8">
                    <span className="text-5xl mb-4 block">📊</span>
                    <h2 className="text-3xl font-bold text-gradient">Interview Report</h2>
                </div>

                {/* Recommendation Badge */}
                <div className="text-center mb-8">
                    <span className={`${getRecommendationStyle(report.recommendation)} text-white px-8 py-3 rounded-full text-xl font-bold inline-block shadow-lg`}>
                        {report.recommendation}
                    </span>
                    <div className="mt-4">
                        <span className={`text-6xl font-bold ${getScoreColor(report.overallScore)}`}>
                            {report.overallScore}
                        </span>
                        <span className="text-2xl text-slate-400">/10</span>
                    </div>
                    <p className="text-slate-500 mt-1">Overall Score</p>
                </div>

                {/* Skill Scores */}
                <div className="grid grid-cols-3 gap-4 mb-8">
                    {[
                        { label: '💻 Technical', data: report.technicalSkills },
                        { label: '💬 Communication', data: report.communication },
                        { label: '🧠 Problem Solving', data: report.problemSolving }
                    ].map((skill, idx) => (
                        <div key={idx} className="text-center p-4 rounded-xl" style={{ background: 'var(--bg-secondary)' }}>
                            <p className="text-sm text-slate-400 mb-2">{skill.label}</p>
                            <p className={`text-3xl font-bold ${getScoreColor(skill.data?.score)}`}>
                                {skill.data?.score || 'N/A'}<span className="text-lg text-slate-500">/10</span>
                            </p>
                            <p className="text-xs text-slate-500 mt-2">{skill.data?.feedback}</p>
                        </div>
                    ))}
                </div>

                {/* Strengths & Improvements */}
                <div className="grid grid-cols-2 gap-6 mb-8">
                    <div className="p-4 rounded-xl" style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                        <h4 className="font-bold text-emerald-400 mb-3 flex items-center gap-2">
                            <span>✓</span> Strengths
                        </h4>
                        <ul className="text-sm space-y-2 text-slate-300">
                            {report.strengths?.map((s, i) => <li key={i} className="flex items-start gap-2"><span className="text-emerald-500">•</span> {s}</li>)}
                        </ul>
                    </div>
                    <div className="p-4 rounded-xl" style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                        <h4 className="font-bold text-orange-400 mb-3 flex items-center gap-2">
                            <span>⚠</span> Areas to Improve
                        </h4>
                        <ul className="text-sm space-y-2 text-slate-300">
                            {report.areasForImprovement?.map((a, i) => <li key={i} className="flex items-start gap-2"><span className="text-orange-500">•</span> {a}</li>)}
                        </ul>
                    </div>
                </div>

                {/* Summary */}
                <div className="info-box mb-8">
                    <h4 className="font-bold mb-2 flex items-center gap-2">
                        <span>📝</span> Summary
                    </h4>
                    <p className="text-sm text-slate-300 leading-relaxed">{report.summary}</p>
                </div>

                <button
                    onClick={() => window.location.href = '/'}
                    className="btn btn-primary w-full py-3"
                >
                    ← Back to Home
                </button>
            </div>
        );
    };

    // Show Report if generated
    if (report) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'var(--bg-primary)' }}>
                <ReportDisplay report={report} />
            </div>
        );
    }


    return (
        <div className="flex h-screen" style={{ background: 'var(--bg-primary)' }}>
            {/* Video Panel */}
            <div className="w-2/3 flex flex-col items-center justify-center p-6">
                <div className="w-full video-container">
                    <div className="relative">
                        <video ref={videoRef} autoPlay playsInline muted={isMuted} className="w-full max-h-[70vh]" />
                        <div className="absolute top-4 left-4">
                            <span className="badge badge-danger animate-pulse">🔴 LIVE</span>
                        </div>
                    </div>
                </div>
                <div className="mt-4 flex items-center gap-4">
                    <span className="badge badge-info">{status}</span>
                    <button
                        onClick={() => setIsMuted(!isMuted)}
                        className={`btn ${isMuted ? 'btn-danger' : 'btn-success'}`}
                    >
                        {isMuted ? '🔇 Unmute' : '🔊 Mute'}
                    </button>
                </div>
            </div>

            {/* Transcript Panel */}
            <div className="w-1/3 p-6 transcript-panel flex flex-col">
                <div className="mb-4">
                    <h3 className="text-xl font-bold text-center flex items-center justify-center gap-2">
                        <span>📝</span>
                        Live Transcript
                    </h3>
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 pr-2" style={{ maxHeight: 'calc(100vh - 280px)' }}>
                    {logs.length === 0 && (
                        <div className="text-center py-8 text-slate-500">
                            <p className="text-4xl mb-2">💬</p>
                            <p>Waiting for interview to begin...</p>
                        </div>
                    )}
                    {logs.map((log, i) => (
                        <div
                            key={i}
                            className={`transcript-item animate-fadeIn ${log.role === 'ai' ? 'transcript-ai' :
                                log.role === 'candidate' ? 'transcript-candidate' :
                                    'transcript-system'
                                }`}
                        >
                            <span className="text-xs font-semibold uppercase tracking-wide block mb-1" style={{ color: 'var(--text-muted)' }}>
                                {log.role === 'ai' ? '🤖 AI' : log.role === 'candidate' ? '👤 Candidate' : '📊 System'}
                            </span>
                            <p className="text-sm" style={{ color: 'var(--text-primary)' }}>{log.content}</p>
                        </div>
                    ))}
                </div>

                <div className="mt-auto pt-4 space-y-3 border-t" style={{ borderColor: 'var(--border-color)' }}>
                    <button
                        onClick={handleTerminateInterview}
                        disabled={isGeneratingReport}
                        className={`btn w-full ${isGeneratingReport ? 'btn-secondary' : 'btn-danger'}`}
                    >
                        {isGeneratingReport ? (
                            <>
                                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                </svg>
                                Generating Report...
                            </>
                        ) : (
                            <>📊 Terminate & Get Report</>
                        )}
                    </button>
                    <button
                        onClick={() => window.location.reload()}
                        className="btn btn-secondary w-full text-sm"
                    >
                        🔄 Reset Connection
                    </button>
                </div>
            </div>
        </div>
    );
}
